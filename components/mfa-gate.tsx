"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import type { Session } from "@supabase/supabase-js";
import { useLocale } from "@/components/locale-provider";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

// Only selects the screen. APIs independently authenticate each request.
function hasSecondFactor(session: Session) {
  try {
    const payload = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).aal === "aal2";
  } catch {
    return false;
  }
}

export function MfaGate({ session, children }: { session: Session; children: ReactNode }) {
  const en = useLocale().language === "en-US";
  const factors = session.user.factors?.filter(f => f.factor_type === "totp" && f.status === "verified") ?? [];
  const [selected, setSelected] = useState("");
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string }>();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  if (hasSecondFactor(session)) return children;
  const auth = getSupabaseBrowser()!.auth;
  const factorId = factors.find(f => f.id === selected)?.id ?? factors[0]?.id ?? setup?.id;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!factorId) {
        const { data, error } = await auth.mfa.enroll({ factorType: "totp", issuer: "StableAI" });
        if (error) throw error;
        setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      } else {
        const { error } = await auth.mfa.challengeAndVerify({ factorId, code });
        if (error) throw error;
        setSetup(undefined);
      }
    } catch {
      setMessage(en ? "Verification failed. Try again with a new code." : "Não foi possível confirmar. Tente de novo com um código novo.");
    } finally {
      setCode("");
      setBusy(false);
    }
  }

  return <main className="auth-panel" style={{ maxWidth: 500, margin: "auto", minHeight: "100dvh" }}>
    <form className="auth-form" onSubmit={submit}>
      <h1>{en ? "Two-step verification" : "Verificação em duas etapas"}</h1>
      {!factorId && <p>{en ? "Set up an authenticator app and save a secure backup before continuing." : "Configure um aplicativo autenticador e guarde uma cópia de segurança em local protegido."}</p>}
      {setup && !factors.length && <>
        <p>{en ? "Scan this code in your authenticator. Never share it." : "Leia o QR no autenticador. Nunca compartilhe esse código."}</p>
        <Image src={setup.qr} alt="QR Code" width={200} height={200} unoptimized />
        <details><summary>{en ? "Manual setup" : "Configurar manualmente"}</summary><code style={{ overflowWrap: "anywhere" }}>{setup.secret}</code></details>
      </>}
      {factors.length > 1 && <select className="input" aria-label={en ? "Authenticator" : "Autenticador"} value={factorId} onChange={event => setSelected(event.target.value)}>
        {factors.map((factor, i) => <option key={factor.id} value={factor.id}>{factor.friendly_name || "StableAI " + (i + 1)}</option>)}
      </select>}
      {factorId && <div className="field">
        <label htmlFor="totp">{en ? "6-digit authenticator code" : "Código de 6 dígitos do autenticador"}</label>
        <input className="input code-input" id="totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)} />
      </div>}
      {message && <p role="alert">{message}</p>}
      <button type="submit" disabled={busy} className="button primary full">{factorId ? (en ? "Verify" : "Confirmar") : (en ? "Set up" : "Configurar autenticador")}</button>
      <button type="button" className="inline-action" disabled={busy} onClick={() => void auth.signOut({ scope: "local" })}>{en ? "Sign out" : "Sair"}</button>
    </form>
  </main>;
}
