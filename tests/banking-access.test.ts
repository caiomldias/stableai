import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/supabase-server";
import { POST } from "@/app/api/pluggy/connect-token/route";

const { getUser, rpc, connect, single } = vi.hoisted(() => ({
  getUser: vi.fn(), rpc: vi.fn(), connect: vi.fn(), single: vi.fn(),
}));
vi.mock("@/lib/server-env", () => ({ getServerEnv: (key: string) => key === "BOLETO_ENCRYPTION_KEY" ? "" : "test" }));
vi.mock("@/lib/pluggy", () => ({ createConnectToken: connect }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser }, rpc,
    from: () => ({ select: () => ({ eq: () => ({ single }) }) }),
  }),
}));

function request(overrides = {}) {
  const claims = { sub: "owner", session_id: "session", aal: "aal2", role: "authenticated", ...overrides };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return new NextRequest("https://example.test/api/pluggy/connect-token", {
    method: "POST", headers: { authorization: "Bearer test." + payload + ".test" },
  });
}

describe("autorização bancária", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "owner", factors: [{ factor_type: "totp", status: "verified" }] } } });
    rpc.mockResolvedValue({ data: true });
    single.mockResolvedValue({ data: { revision: "v1", payload: {} } });
  });

  it("confere a sessão ativa do mesmo usuário após validar o token", async () => {
    expect((await requireUser(request())).user?.id).toBe("owner");
    expect(rpc).toHaveBeenCalledWith("stableai_session_active", { p_user_id: "owner", p_session_id: "session" });
  });
  it.each([{ aal: "aal1" }, { session_id: null }, { sub: "other" }, { role: "anon" }])("bloqueia claims insuficientes %o", async claims => {
    expect((await POST(request(claims))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
  it("rejeita token recusado pelo provedor e fator removido", async () => {
    getUser.mockResolvedValueOnce({ error: new Error() });
    expect((await requireUser(request())).user).toBeNull();
    getUser.mockResolvedValueOnce({ data: { user: { id: "owner", factors: [] } } });
    expect((await requireUser(request())).user).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([{ data: false }, { data: null, error: "offline" }])("nega sessão revogada ou não verificável", async result => {
    rpc.mockResolvedValue(result);
    expect((await POST(request())).status).toBe(401);
    expect(connect).not.toHaveBeenCalled();
  });
  it("não inicia consentimento sem chave de criptografia", async () => {
    expect((await POST(request())).status).toBe(502);
    expect(single).toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
});
