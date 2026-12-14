import { NextRequest, NextResponse } from "next/server";
import { createConnectToken } from "@/lib/pluggy";
import { encodeFinanceData, loadFinanceState } from "@/lib/server-finance";
import { requireUser } from "@/lib/supabase-server";
import { isRateLimited } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const { admin, user, error } = await requireUser(request);
  if (!admin || !user) return NextResponse.json({ error }, { status: 401 });
  if (isRateLimited(`pluggy-connect:${user.id}`, 10)) return NextResponse.json({ error: "Muitas requisições, tente em instantes." }, { status: 429 });
  try {
    // Do not initiate consent unless this user's state can be read and encrypted.
    await encodeFinanceData(await loadFinanceState(admin, user.id), user.id);
    return NextResponse.json(await createConnectToken(user.id));
  } catch {
    return NextResponse.json({ error: "Falha ao iniciar a conexão. Tente novamente em instantes." }, { status: 502 });
  }
}
