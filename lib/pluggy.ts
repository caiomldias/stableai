import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyTransaction, normalizeDescription } from "@/lib/finance";
import { encodeFinanceData, isFinanceData, loadFinanceSnapshot } from "@/lib/server-finance";
import { z } from "zod";
import { getServerEnv } from "@/lib/server-env";
import { bankingProducts } from "@/lib/banking-products";
import type { Account, Boleto, Connection, FinanceData, Investment, RecurringPayment, Transaction } from "@/lib/types";

const PLUGGY_API = "https://api.pluggy.ai";
function pluggyFetch(path: string, init: RequestInit) {
  return fetch(PLUGGY_API + path, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });
}
let apiKeyCache: { value: string; expiresAt: number } | null = null;

type JsonRecord = Record<string, unknown>;

const record = (value: unknown): JsonRecord => value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
const text = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback;
const number = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;

export async function getPluggyApiKey() {
  if (apiKeyCache && apiKeyCache.expiresAt > Date.now() + 60_000) return apiKeyCache.value;
  const clientId = getServerEnv("PLUGGY_CLIENT_ID");
  const clientSecret = getServerEnv("PLUGGY_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Credenciais da Pluggy não configuradas no servidor.");
  const response = await pluggyFetch("/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
    cache: "no-store",
  });
  const result = await response.json() as JsonRecord;
  if (!response.ok || !text(result.apiKey)) throw new Error(text(result.message, "Falha ao autenticar na Pluggy."));
  apiKeyCache = { value: text(result.apiKey), expiresAt: Date.now() + 110 * 60_000 };
  return apiKeyCache.value;
}

export async function createConnectToken(userId: string) {
  const apiKey = await getPluggyApiKey();
  const response = await pluggyFetch("/connect_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify({
      options: {
        clientUserId: userId,
        avoidDuplicates: true,
        products: bankingProducts,
      },
    }),
    cache: "no-store",
  });
  const result = await response.json() as JsonRecord;
  const connectToken = text(result.accessToken, text(result.connectToken));
  if (!response.ok || !connectToken) throw new Error("Não foi possível criar o token de conexão.");
  return { accessToken: connectToken };
}

