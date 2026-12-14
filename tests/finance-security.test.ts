import { afterEach, describe, expect, it, vi } from "vitest";
import { demoData } from "@/lib/demo-data";
import { emptyFinanceData } from "@/lib/empty-data";
import { removeConnection } from "@/lib/pluggy";
import { applyUserChanges, decodeFinanceData, encodeFinanceData, loadVerifiedFinanceSnapshot } from "@/lib/server-finance";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPushEndpoint } from "@/lib/web-push";

afterEach(() => vi.unstubAllEnvs());

describe("proteção do histórico bancário", () => {
  it("converte o histórico uma única vez com a revisão e o titular corretos", async () => {
    vi.stubEnv("BOLETO_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    let row: { payload: unknown; revision: string } = { payload: demoData, revision: "old" };
    const query = {
      select: () => query,
      eq: vi.fn(() => query),
      single: async () => ({ data: row }),
      update: vi.fn((next: typeof row) => { row = next; return query; }),
      maybeSingle: async () => ({ data: { revision: row.revision } }),
    };
    const admin = { from: () => query } as unknown as SupabaseClient;
    const first = await loadVerifiedFinanceSnapshot(admin, "one");
    expect(first.revision).not.toBe("old");
    expect(query.eq).toHaveBeenCalledWith("user_id", "one");
    expect(query.eq).toHaveBeenCalledWith("revision", "old");
    expect(Object.keys(row.payload as object)).toEqual(["sealed"]);
    expect((await loadVerifiedFinanceSnapshot(admin, "one")).state).toEqual(demoData);
    expect(query.update).toHaveBeenCalledTimes(1);
  });

  it("interrompe a conversão quando a versão original mudou", async () => {
    vi.stubEnv("BOLETO_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const q = {
      select: () => q, eq: () => q, update: () => q,
      single: async () => ({ data: { payload: {}, revision: "old" } }),
      maybeSingle: async () => ({ data: null }),
    };
    const admin = { from: () => q } as unknown as SupabaseClient;
    await expect(loadVerifiedFinanceSnapshot(admin, "one")).rejects.toThrow("Histórico alterado");
  });
  it("cifra por usuário, rejeita adulteração e lê a versão antiga", async () => {
    vi.stubEnv("BOLETO_ENCRYPTION_KEY", Buffer.alloc(32, 5).toString("base64"));
    const stored = await encodeFinanceData(demoData, "one");
    expect(stored.sealed).not.toContain(demoData.accounts[0].name);
    expect((await encodeFinanceData(demoData, "one")).sealed).not.toBe(stored.sealed);
    await expect(decodeFinanceData(stored, "one")).resolves.toEqual(demoData);
    await expect(decodeFinanceData(stored, "two")).rejects.toThrow();
    await expect(decodeFinanceData({ sealed: stored.sealed.slice(0, -5) }, "one")).rejects.toThrow();
    await expect(decodeFinanceData({ sealed: "unknown" }, "one")).rejects.toThrow();
    await expect(decodeFinanceData({}, "one")).resolves.toEqual(emptyFinanceData);
  });

  it("permite anotações, sem aceitar saldos, boletos ou transações importadas do cliente", () => {
    const original = demoData.transactions[0];
    const input = structuredClone(emptyFinanceData);
    input.transactions = [
      { ...original, amountCents: 1, note: "conferido" },
      { ...original, source: "MANUAL" },
      { ...original, id: "forged" },
      { ...original, id: "manual", source: "MANUAL" },
    ];
    const saved = applyUserChanges(demoData, input);
    expect(saved.accounts).toEqual(demoData.accounts);
    expect(saved.connections).toEqual(demoData.connections);
    expect(saved.investments).toEqual(demoData.investments);
    expect(saved.transactions.filter(t => t.id === original.id)).toEqual([{ ...original, note: "conferido" }]);
    expect(saved.transactions.some(t => t.id === "forged")).toBe(false);
    expect(saved.transactions.some(t => t.id === "manual")).toBe(true);
    expect(saved.boletos).toEqual(demoData.boletos.filter(b => b.source === "PLUGGY"));
  });

  it("isola conexões homônimas e apaga boletos derivados sem apagar entradas manuais", () => {
    const data = structuredClone(demoData);
    const tx = data.transactions[0];
    data.accounts = ["one", "two"].map(id => ({ ...data.accounts[0], id }));
    data.transactions = [{ ...tx, accountId: "one" }, { ...tx, accountId: "one", id: "manual", source: "MANUAL" }];
    data.boletos[0] = { ...data.boletos[0], id: "boleto-" + tx.id, source: "PLUGGY" };
    const index = { id: data.connections[0].id, account_ids: ["one"], investment_ids: [data.investments[0].id] };
    const keep = removeConnection(data, index, false);
    expect(keep.transactions).toEqual(data.transactions);
    expect(keep.connections.some(c => c.id === index.id)).toBe(false);
    const deleted = removeConnection(data, index, true);
    expect(deleted.accounts.map(a => a.id)).toEqual(["two"]);
    expect(deleted.transactions.map(t => t.id)).toEqual(["manual"]);
    expect(deleted.boletos).toEqual(data.boletos.slice(1));
    expect(deleted.investments).toEqual(data.investments.slice(1));
    expect(deleted.recurring).toEqual([]);
  });

  it("restringe os destinos das notificações", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    for (const url of ["https://example.org", "https://web.push.apple.com.example.org", "https://fcm.googleapis.com:9999", "https://user@fcm.googleapis.com"]) {
      expect(isPushEndpoint(url)).toBe(false);
    }
  });
});
