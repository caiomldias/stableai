import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { disconnectInstitution } from "@/lib/pluggy";
import { requireUser } from "@/lib/supabase-server";
import { isRateLimited } from "@/lib/rate-limit";

const schema = z.object({ itemId: z.string().uuid(), deleteData: z.boolean() });

export async function DELETE(request: NextRequest) {
  const { admin, user, error } = await requireUser(request);
  if (!admin || !user) return NextResponse.json({ error }, { status: 401 });
  if (isRateLimited(`pluggy-disconnect:${user.id}`, 10)) return NextResponse.json({ error: "Muitas requisições, tente em instantes." }, { status: 429 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 });

  try {
    const removed = await disconnectInstitution(admin, user.id, parsed.data.itemId, parsed.data.deleteData);
    if (!removed) return NextResponse.json({ error: "Conexão não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Não foi possível desconectar. Tente novamente em instantes." }, { status: 502 });
  }
}
