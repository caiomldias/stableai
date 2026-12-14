"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bank,
  Barcode,
  BellRinging,
  CreditCard,
  Eye,
  EyeSlash,
  Target,
  ChartBar,
  ArrowLeft,
  HandCoins,
  LockKey,
  Wallet,
} from "@phosphor-icons/react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AppView } from "@/components/finance-app";
import { useLocale } from "@/components/locale-provider";
import { categoryExpenses, money, monthlyExpenses, shortDate, totalsByCurrency } from "@/lib/finance";
import type { FinanceData } from "@/lib/types";

const palette = ["#137bff", "#4b66ed", "#6a52ef", "#56adff", "#8a9aff"];

export function DashboardView({ data, setView, demo, name, onConnectBank }: { data: FinanceData; setView: (view: AppView) => void; demo: boolean; name: string; onConnectBank: () => void }) {
  const { currency, language, t } = useLocale();
  const english = language === "en-US";
  const [hidden, setHidden] = useState(false);
  const [insights, setInsights] = useState(false);
  const now = new Date();
  const latestTransaction = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
  const [month, setMonth] = useState(latestTransaction?.slice(0, 7) || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const periodTransactions = data.transactions.filter((item) => item.date.startsWith(month));
  const totals = totalsByCurrency(periodTransactions);
  const brl = totals.find((item) => item.currency === "BRL")!;
  const usd = totals.find((item) => item.currency === "USD")!;
  const selectedTotals = currency === "BRL" ? brl : usd;
  const trend = monthlyExpenses(data.transactions, currency);
  const categories = categoryExpenses(periodTransactions, currency);
  const balance = data.accounts.filter((item) => item.currency === currency && item.type === "BANK").reduce((sum, item) => sum + item.balanceCents, 0);
  const goal = data.goals.find((item) => item.currency === currency && item.status === "ACTIVE");
  const goalProgress = goal ? Math.min(100, Math.round(goal.savedCents / Math.max(1, goal.priceCents) * 100)) : 0;
  const recent = [...periodTransactions].filter((item) => item.currency === currency).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const upcoming = [
    ...data.boletos.filter((item) => item.status !== "PAID").map((item) => ({ id: item.id, name: item.description, date: item.dueDate, amount: item.amountCents, currency: item.currency, icon: Barcode })),
    ...data.recurring.filter((item) => item.confirmed).map((item) => ({ id: item.id, name: item.description, date: item.nextDate, amount: item.averageAmountCents, currency: item.currency, icon: BellRinging })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);

  return (
    <div className="stack dashboard-reference">
      {insights ? <header className="insights-heading"><button className="inline-action" type="button" onClick={() => setInsights(false)}><ArrowLeft size={20} />{english ? "Back" : "Voltar"}</button><h2>{english ? "Intelligence for your" : "Inteligência para seu"} <span>{english ? "financial life" : "dinheiro render"}</span></h2><p>{english ? "Understand your spending and plan your next steps." : "Entenda seus hábitos e planeje seus próximos passos."}</p></header> : <>
      <header className="dashboard-greeting"><h2>{english ? "Hello" : "Olá"}, {demo ? (english ? "Guest" : "Convidado") : name} <span aria-hidden="true">👋</span></h2><p>{demo ? (english ? "Fictional data. Changes last for this session only." : "Dados fictícios. Alterações duram só nesta sessão.") : (english ? "Let's build a better future today?" : "Vamos construir um futuro melhor hoje?")}</p></header>
      <section className="balance-card" aria-label={english ? "Account balance" : "Saldo em contas"}>
        <div><span>{english ? "Total balance" : "Saldo total em contas"}</span><strong>{hidden ? "••••••" : money(balance, currency)}</strong><small>{english ? "Bank accounts" : "Contas bancárias"} · {currency}</small></div>
        <button type="button" className="button icon-only ghost" aria-label={hidden ? "Mostrar saldo total" : "Ocultar saldo total"} aria-pressed={hidden} onClick={() => setHidden(!hidden)}>{hidden ? <EyeSlash size={22} /> : <Eye size={22} />}</button>
      </section>
      <nav className="quick-actions" aria-label="Ações rápidas">
        <button type="button" onClick={() => setView("expenses")}><span><ArrowDown size={24} /></span>{english ? "Transactions" : "Lançamentos"}</button>
        <button type="button" onClick={() => setView("plan")}><span><Target size={24} /></span>{english ? "Goals" : "Metas"}</button>
        <button type="button" onClick={() => setInsights(true)}><span><ChartBar size={24} /></span>Insights</button>
        <button type="button" onClick={onConnectBank} aria-disabled={demo}><span>{demo ? <LockKey size={24} /> : <Bank size={24} />}</span>{english ? "Banks" : "Bancos"}</button>
      </nav>
      </>}
      <section>
        <div className="section-heading-row month-heading"><h3>{english ? "Monthly overview" : "Resumo do mês"}</h3><input className="input month-picker" type="month" value={month} aria-label={english ? "Month of overview" : "Mês do resumo"} onChange={(event) => setMonth(event.target.value)} /></div>
        <div className="month-metrics">
          <article><ArrowUp className="positive" size={21} /><strong>{money(selectedTotals.incomeCents, currency)}</strong><small>{english ? "Income" : "Receitas"}</small></article>
          <article><ArrowDown className="negative" size={21} /><strong>{money(selectedTotals.expenseCents, currency)}</strong><small>{english ? "Expenses" : "Despesas"}</small></article>
          <article><ChartBar size={21} /><strong>{money(selectedTotals.incomeCents - selectedTotals.expenseCents, currency)}</strong><small>{english ? "Net income" : "Resultado"}</small></article>
        </div>
      </section>
      {!insights && <>
      {goal && <button className="goal-highlight" type="button" onClick={() => setView("plan")}><span className="row-icon"><Target size={26} /></span><div><small>{english ? "Your goal" : "Sua meta"}</small><h3>{goal.name}</h3><div className="progress-line"><span style={{ width: `${goalProgress}%` }} /></div><p>{money(goal.savedCents, goal.currency)} / {money(goal.priceCents, goal.currency)} <b>{goalProgress}%</b></p></div></button>}
      <section className="recent-transactions"><div className="section-heading-row"><h3>{english ? "Recent transactions" : "Transações recentes"}</h3><button type="button" onClick={() => setView("expenses")}>{t("dashboard.viewAll")}</button></div><div className="compact-list">{recent.map((item) => <div key={item.id}><span className={`row-icon ${item.flow === "INCOME" ? "positive" : "negative"}`}>{item.flow === "INCOME" ? <ArrowUp size={22} /> : <ArrowDown size={22} />}</span><p><strong>{item.description}</strong><small>{shortDate(item.date)}</small></p><b className={item.flow === "INCOME" ? "positive" : "negative"}>{item.flow === "INCOME" ? "+" : "−"} {money(item.amountCents, item.currency)}</b></div>)}{!recent.length && <p className="mini-empty">{english ? "No transactions this month." : "Nenhum lançamento neste mês."}</p>}</div></section>

      <section>
        <div className="section-heading-row"><h3 className="section-title">{t("dashboard.accounts")}</h3><button type="button" onClick={() => setView("more")}>{t("dashboard.manage")} <ArrowRight size={16} /></button></div>
        <div className="account-scroll">
          {data.accounts.map((account) => (
            <article className="account-card" key={account.id} style={{ "--account-accent": account.color } as React.CSSProperties}>
              <div><span className="account-icon">{account.type === "CREDIT" ? <CreditCard size={22} /> : <Bank size={22} />}</span><small>{account.institution}</small></div>
              <strong>{money(account.balanceCents, account.currency)}</strong>
              <p>{account.name}</p>
            </article>
          ))}
          {data.accounts.length === 0 && <article className="account-card empty-account"><Bank size={28} /><strong>{english ? "No account" : "Nenhuma conta"}</strong><p>{english ? "Connect an institution to get started." : "Conecte uma instituição para começar."}</p><button className="button primary small" type="button" onClick={onConnectBank}>{demo ? <LockKey size={16} /> : <Bank size={16} />} {english ? "Connect bank" : "Conectar banco"}</button></article>}
        </div>
      </section>
      </>}
      {insights && <section className="grid-two">
        <article className="panel chart-panel">
          <div className="panel-header"><div><h3>{t("dashboard.monthlyTrend")}</h3><p>{t("dashboard.monthlyTotal")} {currency}</p></div></div>
          <div className="chart-area" aria-label="Gráfico de gastos mensais">
            {trend.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                  <defs><linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7CCCF4" stopOpacity={0.34} /><stop offset="100%" stopColor="#7CCCF4" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#24465C" strokeDasharray="3 5" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#A8C0CF", fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#A8C0CF", fontSize: 11 }} tickFormatter={(value) => `${Math.round(value / 1000)}k`} />
                  <Tooltip contentStyle={{ background: "#0D2538", border: "1px solid #24465C", borderRadius: 12 }} formatter={(value) => money(Number(value) * 100, currency)} />
                  <Area type="monotone" dataKey="value" stroke="#7CCCF4" strokeWidth={2.5} fill="url(#expenseFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <ChartEmpty />}
          </div>
        </article>

        <article className="panel chart-panel">
          <div className="panel-header"><div><h3>{t("dashboard.byCategory")}</h3><p>{t("dashboard.whereSpent")}</p></div></div>
          <div className="donut-layout">
            <div className="donut-chart">
              {categories.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories} dataKey="value" nameKey="name" innerRadius="63%" outerRadius="88%" paddingAngle={3} stroke="none">{categories.map((_item, index) => <Cell key={index} fill={palette[index % palette.length]} />)}</Pie><Tooltip contentStyle={{ background: "#0D2538", border: "1px solid #24465C", borderRadius: 12 }} formatter={(value) => money(Number(value) * 100, currency)} /></PieChart></ResponsiveContainer> : <ChartEmpty />}
            </div>
            <div className="chart-legend">{categories.map((item, index) => <div key={item.name}><span style={{ background: palette[index % palette.length] }} /><p><strong>{item.name}</strong><small>{money(item.value * 100, currency)}</small></p></div>)}</div>
          </div>
        </article>
      </section>}

      <section className="grid-two lower-grid">
        <article className="panel upcoming-panel">
          <div className="panel-header"><div><h3>{t("dashboard.upcoming")}</h3><p>{t("dashboard.billsAndRecurring")}</p></div><button className="inline-action" type="button" onClick={() => setView("more")}>{t("dashboard.viewAll")}</button></div>
          <div className="compact-list">
            {upcoming.map((item) => <div key={item.id}><span className="row-icon"><item.icon size={20} /></span><p><strong>{item.name}</strong><small>Vence em {shortDate(item.date)}</small></p><b>{money(item.amount, item.currency)}</b></div>)}
            {!upcoming.length && <div className="mini-empty">Nenhum compromisso próximo.</div>}
          </div>
        </article>

        <article className="assistant-card">
          <span className="assistant-symbol"><HandCoins size={28} /></span>
          <div><h3>{t("dashboard.plan")}</h3><p>{languageLabel(currency, "planCopy")}</p></div>
          <button className="button primary" type="button" onClick={() => setView("plan")}>{t("dashboard.createPlan")} <ArrowRight size={18} /></button>
        </article>
      </section>
    </div>
  );
}

function languageLabel(currency: "BRL" | "USD", key: "entries" | "expenses" | "planCopy") {
  const english = currency === "USD";
  if (key === "entries") return english ? "entries" : "lançamentos";
  if (key === "expenses") return english ? "Expenses" : "Gastos";
  return english ? "Simulate how much to save and see when your next purchase fits your budget." : "Simule quanto guardar e descubra quando sua próxima compra cabe no bolso.";
}

function ChartEmpty() {
  return <div className="chart-empty"><Wallet size={28} /><span>Dados aparecem após a primeira sincronização.</span></div>;
}
