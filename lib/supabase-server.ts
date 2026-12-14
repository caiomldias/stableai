import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { getServerEnv } from "@/lib/server-env";

export function getSupabaseAdmin() {
  const url = getServerEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = getServerEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(request: NextRequest) {
  const admin = getSupabaseAdmin();
  if (!admin) return { admin: null, user: null, error: "Supabase não configurado" };
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
  if (!token) return { admin, user: null, error: "Sessão ausente" };
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user || data.user.is_anonymous) return { admin, user: null, error: "Sessão inválida" };
    // Only inspect claims from the same token just validated by Supabase Auth.
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    if (claims.sub !== data.user.id || claims.role !== "authenticated" || claims.aal !== "aal2"
      || typeof claims.session_id !== "string" || !claims.session_id
      || !data.user.factors?.some((factor) => factor.factor_type === "totp" && factor.status === "verified")) {
      return { admin, user: null, error: "Confirme o acesso com seu aplicativo autenticador." };
    }
    const active = await admin.rpc("stableai_session_active", {
      p_user_id: data.user.id, p_session_id: claims.session_id,
    });
    if (active.error || active.data !== true) return { admin, user: null, error: "Sessão indisponível. Entre novamente." };
    return { admin, user: data.user, error: null };
  } catch {
    return { admin, user: null, error: "Não foi possível validar a sessão" };
  }
}
