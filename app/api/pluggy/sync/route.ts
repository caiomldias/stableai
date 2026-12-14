import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncPluggyItem } from "@/lib/pluggy";
import { requireUser } from "@/lib/supabase-server";
import { isRateLimited } from "@/lib/rate-limit";

const bodySchema = z.object({ itemId: z.string().uuid() });

export async function POST(request: NextRequest) {
  const { admin, user, error } = await requireUser(request);
  if (!admin || !user) return NextResponse.json({ error }, { status: 401 });
  if (isRateLimited(`pluggy-sync:${user.id}`, 10)) return NextResponse.json({ error: "Muitas requisições, tente em instantes." }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Identificador de conexão inválido." }, { status: 400 });
  try {
    return NextResponse.json(await syncPluggyItem(admin, user.id, parsed.data.itemId));
  } catch {
    return NextResponse.json({ error: "Importação pendente. Confira a conexão no app e o consentimento no seu banco." }, { status: 502 });
  }
}
