"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type { Session } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarBlank,
  ChartLineUp,
  CheckCircle,
  House,
  Info,
  ListBullets,
  LockKey,
  PiggyBank,
  Receipt,
  SignOut,
  WarningCircle,
} from "@phosphor-icons/react";
import { Modal } from "@/components/ui/modal";
import { AssistantFab } from "@/components/assistant-fab";
import { useLocale } from "@/components/locale-provider";
import { ProfileSettings, UserAvatar } from "@/components/profile-settings";
import { DashboardView } from "@/components/views/dashboard-view";
import { ExpensesView } from "@/components/views/expenses-view";
import { InvestmentsView } from "@/components/views/investments-view";
import { MoreView } from "@/components/views/more-view";
import { PlanningView } from "@/components/views/planning-view";
import { demoData } from "@/lib/demo-data";
import { emptyFinanceData } from "@/lib/empty-data";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { money, shortDate } from "@/lib/finance";
import type { FinanceData, NoticeTone } from "@/lib/types";

export type AppView = "home" | "expenses" | "plan" | "investments" | "more";

const navigation = [
  { id: "home" as const, labelKey: "nav.home" as const, icon: House },
  { id: "expenses" as const, labelKey: "nav.expenses" as const, icon: Receipt },
  { id: "plan" as const, labelKey: "nav.plan" as const, icon: PiggyBank },
  { id: "investments" as const, labelKey: "nav.investments" as const, icon: ChartLineUp },
  { id: "more" as const, labelKey: "nav.more" as const, icon: ListBullets },
];

function getInitialView(): AppView {
  if (typeof window === "undefined") return "home";
  const view = new URLSearchParams(window.location.search).get("view");
  return navigation.some((item) => item.id === view) ? (view as AppView) : "home";
}