async function ownedItem(itemId: string, userId: string, apiKey: string) {
  z.string().uuid().parse(itemId);
  const response = await pluggyFetch("/items/" + itemId, { headers: { "X-API-KEY": apiKey } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Falha ao consultar a conexão.");
  const item = record(await response.json());
  if (!userId || item.id !== itemId || item.clientUserId !== userId) throw new Error("Item não pertence a este usuário.");
  return item;
}

export async function deletePluggyItem(itemId: string, userId: string) {
  const apiKey = await getPluggyApiKey();
  if (!await ownedItem(itemId, userId, apiKey)) return;
  const response = await pluggyFetch("/items/" + itemId, {
    method: "DELETE",
    headers: { "X-API-KEY": apiKey },
    cache: "no-store",
  });
  if (!response.ok && response.status !== 404) {
    const result = await response.json().catch(() => ({})) as JsonRecord;
    throw new Error(text(result.message, "Não foi possível desconectar a instituição na Pluggy."));
  }
}

async function pluggyGet(path: string, apiKey: string) {
  const response = await pluggyFetch(path, { headers: { "X-API-KEY": apiKey } });
  const result = await response.json() as JsonRecord;
  if (!response.ok) throw new Error(text(result.message, `Falha ao consultar ${path}.`));
  return result;
}

async function listAll(path: string, apiKey: string, maxPages = 20): Promise<JsonRecord[]> {
  const output: JsonRecord[] = [];
  const original = new URL(path, PLUGGY_API);
  const scope = original.pathname === "/v2/transactions" ? "accountId" : "itemId";
  const owner = original.searchParams.get(scope);
  const ids = new Set<string>();
  let next = path;
  for (let page = 0; page < maxPages; page++) {
    const response: JsonRecord = await pluggyGet(next, apiKey);
    if (!Array.isArray(response.results)) throw new Error("Resposta incompleta.");
    for (const raw of response.results) {
      const entry = record(raw);
      const id = text(entry.id);
      if (!id || ids.has(id) || !owner || entry[scope] !== owner) throw new Error("Registro bancário inconsistente.");
      ids.add(id);
      output.push(entry);
    }
    if (original.pathname === "/accounts" && response.next == null) return output;
    if (response.next === null) return output;
    const query = text(response.next);
    const params = new URLSearchParams(query);
    if (!query.startsWith("?") || params.getAll(scope).length !== 1 || params.get(scope) !== owner || !params.get("after")) {
      throw new Error("Paginação bancária inválida.");
    }
    next = original.pathname + query;
  }
  throw new Error("Sincronização incompleta.");
}

function institutionName(item: JsonRecord) {
  const connector = record(item.connector);
  return text(connector.name, text(item.connectorName, "Instituição financeira"));
}

function mapAccount(raw: JsonRecord, institution: string): Account {
  const type = text(raw.type) === "CREDIT" ? "CREDIT" : "BANK";
  return {
    id: text(raw.id),
    institution,
    name: text(raw.marketingName, text(raw.name, type === "CREDIT" ? "Cartão" : "Conta")),
    type,
    balanceCents: Math.round(number(raw.balance) * 100),
    currency: text(raw.currencyCode) === "USD" ? "USD" : "BRL",
    color: type === "CREDIT" ? "#B9A6F4" : "#7CCCF4",
  };
}

function mapTransaction(raw: JsonRecord, account: Account): Transaction {
  const description = text(raw.description, text(raw.descriptionRaw, "Movimentação"));
  const rawAmount = number(raw.amount);
  const pluggyType = text(raw.type);
  const flow = account.type === "CREDIT"
    ? (rawAmount >= 0 ? "EXPENSE" : "INCOME")
    : (pluggyType === "CREDIT" ? "INCOME" : "EXPENSE");
  const kind = classifyTransaction(description, account.type);
  return {
    id: text(raw.id),
    source: "PLUGGY",
    accountId: account.id,
    description,
    merchant: text(record(raw.merchant).name) || undefined,
    amountCents: Math.abs(Math.round(rawAmount * 100)),
    currency: account.currency,
    date: text(raw.date).slice(0, 10),
    flow,
    kind,
    category: text(raw.category, "Outros"),
    originalCategory: text(raw.category, "Outros"),
    installment: number(record(raw.creditCardMetadata).totalInstallments) > 1 ? {
      current: number(record(raw.creditCardMetadata).installmentNumber, 1),
      total: number(record(raw.creditCardMetadata).totalInstallments, 1),
    } : undefined,
  };
}

function mapInvestment(raw: JsonRecord, institution: string): Investment {
  return {
    id: text(raw.id),
    institution: text(record(raw.institution).name, institution),
    name: text(raw.name, text(raw.code, "Investimento")),
    type: text(raw.subtype, text(raw.type, "Investimento")).replaceAll("_", " "),
    balanceCents: Math.round(number(raw.balance, number(raw.amount)) * 100),
    amountOriginalCents: raw.amountOriginal == null ? undefined : Math.round(number(raw.amountOriginal) * 100),
    profitCents: raw.amountProfit == null ? undefined : Math.round(number(raw.amountProfit) * 100),
    currency: text(raw.currencyCode) === "USD" ? "USD" : "BRL",
    annualRate: raw.annualRate == null ? undefined : number(raw.annualRate),
  };
}

function boletoFromTransaction(raw: JsonRecord, transaction: Transaction): Boleto | null {
  const paymentData = record(raw.paymentData);
  const metadata = record(paymentData.boletoMetadata);
  const digitableLine = text(metadata.digitableLine);
  if (!digitableLine && transaction.kind !== "BOLETO") return null;
  return {
    id: `boleto-${transaction.id}`,
    description: transaction.description,
    issuer: text(record(raw.merchant).name, "Beneficiário não informado"),
    amountCents: Math.round(number(metadata.baseAmount, transaction.amountCents / 100) * 100),
    currency: transaction.currency,
    dueDate: text(paymentData.dueDate, transaction.date).slice(0, 10),
    status: text(raw.status) === "POSTED" ? "PAID" : "PENDING",
    digitableLine: digitableLine || undefined,
    source: "PLUGGY",
  };
}

function detectRecurring(transactions: Transaction[]): RecurringPayment[] {
  const grouped = new Map<string, Transaction[]>();
  transactions.filter((item) => item.flow === "EXPENSE").forEach((item) => {
    const key = `${item.currency}:${normalizeDescription(item.description)}`;
    if (!key.split(":")[1]) return;
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  });
  return [...grouped.entries()].flatMap(([key, items]) => {
    if (items.length < 3) return [];
    const average = items.reduce((sum, item) => sum + item.amountCents, 0) / items.length;
    const variance = Math.max(...items.map((item) => Math.abs(item.amountCents - average) / Math.max(average, 1)));
    if (variance > .1) return [];
    const latest = [...items].sort((a, b) => b.date.localeCompare(a.date))[0];
    const next = new Date(`${latest.date}T12:00:00`); next.setMonth(next.getMonth() + 1);
    return [{ id: `rec-${key}`, description: latest.description, averageAmountCents: Math.round(average), currency: latest.currency, nextDate: next.toISOString().slice(0, 10), confidence: Math.max(.7, 1 - variance), confirmed: false }];
  });
}

export async function syncPluggyItem(admin: SupabaseClient, userId: string, itemId: string) {
  const apiKey = await getPluggyApiKey();
  const item = await ownedItem(itemId, userId, apiKey);
  if (!item) throw new Error("Item não encontrado.");
  let { state, revision } = await loadFinanceSnapshot(admin, userId);
  let previous = await connectionFor(admin, userId, itemId);
  const institution = institutionName(item);
  if (!previous) {
    // Record consent before downloading. A failed first import must still be revocable.
    if (!await ownedItem(itemId, userId, apiKey)) throw new Error("Item removido.");
    const id = crypto.randomUUID();
    state.connections.push({ id, itemId, institution, status: "SYNCING", products: [] });
    const { error } = await admin.rpc("stableai_commit_connection", {
      p_user_id: userId, p_revision: revision, p_payload: await encodeFinanceData(state, userId),
      p_connection_id: id, p_item_id: itemId, p_action: "pluggy.register", p_accounts: [], p_investments: [],
    });
    if (error) throw error;
    ({ state, revision } = await loadFinanceSnapshot(admin, userId));
    previous = await connectionFor(admin, userId, itemId);
    if (previous?.id !== id) throw new Error("Conexão alterada.");
  }
  if (item.status !== "UPDATED" || item.executionStatus === "PARTIAL_SUCCESS") throw new Error("Importação incompleta.");
  const rawAccounts = await listAll(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey);
  const accounts = rawAccounts.map((entry) => mapAccount(entry, institution));
  const sixMonthsAgo = new Date(); sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const rawTransactionsByAccount = await Promise.all(accounts.map(async (account) => ({
    account,
    items: await listAll(`/v2/transactions?accountId=${encodeURIComponent(account.id)}&dateFrom=${sixMonthsAgo.toISOString().slice(0, 10)}`, apiKey),
  })));
  const transactions: Transaction[] = [];
  const boletos: Boleto[] = [];
  rawTransactionsByAccount.forEach(({ account, items }) => items.forEach((entry) => {
    const transaction = mapTransaction(entry, account);
    transactions.push(transaction);
    const boleto = boletoFromTransaction(entry, transaction);
    if (boleto) boletos.push(boleto);
  }));
  const rawInvestments = await listAll(`/v2/investments?itemId=${encodeURIComponent(itemId)}`, apiKey);
  const investments = rawInvestments.map((entry) => mapInvestment(entry, institution));
  const products = [...new Set([accounts.length ? "Contas" : "", transactions.length ? "Transações" : "", accounts.some((entry) => entry.type === "CREDIT") ? "Cartões" : "", investments.length ? "Investimentos" : ""].filter(Boolean))];
  const now = new Date().toISOString();

  const id = previous.id;
  const accountIds = accounts.map(a => a.id);
  const investmentIds = investments.map(i => i.id);
  const edits = new Map(state.transactions.filter(t => t.source === "PLUGGY").map(t => [t.id, t]));
  for (const t of transactions) {
    const old = edits.get(t.id);
    if (!old) continue;
    if (old.category !== old.originalCategory) t.category = old.category;
    t.note = old.note;
    t.tags = old.tags;
  }
  const next = removeConnection(state, {
    id, account_ids: [...previous.account_ids, ...accountIds],
    investment_ids: [...previous.investment_ids, ...investmentIds],
  }, true);
  next.accounts.push(...accounts);
  next.transactions.push(...transactions);
  next.investments.push(...investments);
  next.boletos.push(...boletos);
  next.recurring = recurringAfterChange(next.transactions, state.recurring);
  const connection: Connection = { id, itemId, institution, status: "CONNECTED", lastSyncAt: now, products };
  next.connections.push(connection);
  if (!isFinanceData(next)) throw new Error("Dados importados fora do formato esperado.");
  const { error } = await admin.rpc("stableai_commit_connection", {
    p_user_id: userId, p_revision: revision, p_payload: await encodeFinanceData(next, userId),
    p_connection_id: id, p_item_id: itemId, p_action: "pluggy.sync",
    p_accounts: accountIds, p_investments: investmentIds,
  });
  if (error) throw error;
  return { institution, counts: { accounts: accounts.length, transactions: transactions.length, investments: investments.length, boletos: boletos.length } };
}

type ConnectionIndex = { id: string; account_ids: string[]; investment_ids: string[] };

async function connectionFor(admin: SupabaseClient, userId: string, itemId: string) {
  const { data, error } = await admin.from("institution_connections")
    .select("id,account_ids,investment_ids").eq("user_id", userId).eq("pluggy_item_id", itemId).maybeSingle();
  if (error) throw error;
  return data as ConnectionIndex | null;
}

function recurringAfterChange(transactions: Transaction[], previous: RecurringPayment[]) {
  const confirmed = new Set(previous.filter(r => r.confirmed).map(r => r.id));
  return detectRecurring(transactions).map(r => ({ ...r, confirmed: confirmed.has(r.id) }));
}

export function removeConnection(state: FinanceData, index: ConnectionIndex, deleteData: boolean): FinanceData {
  const connections = state.connections.filter(c => c.id !== index.id);
  if (!deleteData) return { ...state, connections };
  const accounts = new Set(index.account_ids);
  const investments = new Set(index.investment_ids);
  const removedBills = new Set(state.transactions
    .filter(t => t.source === "PLUGGY" && accounts.has(t.accountId)).map(t => "boleto-" + t.id));
  const transactions = mergePluggyTransactions(state.transactions, accounts, []);
  return {
    ...state, connections, transactions,
    accounts: state.accounts.filter(a => !accounts.has(a.id)),
    investments: state.investments.filter(i => !investments.has(i.id)),
    boletos: state.boletos.filter(b => b.source === "MANUAL" || !removedBills.has(b.id)),
    recurring: recurringAfterChange(transactions, state.recurring),
  };
}

export async function disconnectInstitution(admin: SupabaseClient, userId: string, itemId: string, deleteData: boolean) {
  const { state, revision } = await loadFinanceSnapshot(admin, userId);
  const connection = await connectionFor(admin, userId, itemId);
  if (!connection) return false;
  const payload = await encodeFinanceData(removeConnection(state, connection, deleteData), userId);
  await deletePluggyItem(itemId, userId);
  const { error } = await admin.rpc("stableai_commit_connection", {
    p_user_id: userId, p_revision: revision, p_payload: payload,
    p_connection_id: connection.id, p_item_id: itemId,
    p_action: deleteData ? "pluggy.disconnect_and_delete" : "pluggy.disconnect_keep_history",
    p_accounts: [], p_investments: [],
  });
  if (error) throw error;
  return true;
}

export function mergePluggyTransactions(
  current: Transaction[],
  replacedAccountIds: ReadonlySet<string>,
  incoming: Transaction[],
) {
  return [
    ...current.filter((entry) => entry.source === "MANUAL" || !replacedAccountIds.has(entry.accountId)),
    ...incoming,
  ];
}
