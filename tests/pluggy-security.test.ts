import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createConnectToken, deletePluggyItem, mergePluggyTransactions, syncPluggyItem } from "@/lib/pluggy";
import type { Transaction } from "@/lib/types";

describe("segurança da sincronização Pluggy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.PLUGGY_CLIENT_ID = "";
    process.env.PLUGGY_CLIENT_SECRET = "";
  });

  it("rejeita um item pertencente a outro usuário antes de consultar seus dados", async () => {
    process.env.PLUGGY_CLIENT_ID = "client-id-test";
    process.env.PLUGGY_CLIENT_SECRET = "client-secret-test";
    const item = crypto.randomUUID();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).not.toBe("DELETE");
      expect(init?.redirect).toBe("error");
      const url = String(input);
      if (url.endsWith("/auth")) return Response.json({ apiKey: "api-key-test" });
      if (url.endsWith("/items/" + item)) return Response.json({ id: item, clientUserId: "usuario-vitima" });
      throw new Error(`Consulta inesperada: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(syncPluggyItem({} as SupabaseClient, "usuario-atacante", item))
      .rejects.toThrow("Item não pertence a este usuário.");
    await expect(deletePluggyItem(item, "usuario-atacante")).rejects.toThrow("Item não pertence a este usuário.");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("pede apenas produtos de consulta ao criar o token de conexão", async () => {
    vi.stubEnv("PLUGGY_CLIENT_ID", "test");
    vi.stubEnv("PLUGGY_CLIENT_SECRET", "test");
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith("/auth")) return Response.json({ apiKey: "test" });
      expect(init.redirect).toBe("error");
      expect(JSON.parse(String(init.body)).options).toEqual({
        clientUserId: "user", avoidDuplicates: true,
        products: ["ACCOUNTS", "CREDIT_CARDS", "TRANSACTIONS", "PAYMENT_DATA", "INVESTMENTS"],
      });
      return Response.json({ accessToken: "temporary" });
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(createConnectToken("user")).resolves.toEqual({ accessToken: "temporary" });
  });

  it("preserva lançamentos manuais vinculados a uma conta sincronizada", () => {
    const transaction = (id: string, source: Transaction["source"]): Transaction => ({
      id,
      source,
      accountId: "conta-pluggy",
      description: id,
      amountCents: 1_000,
      currency: "BRL",
      date: "2026-08-22",
      flow: "EXPENSE",
      kind: "OTHER",
      category: "Outros",
      originalCategory: "Outros",
    });

    const result = mergePluggyTransactions(
      [transaction("manual", "MANUAL"), transaction("antiga", "PLUGGY")],
      new Set(["conta-pluggy"]),
      [transaction("nova", "PLUGGY")],
    );

    expect(result.map((item) => item.id)).toEqual(["manual", "nova"]);
  });
});
