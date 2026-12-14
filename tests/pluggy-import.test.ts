import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { syncPluggyItem } from "@/lib/pluggy";
import { decodeFinanceData } from "@/lib/server-finance";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function fixture(otherAccount: boolean) {
  vi.stubEnv("BOLETO_ENCRYPTION_KEY", Buffer.alloc(32, 8).toString("base64"));
  vi.stubEnv("PLUGGY_CLIENT_ID", "test");
  vi.stubEnv("PLUGGY_CLIENT_SECRET", "test");
  const itemId = crypto.randomUUID();
  let payload = {};
  let connection: unknown = null;
  const rpc = vi.fn(async (_name, args) => {
    connection = { id: args.p_connection_id, account_ids: args.p_accounts, investment_ids: args.p_investments };
    payload = args.p_payload;
    return { error: null };
  });
  const query = {
    select: () => query, eq: () => query,
    single: async () => ({ data: { payload, revision: "rev" } }),
    maybeSingle: async () => ({ data: connection }),
  };
  const admin = { from: () => query, rpc } as unknown as SupabaseClient;
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input);
    expect(url.origin).toBe("https://api.pluggy.ai");
    if (url.pathname === "/auth") return Response.json({ apiKey: "fake" });
    if (url.pathname === "/items/" + itemId) return Response.json({ id: itemId, clientUserId: "owner", status: "UPDATED" });
    if (url.pathname === "/accounts") return Response.json({ results: [{ id: "a", itemId, balance: 50 }] });
    if (url.pathname === "/v2/investments") return Response.json({ results: [], next: null });
    if (url.pathname === "/v2/transactions") {
      const second = url.searchParams.has("after");
      if (!second) expect(url.searchParams.has("dateFrom")).toBe(true);
      return Response.json({
        results: [{ accountId: "a", id: second ? "t2" : "t1", amount: -10, date: "2026-10-01" }],
        next: second ? null : "?accountId=" + (otherAccount ? "b" : "a") + "&after=abc",
      });
    }
    throw new Error("Unexpected request");
  }));
  return { admin, itemId, rpc, state: () => decodeFinanceData(payload, "owner") };
}

it("registra a conexão antes da importação e grava as duas páginas no histórico cifrado", async () => {
  const { admin, itemId, rpc, state } = fixture(false);
  await syncPluggyItem(admin, "owner", itemId);
  expect(rpc.mock.calls.map(call => call[1].p_action)).toEqual(["pluggy.register", "pluggy.sync"]);
  const saved = await state();
  expect(saved.transactions.map(t => t.id)).toEqual(["t1", "t2"]);
  expect(saved.connections[0].status).toBe("CONNECTED");
});

it("recusa mudança de conta na paginação e preserva a conexão para revogação", async () => {
  const { admin, itemId, rpc, state } = fixture(true);
  await expect(syncPluggyItem(admin, "owner", itemId)).rejects.toThrow("Paginação bancária inválida.");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect((await state()).transactions).toEqual([]);
  expect((await state()).connections[0].itemId).toBe(itemId);
});
