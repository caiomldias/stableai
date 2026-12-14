"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthScreen } from "@/components/auth-screen";
import { FinanceApp } from "@/components/finance-app";
import { MfaGate } from "@/components/mfa-gate";
import { LocaleProvider } from "@/components/locale-provider";
import { getSupabaseBrowser, isSupabaseConfigured } from "@/lib/supabase-browser";

export function AppEntry() {
  const [ready, setReady] = useState(!isSupabaseConfigured);
  const [demo, setDemo] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const client = getSupabaseBrowser();
    if (!client) return;
    client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <main className="app-loading"><span className="loading-mark" aria-label="Carregando" /></main>;
  return <LocaleProvider>
    {!session && !demo
      ? <AuthScreen onDemo={() => { window.scrollTo(0, 0); setDemo(true); }} />
      : session
        ? <MfaGate key={session.user.id} session={session}>
            <FinanceApp session={session} demo={false} onExitDemo={() => setDemo(false)} />
          </MfaGate>
        : <FinanceApp session={null} demo onExitDemo={() => setDemo(false)} />}
  </LocaleProvider>;
}
