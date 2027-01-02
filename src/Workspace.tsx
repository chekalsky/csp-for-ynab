import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { Token, Tool } from "./oauth";
import type { BrowserCache } from "./session-cache";
import { lastTool, Session, requiredMonths, type Selection } from "./session";
import { ApiError } from "./requests";
import { PlanNamesProvider } from "./PlanNames";
import { getDateRange, getPlanOverrides, setDateRange, setPlanOverrides, emptyOverrides, preferences } from "./storage";
import type { AppConfig, DateRange } from "./types";
import { ToolNav } from "./ToolNav";
import { ClearData, PublicPage } from "./pages";
import { Loader, type MonthProgress } from "./SpendingProgress";
import { savedDisplay } from "./sankey/view";
import { privateLabel } from "./sankey/privacy";
import { restoreIncomeView, type View } from "./income/model";
const Income = lazy(() => import("./income/Income"));
const Sankey = lazy(() => import("./sankey/Sankey"));
const Dashboard = lazy(() => import("./Dashboard").then(m => ({ default: m.Dashboard })));

type Report = {
  source: Selection;
  tool: Tool;
  range: DateRange;
  plan: Awaited<ReturnType<Session["load"]>>;
};

export default function Workspace({ fromOAuth, resume, onResume, config, cache, limited, token, tool, change, onExpire, disconnect }: {
  fromOAuth: boolean; resume: boolean; onResume: (tool: Tool) => void;
  config: AppConfig; cache: BrowserCache; limited: boolean; token: Token; tool: Tool; change: (tool: Tool) => void;
  onExpire: () => void; disconnect: () => void;
}) {
  const [session, setSession] = useState<Session>();
  const [selection, setSelection] = useState<Selection>();
  const [requested, request] = useState<{ id?: string; refresh?: boolean | "retry"; recheck?: boolean; keepOwner?: string }>({});
  const [report, setReport] = useState<Report>();
  const [incomeView, setIncomeView] = useState<View>();
  const [cspRange, setRange] = useState<DateRange>({ id: "last_12" });
  const [overrides, setOverrides] = useState(emptyOverrides);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<MonthProgress | null>({ ids: [], ready: new Set() });
  const [hideCsp, setHideCsp] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const force = useRef<boolean | "retry">(false);
  const resumeOnce = useRef(resume);

  function failed(e: unknown) {
    if (e instanceof ApiError && e.status === 401) return onExpire();
    // A previous result is safe to keep only for a temporary transport failure.
    if (!(e instanceof TypeError || (e instanceof ApiError && (e.status === 429 || e.status >= 500)))) {
      setReport(undefined);
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) setSelection(undefined);
    }
    setError(e instanceof TypeError ? "Couldn’t reach YNAB. Check your connection and retry."
      : e instanceof Error ? e.message : "Could not load your plan.");
    setProgress(null);
  }

  useEffect(() => {
    const current = new Session(token.accessToken, cache, config.markers, fromOAuth);
    setSession(current);
    return () => current.close();
  }, [token, config, cache, fromOAuth]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setError("");
    setProgress({ ids: [], ready: new Set() });
    setSelection(undefined);
    if (!requested.refresh) setReport(undefined);
    session.select(requested.id, !!requested.refresh, requested.recheck).then(next => {
      if (!active) return;
      setIncomeView(restoreIncomeView(next.plan.monthIds, next.settings.read("income-breakdown")));
      setHideCsp(preferences(next.account).read("hideAmounts"));
      setHidden(savedDisplay(next.settings, next.accountSettings) === "percent");
      if (resumeOnce.current) {
        resumeOnce.current = false;
        onResume(lastTool(next.accountSettings));
      }
      setSelection(next);
      if (!requested.refresh && requested.keepOwner !== next.owner) {
        setOverrides(getPlanOverrides(next.owner));
        setRange(getDateRange(next.owner));
      }
      force.current = requested.refresh ?? false;
    }).catch(e => { if (active) failed(e); });
    return () => { active = false; };
  }, [session, requested, onResume]);

  const income = tool === "income-breakdown";
  const incomeMode = income ? (incomeView?.showPayees === false ? "total" : "payees") : undefined;
  const year = incomeView?.year;
  const range = useMemo<DateRange>(() => income ? { id: "year", year } : cspRange, [income, year, cspRange]);
  useEffect(() => {
    if (!session || !selection) return;
    const ids = requiredMonths(selection.plan, tool, range);
    if (!force.current && session.needsValidation(selection, ids)) {
      request({ id: selection.plan.planId, recheck: true, keepOwner: selection.owner });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const refresh = force.current;
    force.current = false;
    setError("");
    setReport(previous => refresh && previous?.source.owner === selection.owner ? previous : undefined);
    const ready = new Set<string>();
    setProgress({ ids, ready: new Set() });
    if (!ids.length && tool !== "csp") {
      setReport(undefined);
      setError(income ? "This plan has no months to report yet." :
        "Sankey Year over Year needs a complete calendar year. You can still use Income Breakdown Sankey.");
      setProgress(null);
      return;
    }
    session.load(selection, ids, refresh, signal, month => {
      ready.add(month);
      setProgress({ ids, ready: new Set(ready) });
    }, incomeMode)
      .then(result => {
        if (signal.aborted) return;
        setReport({ source: selection, tool, range, plan: result });
        setProgress(null);
      }).catch(e => { if (!signal.aborted) failed(e); });
    return () => controller.abort();
  }, [session, selection, tool, range, income, incomeMode]);

  const current = report?.tool === tool && report.range === range &&
    (!selection || selection.owner === report.source.owner) ? report : undefined;
  // If checking metadata failed, the user can still switch tools or change the range.
  useEffect(() => {
    if (!selection && report && !current && error) request({ id: report.source.plan.planId, recheck: true });
  }, [selection, report, current, error]);

  const source = selection ?? current?.source;
  useEffect(() => {
    if (!resumeOnce.current) source?.accountSettings.write("last", tool);
  }, [source, tool]);
  const owner = source?.owner;
  const plan = current?.plan;
  const csp = tool === "csp" && (plan ?? selection?.plan);
  const plans = source?.catalog.plans ?? [];
  const maskPlan = tool === "csp" ? hideCsp : income ? !!incomeView?.hidden : hidden;
  const saveError = () => setUnsaved(true);
  const waitingForIncome = income && progress && progress.ids.length > 0 && progress.ready.size === progress.ids.length;
  const loading = progress && (waitingForIncome
    ? <Loader label={incomeMode === "payees" ? "Loading income sources" : "Loading income"} refreshing={!!plan} />
    : <Loader progress={progress} refreshing={!!plan} />);
  return <PublicPage workspaceHeader={<>
      <ToolNav tool={tool} change={change} />
      <div className="workspace-actions">
        <label className="plan-chooser">
          <span>Plan</span>
          <select disabled={!source} value={source?.plan.planId ?? ""}
            onChange={event => {
              setReport(undefined);
              setSelection(undefined);
              request({ id: event.target.value });
            }}>
            {!source && <option value="">{error ? "No plan selected" : "Loading plans…"}</option>}
            {plans.map(p => <option value={p.id} key={p.id}>{privateLabel(p.name, maskPlan) || "Plan"}</option>)}
          </select>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" /></svg>
        </label>
        <button className="refresh-plan" disabled={!!progress || (!plan && !error)} onClick={() => {
          if (!error && plan && plan.months.length > 36 &&
            !confirm("Refresh all " + plan.months.length + " months? Each month uses one YNAB request.")) return;
          request({ id: source?.plan.planId, refresh: plan ? (error ? "retry" : true) : false, recheck: !source || !!error });
        }}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M17 3v5h-5M3 17v-5h5M3.3 7A7.2 7.2 0 0 1 17 8M3 12a7.2 7.2 0 0 0 13.7 1" />
          </svg>
          {error ? "Retry" : "Refresh"}
        </button>
        <ClearData onClear={disconnect} />
      </div>
    </>}>
    <div id="content">
      {(unsaved || limited || (session && !session.persistent)) && <p role="status">Browser storage is limited. Some changes may only last for this visit.</p>}
      {error && (plan || !csp) && <p className="banner err" role="alert">
        {plan && <strong>Refresh failed. Showing the previous report. </strong>}{error}
      </p>}
      {(!csp || plan) && loading}
      <PlanNamesProvider key={owner} owner={owner}>
        <Suspense fallback={loading ?? <Loader label="Opening dashboard…" />}>
          {income && current && plan && incomeView &&
            <Income key={current.source.owner + year} plan={plan} settings={current.source.settings}
              view={incomeView} onView={next => {
                current.source.settings.write("income-breakdown", next);
                setIncomeView(next);
              }} />}
          {current && plan && tool === "sankey-yoy" &&
            <Sankey plan={plan} settings={current.source.settings} account={current.source.accountSettings} onPrivate={setHidden} />}
          {csp && source && owner &&
            <main className="demo"><Dashboard key={owner} plan={csp} owner={owner} markers={config.markers}
              hideAmounts={hideCsp} onHideAmounts={value => {
                if (!preferences(source.account).write("hideAmounts", value)) saveError();
                setHideCsp(value);
              }}
              months={csp.months} monthIds={csp.monthIds} range={range} onRange={r => {
                if (!setDateRange(owner, r)) saveError();
                setRange(r);
              }} overrides={overrides} onOverrides={o => {
                if (!setPlanOverrides(owner, o)) saveError();
                setOverrides(o);
              }} onStorageError={saveError} loading={plan ? null : loading} rateLimited={false} rangeReady={!!plan}
              rangeMessage={null} error={plan ? null : error || null} /></main>}
        </Suspense>
      </PlanNamesProvider>
    </div>
  </PublicPage>;
}
