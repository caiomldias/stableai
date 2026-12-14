import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { emptyFinanceData } from "@/lib/empty-data";
import type { FinanceData } from "@/lib/types";
import { decryptSensitiveText, encryptSensitiveText } from "@/lib/field-encryption";

const id = z.string().min(1).max(200);
const text = z.string().max(2_000);
const cents = z.number().int().finite();
const currency = z.enum(["BRL", "USD"]);
const webUrl = z.url({ protocol: /^https?$/ }).max(2_048);
const financeDataSchema = z.object({
  accounts: z.array(z.object({ id, institution: text, name: text, type: z.enum(["BANK", "CREDIT"]), balanceCents: cents, currency, color: text }).strict()),
  transactions: z.array(z.object({ id, source: z.enum(["PLUGGY", "MANUAL"]), accountId: id, description: text, merchant: text.optional(), amountCents: cents, currency, date: text, flow: z.enum(["EXPENSE", "INCOME"]), kind: z.enum(["PIX", "CARD", "BOLETO", "RECURRING", "OTHER"]), category: text, originalCategory: text, note: text.optional(), tags: z.array(text).optional(), installment: z.object({ current: z.number().int().positive(), total: z.number().int().positive() }).strict().optional() }).strict()),
  budgets: z.array(z.object({ id, category: text, monthlyLimitCents: cents, currency }).strict()),
  recurring: z.array(z.object({ id, description: text, averageAmountCents: cents, currency, nextDate: text, confidence: z.number().finite(), confirmed: z.boolean() }).strict()),
  boletos: z.array(z.object({ id, description: text, issuer: text, amountCents: cents, currency, dueDate: text, status: z.enum(["PENDING", "PAID", "OVERDUE"]), digitableLine: text.optional(), source: z.enum(["PLUGGY", "MANUAL"]) }).strict()),
  sharedExpenses: z.array(z.object({ id, transactionId: id, person: text, amountCents: cents, currency, dueDate: text, installments: z.number().int().positive(), note: text.optional(), status: z.enum(["PENDING", "PAID", "OVERDUE"]) }).strict()),
  investments: z.array(z.object({ id, institution: text, name: text, type: text, balanceCents: cents, amountOriginalCents: cents.optional(), profitCents: cents.optional(), currency, annualRate: z.number().finite().optional() }).strict()),
  vaults: z.array(z.object({ id, name: text, icon: z.enum(["TRAVEL", "SAFETY", "HOME", "OTHER"]), targetCents: cents, savedCents: cents, currency, contributions: z.array(z.object({ id, amountCents: cents, date: text }).strict()) }).strict()),
  goals: z.array(z.object({ id, name: text, priceCents: cents, savedCents: cents, contributionCents: cents, currency, frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY"]), estimatedDate: text, status: z.enum(["ACTIVE", "COMPLETED"]) }).strict()),
  wishlist: z.array(z.object({ id, url: webUrl, title: text, image: webUrl.optional(), priceCents: cents, currency, contributionCents: cents, frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY"]), createdAt: text }).strict()),
  connections: z.array(z.object({ id, itemId: id.optional(), institution: text, status: z.enum(["CONNECTED", "SYNCING", "ERROR"]), lastSyncAt: text.optional(), products: z.array(text) }).strict()),
  notifications: z.object({ inApp: z.boolean(), email: z.boolean(), push: z.boolean(), daysBefore: z.number().int().min(0).max(30) }).strict(),
}).strict();

async function readFinanceRecord(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from("finance_state").select("payload,revision").eq("user_id", userId).single();
  if (error) throw error;
  if (!data?.revision) throw new Error("Estado financeiro indisponível.");
  return data;
}

export async function loadFinanceSnapshot(admin: SupabaseClient, userId: string) {
  const data = await readFinanceRecord(admin, userId);
  return { state: await decodeFinanceData(data.payload, userId), revision: data.revision as string };
}

export async function loadFinanceState(admin: SupabaseClient, userId: string) {
  return (await loadFinanceSnapshot(admin, userId)).state;
}

// Only upgrade a legacy record after MFA. Never overwrite a concurrent edit.
export async function loadVerifiedFinanceSnapshot(admin: SupabaseClient, userId: string) {
  const data = await readFinanceRecord(admin, userId);
  const state = await decodeFinanceData(data.payload, userId);
  if ("sealed" in data.payload) return { state, revision: data.revision as string };
  if (!isFinanceData(state)) throw new Error("Revise o histórico antes da conversão.");
  const revision = await saveFinanceState(admin, userId, state, data.revision);
  if (!revision) throw new Error("Histórico alterado durante a conversão.");
  return { state, revision };
}

export async function encodeFinanceData(payload: FinanceData, userId: string) {
  return { sealed: await encryptSensitiveText(JSON.stringify(payload), "StableAI:finance:v1:" + userId) };
}

export async function decodeFinanceData(payload: unknown, userId: string): Promise<FinanceData> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Dados financeiros inválidos.");
  if ("sealed" in payload) {
    if (typeof payload.sealed !== "string") throw new Error("Formato de criptografia inválido.");
    return JSON.parse(await decryptSensitiveText(payload.sealed, "StableAI:finance:v1:" + userId));
  }
  // Legacy snapshots have only the boleto line encrypted.
  if (Object.keys(payload).some(key => !Object.hasOwn(emptyFinanceData, key))) throw new Error("Formato desconhecido.");
  const result = { ...structuredClone(emptyFinanceData), ...(payload as Partial<FinanceData>) };
  result.transactions = result.transactions.map((transaction) => ({
    ...transaction,
    source: transaction.source ?? "PLUGGY",
  }));
  result.boletos = await Promise.all(result.boletos.map(async (boleto) => ({ ...boleto, digitableLine: boleto.digitableLine ? await decryptSensitiveText(boleto.digitableLine) : undefined })));
  return result;
}

export async function saveFinanceState(admin: SupabaseClient, userId: string, payload: FinanceData, revision: string) {
  const { data, error } = await admin.from("finance_state")
    .update({ payload: await encodeFinanceData(payload, userId), revision: crypto.randomUUID(), updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("revision", revision).select("revision").maybeSingle();
  if (error) throw error;
  return data?.revision as string | undefined;
}

export function applyUserChanges(current: FinanceData, input: FinanceData): FinanceData {
  const bank = current.transactions.filter(t => t.source === "PLUGGY");
  const bankIds = new Set(bank.map(t => t.id));
  const edits = new Map(input.transactions.filter(t => t.source === "PLUGGY").map(t => [t.id, t]));
  const bills = current.boletos.filter(b => b.source === "PLUGGY");
  const billIds = new Set(bills.map(b => b.id));
  const confirmed = new Map(input.recurring.map(r => [r.id, r.confirmed]));
  return {
    ...input,
    accounts: current.accounts,
    investments: current.investments,
    connections: current.connections,
    transactions: [
      ...bank.map(t => {
        const edit = edits.get(t.id);
        return edit ? { ...t, category: edit.category, note: edit.note, tags: edit.tags } : t;
      }),
      ...input.transactions.filter(t => t.source === "MANUAL" && !bankIds.has(t.id)),
    ],
    boletos: [...bills, ...input.boletos.filter(b => b.source === "MANUAL" && !billIds.has(b.id))],
    recurring: current.recurring.map(r => ({ ...r, confirmed: confirmed.get(r.id) ?? r.confirmed })),
  };
}

export function isFinanceData(value: unknown): value is FinanceData {
  return financeDataSchema.safeParse(value).success;
}
