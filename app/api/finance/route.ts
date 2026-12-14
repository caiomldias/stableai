import { NextRequest, NextResponse } from "next/server";
import { applyUserChanges, isFinanceData, loadFinanceSnapshot, loadVerifiedFinanceSnapshot, saveFinanceState } from "@/lib/server-finance";
import { requireUser } from "@/lib/supabase-server";
import { isRateLimited } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const { admin, user, error } = await requireUser(request);
  if (!admin || !user) return NextResponse.json({ error }, { status: 401 });
  if (isRateLimited(`finance-get:${user.id}`, 60)) return NextResponse.json({ error: "Muitas requisições, tente em instantes." }, { status: 429 });
  try {
    const { state, revision } = await loadVerifiedFinanceSnapshot(admin, user.id);
    return NextResponse.json(state, { headers: { "X-Finance-Revision": revision } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar seus dados." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const { admin, user, error } = await requireUser(request);
  if (!admin || !user) return NextResponse.json({ error }, { status: 401 });
  if (isRateLimited(`finance-put:${user.id}`, 60)) return NextResponse.json({ error: "Muitas requisições, tente em instantes." }, { status: 429 });
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 2_000_000) return NextResponse.json({ error: "Dados acima do limite permitido." }, { status: 413 });
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2_000_000) return NextResponse.json({ error: "Dados acima do limite permitido." }, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "Formato de dados inválido." }, { status: 400 });
    }
    if (!isFinanceData(body)) return NextResponse.json({ error: "Formato de dados inválido." }, { status: 400 });
    const { state, revision } = await loadFinanceSnapshot(admin, user.id);
    if (request.headers.get("X-Finance-Revision") !== revision) {
      return NextResponse.json({ error: "Recarregue o aplicativo antes de salvar." }, { status: 409 });
    }
    const saved = await saveFinanceState(admin, user.id, applyUserChanges(state, body), revision);
    if (!saved) return NextResponse.json({ error: "Dados atualizados em paralelo. Recarregue o aplicativo." }, { status: 409 });
    return NextResponse.json({ ok: true }, { headers: { "X-Finance-Revision": saved } });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar a alteração." }, { status: 500 });
  }
}