export function FinanceApp({
  session,
  demo,
  onExitDemo,
}: {
  session: Session | null;
  demo: boolean;
  onExitDemo: () => void;
}) {
  const { language, flag, selectLanguage, t } = useLocale();
  const router = useRouter();
  const [view, setViewState] = useState<AppView>(getInitialView);
  const [moreInitialTab, setMoreInitialTab] = useState<"connections" | undefined>(undefined);
  const [data, setData] = useState<FinanceData>(() => structuredClone(demo ? demoData : emptyFinanceData));
  const latest = useRef(data);
  const revision = useRef<string | null>(null);
  const writes = useRef(Promise.resolve());
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    // Remove legacy guest data left on shared devices; demo changes now live only in memory.
    try { window.localStorage.removeItem("stable-ia-demo"); } catch { /* Storage may be unavailable. */ }
  }, []);
  const [loading, setLoading] = useState(Boolean(session));
  const [notice, setNotice] = useState<{ message: string; tone: NoticeTone } | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const accessToken = demo ? undefined : session?.access_token;
  const showNotice = useCallback((message: string, tone: NoticeTone = "info") => {
    setNotice({ message, tone });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 5200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const name = useMemo(() => {
    if (demo) return "Convidado";
    return session?.user.user_metadata?.full_name || session?.user.user_metadata?.name || session?.user.email?.split("@")[0] || "Olá";
  }, [demo, session]);
  const avatarUrl = demo ? undefined : (session?.user.user_metadata?.avatar_url || session?.user.user_metadata?.picture) as string | undefined;
  const alerts = useMemo(() => {
    const limit = new Date();
    limit.setHours(23, 59, 59, 999);
    limit.setDate(limit.getDate() + data.notifications.daysBefore);
    const isSoon = (value: string) => {
      const date = new Date(`${value.slice(0, 10)}T12:00:00`);
      return !Number.isNaN(date.getTime()) && date <= limit;
    };
    return [
      ...data.boletos.filter((item) => item.status !== "PAID" && isSoon(item.dueDate)).map((item) => ({ id: `bill-${item.id}`, title: item.description, detail: `Boleto vence ${shortDate(item.dueDate)}`, amount: money(item.amountCents, item.currency) })),
      ...data.recurring.filter((item) => item.confirmed && isSoon(item.nextDate)).map((item) => ({ id: `rec-${item.id}`, title: item.description, detail: `Cobrança prevista ${shortDate(item.nextDate)}`, amount: money(item.averageAmountCents, item.currency) })),
      ...data.sharedExpenses.filter((item) => item.status !== "PAID" && isSoon(item.dueDate)).map((item) => ({ id: `share-${item.id}`, title: `Cobrar ${item.person}`, detail: `Lembrete para ${shortDate(item.dueDate)}`, amount: money(item.amountCents, item.currency) })),
    ];
  }, [data]);

  const setView = useCallback((next: AppView) => {
    if (next !== "more") setMoreInitialTab(undefined);
    setViewState(next);
    const url = new URL(window.location.href);
    if (next === "home") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    window.history.replaceState({}, "", url);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openBankConnections = useCallback(() => {
    if (demo) {
      showNotice("Conectar bancos está disponível apenas para contas reais.", "info");
      return;
    }
    setMoreInitialTab("connections");
    setView("more");
  }, [demo, setView, showNotice]);

  useEffect(() => {
    if (demo || !session || !accessToken) return;
    const controller = new AbortController();
    writes.current.then(() => fetch("/api/finance", { cache: "no-store", signal: controller.signal, headers: { Authorization: `Bearer ${accessToken}` } }))
      .then(async (response) => {
        if (!response.ok) throw new Error(((await response.json()) as { error?: string }).error || "Não foi possível carregar os dados.");
        const next = await response.json() as FinanceData;
        const version = response.headers.get("X-Finance-Revision");
        if (!version) throw new Error("Versão ausente");
        if (controller.signal.aborted) return;
        revision.current = version;
        latest.current = next;
        setData(next);
      })
      .catch(() => { if (!controller.signal.aborted) setUnavailable(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [demo, session, accessToken]);

  const updateData = useCallback((updater: (current: FinanceData) => FinanceData) => {
    const next = updater(latest.current);
    latest.current = next;
    setData(next);
    if (demo || !accessToken) return;
    writes.current = writes.current.then(async () => {
      if (!revision.current) throw new Error("Versão ausente");
      const response = await fetch("/api/finance", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}`, "X-Finance-Revision": revision.current },
        body: JSON.stringify(next),
      });
      if (response.status === 401) setUnavailable(true);
      const version = response.headers.get("X-Finance-Revision");
      if (!response.ok || !version) throw new Error("Falha ao salvar");
      revision.current = version;
    }).catch(() => {
      revision.current = null;
      showNotice("Alteração não confirmada. Copie suas edições e recarregue o aplicativo antes de tentar novamente.", "error");
    });
  }, [accessToken, demo, showNotice]);

  async function signOut() {
    const confirmed = window.confirm(demo ? "Sair da demonstração?" : "Sair desta conta? Você poderá entrar com outra conta em seguida.");
    if (!confirmed) return;
    if (demo) return onExitDemo();
    const { error } = await getSupabaseBrowser()?.auth.signOut() ?? {};
    if (error) showNotice("Não foi possível sair agora. Tente novamente.", "error");
  }

  function openProfile() {
    if (demo) return showNotice("Entre em uma conta para editar nome, foto e senha.", "info");
    setProfileOpen(true);
  }

  async function finishAccountDeletion() {
    await getSupabaseBrowser()?.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  const activeLabel = t(navigation.find((item) => item.id === view)?.labelKey ?? "nav.home");

  if (unavailable) return <main className="auth-panel">
    <p role="alert">Não foi possível validar a sessão ou carregar seus dados com segurança.</p>
    <button className="button primary" onClick={() => window.location.reload()}>Tentar novamente</button>
    <button className="button ghost" onClick={signOut}>Sair</button>
  </main>;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><span className="brand-mark brand-mark-logo"><Image className="brand-logo" src="/stableai-logo-board.png" alt="" width={46} height={46} priority unoptimized /></span><strong>StableAI</strong></div>
        <nav aria-label="Principal">
          {navigation.map((item) => <button key={item.id} type="button" className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><item.icon size={22} weight={view === item.id ? "fill" : "regular"} /><span>{t(item.labelKey)}</span></button>)}
        </nav>
        <button className="sidebar-foot" type="button" onClick={openProfile} aria-label="Abrir configurações do perfil">
          <UserAvatar name={name} url={avatarUrl} />
          <div><strong>{name}</strong><small>{demo ? "Demonstração" : "Conta pessoal"}</small></div>
          {demo && <LockKey className="sidebar-lock" size={16} aria-label="Disponível apenas para contas" />}
        </button>
      </aside>

      <main className="app-main">
        <header className="topbar">
          <div className="topbar-title"><span className="mobile-brand">StableAI</span><h1>{activeLabel}</h1>{demo && <span className="guest-badge"><LockKey size={14} /> Convidado</span>}</div>
          <div className="topbar-actions">
            <button className="locale-toggle" type="button" onClick={() => selectLanguage(language === "pt-BR" ? "en-US" : "pt-BR")} aria-label={t("top.switchTo")} title={t("top.switchTo")}>
              <span aria-hidden="true">{flag}</span><span className="locale-code">{language === "pt-BR" ? "BRL" : "USD"}</span>
            </button>
            <button className={`profile-shortcut${demo ? " guest-locked" : ""}`} type="button" onClick={openProfile} aria-label="Abrir configurações do perfil"><UserAvatar name={name} url={avatarUrl} />{demo && <LockKey className="profile-lock" size={14} />}</button>
            <button className="button icon-only ghost notification-button" type="button" onClick={() => setAlertsOpen(true)} aria-label={`Notificações${alerts.length ? `, ${alerts.length} pendentes` : ""}`}><Bell size={21} />{alerts.length > 0 && <span>{alerts.length}</span>}</button>
            <button className="button small ghost account-action" type="button" onClick={signOut} aria-label={demo ? "Sair da demonstração" : "Sair ou trocar de conta"} title="Encerra a sessão atual e volta para a tela de login"><SignOut size={19} /><span>{demo ? "Sair" : "Sair / trocar conta"}</span></button>
          </div>
        </header>

        {notice && <div className={`notice notice-${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"} aria-live={notice.tone === "error" ? "assertive" : "polite"} aria-atomic="true"><span className="notice-content">{notice.tone === "success" ? <CheckCircle size={20} weight="fill" /> : notice.tone === "error" ? <WarningCircle size={20} weight="fill" /> : <Info size={20} weight="fill" />}<span>{notice.message}</span></span><button onClick={() => setNotice(null)} type="button">Fechar</button></div>}

        {loading ? <LoadingSkeleton /> : (
          <div className="view-content">
            {view === "home" && <DashboardView data={data} setView={setView} demo={demo} name={name} onConnectBank={openBankConnections} />}
            {view === "expenses" && <ExpensesView data={data} updateData={updateData} onNotice={showNotice} />}
            {view === "plan" && <PlanningView data={data} updateData={updateData} accessToken={accessToken} onNotice={showNotice} />}
            {view === "investments" && <InvestmentsView data={data} />}
            {view === "more" && <MoreView data={data} updateData={updateData} accessToken={accessToken} demo={demo} initialTab={moreInitialTab} onSignOut={signOut} onAccountDeleted={finishAccountDeletion} onNotice={showNotice} />}
          </div>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Principal">
        {navigation.map((item) => <button key={item.id} type="button" className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><item.icon size={23} weight={view === item.id ? "fill" : "regular"} /><span>{t(item.labelKey)}</span></button>)}
      </nav>
      <AssistantFab data={data} accessToken={accessToken} />
      <Modal open={alertsOpen} title="Seus lembretes" description={`Avisos para os próximos ${data.notifications.daysBefore} dias.`} onClose={() => setAlertsOpen(false)}>
        <div className="alert-list">
          {alerts.map((item) => <article key={item.id}><span className="row-icon"><CalendarBlank size={20} /></span><p><strong>{item.title}</strong><small>{item.detail}</small></p><b>{item.amount}</b></article>)}
          {!alerts.length && <div className="list-empty"><Bell size={28} /><span>Nenhum compromisso próximo.</span></div>}
        </div>
      </Modal>
      {session && <ProfileSettings session={session} open={profileOpen} onClose={() => setProfileOpen(false)} onNotice={showNotice} />}
    </div>
  );
}

function LoadingSkeleton() {
  return <div className="view-content skeleton-page" aria-label="Carregando dados"><div className="skeleton h-hero" /><div className="skeleton-grid"><div className="skeleton h-card" /><div className="skeleton h-card" /></div><div className="skeleton h-list" /></div>;
}
