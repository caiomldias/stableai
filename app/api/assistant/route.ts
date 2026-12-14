import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase-server";
import { getServerEnv } from "@/lib/server-env";
import { isRateLimited } from "@/lib/rate-limit";

const bodySchema = z.object({
  question: z.string().trim().min(3).max(600),
  consent: z.literal(true),
  summary: z.object({
    incomeCents: z.number().int().nonnegative(),
    expenseCents: z.number().int().nonnegative(),
    monthlyMarginCents: z.number().int().nonnegative(),
    goals: z.array(z.object({ priceCents: z.number().int().nonnegative(), contributionCents: z.number().int().nonnegative() })).max(20),
  }),
});

type ResponseOutput = { type?: string; content?: { type?: string; text?: string }[] };

export async function POST(request: NextRequest) {
  const { user, error } = await requireUser(request);
  if (!user) return NextResponse.json({ error }, { status: 401 });
  if (isRateLimited(`assistant:${user.id}`, 10)) return NextResponse.json({ error: "Muitas requisições, tente em instantes." }, { status: 429 });
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 64_000) return NextResponse.json({ error: "Pergunta muito grande." }, { status: 413 });
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 64_000) return NextResponse.json({ error: "Pergunta muito grande." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Formato inválido." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Pergunta ou resumo inválido." }, { status: 400 });
  const apiKey = getServerEnv("OPENAI_API_KEY");
  if (!apiKey) return NextResponse.json({ error: "Modo IA ainda não configurado." }, { status: 503 });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: getServerEnv("OPENAI_MODEL") || "gpt-5.6-luna",
        store: false,
        max_output_tokens: 350,
        reasoning: { effort: "low" },
        instructions: "Você é um organizador financeiro educacional brasileiro. Responda em português claro, usando somente os valores agregados enviados. Não recomende compra ou venda de investimentos, não invente dados e não trate a resposta como aconselhamento profissional. Seja objetivo e termine com uma ação prática e segura.",
        input: JSON.stringify(parsed.data),
      }),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timeout);
    return NextResponse.json({ error: "A IA não respondeu. Tente novamente em instantes." }, { status: 502 });
  }
  clearTimeout(timeout);
  const result = await response.json().catch(() => null) as { output?: ResponseOutput[]; error?: { message?: string } } | null;
  if (!response.ok) return NextResponse.json({ error: "A IA não respondeu. Tente novamente em instantes." }, { status: 502 });
  const answer = result?.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
  if (!answer) return NextResponse.json({ error: "Resposta vazia da IA." }, { status: 502 });
  return NextResponse.json({ answer: answer.trim().slice(0, 4_000) });
}
