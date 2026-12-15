import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import { syncPluggyItem } from "@/lib/pluggy";
import { verifyPluggySignature } from "@/lib/pluggy-webhook";
import { getServerEnv } from "@/lib/server-env";
import { timingSafeMatch } from "@/lib/timing-safe";

type WebhookBody = { itemId?: string; item?: { id?: string }; event?: string; clientId?: string };

const unauthorized = () => NextResponse.json({ error: "Não autorizado" }, { status: 401 });

export async function POST(request: NextRequest) {
  const expected = getServerEnv("PLUGGY_WEBHOOK_SECRET");
  if (!expected || !timingSafeMatch(request.headers.get("authorization"), `Bearer ${expected}`)) return unauthorized();
  const rawBody = await request.text().catch(() => "");
  // Enforced once the signing secret from the Pluggy dashboard is configured.
  const signingSecret = getServerEnv("PLUGGY_WEBHOOK_SIGNING_SECRET");
  if (signingSecret && !verifyPluggySignature(request.headers.get("x-pluggy-signature"), rawBody, signingSecret)) return unauthorized();
  let body: WebhookBody = {};
  try { body = (JSON.parse(rawBody) ?? {}) as WebhookBody; } catch { /* Corpo inválido: sem itemId, nada é sincronizado. */ }
  // Events from another Pluggy application are rejected even with the right header.
  const clientId = getServerEnv("PLUGGY_CLIENT_ID");
  if (!clientId || typeof body.clientId !== "string" || !timingSafeMatch(body.clientId, clientId)) return unauthorized();
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Banco não configurado" }, { status: 503 });
  const itemId = body.itemId || body.item?.id;
  if (!itemId) return NextResponse.json({ ok: true });
  const { data: connection } = await admin.from("institution_connections").select("user_id").eq("pluggy_item_id", itemId).maybeSingle();
  if (!connection?.user_id) return NextResponse.json({ ok: true });
  const sync = syncPluggyItem(admin, connection.user_id as string, itemId).catch(() => undefined);
  try { getCloudflareContext().ctx.waitUntil(sync); }
  catch { await sync; }
  return NextResponse.json({ ok: true });
}
