import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyPluggySignature } from "@/lib/pluggy-webhook";
import { POST } from "@/app/api/pluggy/webhook/route";

const secret = "whsec_" + "a".repeat(64);
const sign = (body: string, t: number, key = secret) => `t=${t},v1=${createHmac("sha256", key).update(`${t}.${body}`).digest("hex")}`;

describe("assinatura do webhook Pluggy", () => {
  const body = JSON.stringify({ event: "item/updated", itemId: "x" });
  const now = 1_800_000_000;

  it("aceita assinatura válida e recente", () => {
    expect(verifyPluggySignature(sign(body, now), body, secret, now + 10)).toBe(true);
  });

  it("rejeita corpo alterado, chave errada, assinatura antiga e cabeçalho malformado", () => {
    expect(verifyPluggySignature(sign(body, now), body + " ", secret, now)).toBe(false);
    expect(verifyPluggySignature(sign(body, now, "outra"), body, secret, now)).toBe(false);
    expect(verifyPluggySignature(sign(body, now), body, secret, now + 301)).toBe(false);
    expect(verifyPluggySignature(null, body, secret, now)).toBe(false);
    expect(verifyPluggySignature("t=abc,v1=123", body, secret, now)).toBe(false);
  });
});

describe("rota do webhook Pluggy", () => {
  afterEach(() => vi.unstubAllEnvs());

  const call = (body: string, headers: Record<string, string>) =>
    POST(new NextRequest("https://app.test/api/pluggy/webhook", { method: "POST", body, headers }));

  it("recusa evento sem assinatura válida quando o segredo de assinatura existe", async () => {
    vi.stubEnv("PLUGGY_WEBHOOK_SECRET", "segredo");
    vi.stubEnv("PLUGGY_WEBHOOK_SIGNING_SECRET", secret);
    vi.stubEnv("PLUGGY_CLIENT_ID", "client-id");
    const body = JSON.stringify({ clientId: "client-id", itemId: "x" });
    const response = await call(body, { authorization: "Bearer segredo", "x-pluggy-signature": sign(body, 1) });
    expect(response.status).toBe(401);
  });

  it("recusa evento de outra aplicação Pluggy", async () => {
    vi.stubEnv("PLUGGY_WEBHOOK_SECRET", "segredo");
    vi.stubEnv("PLUGGY_CLIENT_ID", "client-id");
    const response = await call(JSON.stringify({ clientId: "outro", itemId: "x" }), { authorization: "Bearer segredo" });
    expect(response.status).toBe(401);
    expect((await call("null", { authorization: "Bearer segredo" })).status).toBe(401);
  });
});
