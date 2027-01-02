import { isTool } from "./tools";
import { fetchIncome, fetchIncomePayees, fetchMonth, listPlans, loadPlan, pickInitialPlanId, selectIncome } from "./api";
import { ACCESS_KEY, ACCOUNT_KEY, notifyTabs } from "./browser-storage";
import { MAX_CACHE_AGE, MonthCache } from "./month-cache";
import { ApiError, get } from "./requests";
import { fingerprint, BrowserCache, type Settings } from "./session-cache";
import { monthIdsInRange, utcMonthStart } from "./range";
import { eligibleYears } from "./sankey/data";
import type { CachedMonth, CachedPlan, DateRange, Marker, PlanSummary } from "./types";
import type { Tool } from "./oauth";

export type Catalog = Awaited<ReturnType<typeof listPlans>>;
export type Selection = {
  catalog: Catalog;
  checkedAt: number;
  accessVersion: number;
  plan: CachedPlan;
  owner: string;
  revision: string;
  account: string;
  accountSettings: Settings;
  settings: Settings;
};
const freshMetadata = (at: number, lifetime = 900000) =>
  at <= Date.now() && Date.now() - at < lifetime && utcMonthStart(new Date(at)) === utcMonthStart();
const revisionOf = (p: PlanSummary) =>
  p.last_modified_on && Number.isFinite(Date.parse(p.last_modified_on)) ? p.last_modified_on : "";

export function requiredMonths(plan: CachedPlan, tool: Tool, range: DateRange, now = new Date()) {
  if (tool === "csp") return monthIdsInRange(plan.monthIds, range, now);
  const available = plan.monthIds.filter(id => id <= utcMonthStart(now));
  if (tool === "income-breakdown") return available.filter(id => id.startsWith(range.year + "-"));
  const years = eligibleYears(available, now);
  return available.filter(id => years.includes(Number(id.slice(0, 4))));
}

export function lastTool(account: Settings): Tool {
  const last = account.read("last");
  return isTool(last) ? last : "csp";
}

type MonthlyIncome = { revision: string; monthly: Map<string, number> };
type PayeeTotals = {
  revision: string;
  amounts: number[];
  breakdown: NonNullable<Awaited<ReturnType<typeof fetchIncomePayees>>>;
};

export class Session {
  private controller = new AbortController();
  private history = new MonthCache();
  private pending = new Map<string, Promise<CachedMonth>>();
  private queue: (() => void)[] = [];
  private running = 0;
  private accessVersion = 0;
  private verified?: Selection;
  private retryBatch?: { owner: string; revision: string; completed: Set<string> };
  private get signal() { return this.controller.signal; }

  constructor(private token: string, private cache: BrowserCache, private markers: Marker[], private preferDefault = false) {}

  close() {
    this.controller.abort();
  }
  get persistent() { return this.history.persistent && this.cache.available; }

  private check() {
    this.signal.throwIfAborted();
    if (this.cache.expired) throw new ApiError(401);
  }

  // Check again when extending an existing snapshot with new downloads.
  needsValidation(target: Selection, ids: string[]) {
    if (!freshMetadata(target.checkedAt) || !freshMetadata(target.plan.fetchedAt, MAX_CACHE_AGE)) return true;
    if (this.verified === target) return false;
    return ids.some(id => !this.history.read(target.owner, target.revision, id));
  }

  private async invalidate(error: unknown) {
    if (this.signal.aborted || !(error instanceof ApiError) || ![403, 404].includes(error.status)) return;
    this.accessVersion++;
    this.verified = undefined;
    this.retryBatch = undefined;
    // Access errors can apply to the entire authorization. Only discard
    // downloaded data. The next selection must verify identity and plans.
    await Promise.all([this.cache.prune(new Map(), true), this.history.verify(new Map(), this.signal)]);
    notifyTabs(ACCESS_KEY, "1");
  }

  private request = async (path: string, signal = this.signal) => {
    this.check();
    const retry = this.cache.authorization.read<number>("retry");
    if (retry && retry > Date.now()) throw new ApiError(429, retry);
    try {
      const result = await get<unknown>(path, this.token, signal);
      this.check();
      return result;
    } catch (e) {
      if (!this.signal.aborted && e instanceof ApiError && e.status === 429) this.cache.authorization.write("retry", e.retryAt);
      throw e;
    }
  };

  async select(id?: string, refresh = false, recheck = false): Promise<Selection> {
    try {
      return await this.selectPlan(id, refresh, recheck);
    } catch (error) {
      await this.invalidate(error);
      throw error;
    }
  }

  private async selectPlan(id?: string, refresh = false, recheck = false): Promise<Selection> {
    this.check();
    const accessVersion = this.accessVersion;
    const saved = this.cache.authorization.read<{ catalog: Catalog; at: number; account: string }>("catalog");
    let catalog: Catalog;
    let account: string;
    // Older catalogs could point at a retired endpoint. Verify those again.
    const reuse = saved?.catalog && !("kind" in saved.catalog) && !this.preferDefault &&
      !refresh && !recheck && freshMetadata(saved.at);
    let checkedAt: number;
    if (reuse) {
      checkedAt = saved.at;
      ({ catalog, account } = saved);
    } else {
      const [plans, identity] = await Promise.all([listPlans(this.request), this.request("/user")]);
      const user = (identity as { user?: { id?: string } })?.user?.id;
      if (!user || typeof user !== "string") throw new Error("Unable to verify your YNAB account.");
      catalog = plans;
      account = await fingerprint(user);
      this.check();
      if (saved && saved.account !== account) throw new ApiError(401);
      if (!saved) notifyTabs(ACCOUNT_KEY, account);
      checkedAt = Date.now();
      this.cache.authorization.write("catalog", { catalog, account, at: checkedAt });
    }
    const owners = await Promise.all(catalog.plans.map(async p => ({
      id: p.id, owner: await fingerprint(JSON.stringify([account, p.id])), revision: revisionOf(p),
    })));
    const revisions = new Map(owners.filter(p => p.revision).map(p => [p.owner, p.revision]));
    if (!reuse) await this.cache.prune(revisions);
    await this.history.verify(revisions, this.signal);
    this.check();
    if (id && !catalog.plans.some(p => p.id === id)) {
      throw new Error("Access to the selected plan changed. Retry to open an available plan.");
    }
    const accountSettings = this.cache.scope("account." + account);
    const selected = pickInitialPlanId(catalog.plans, catalog.defaultPlan, id ?? accountSettings.read("selected"), !id && this.preferDefault);
    const summary = catalog.plans.find(p => p.id === selected);
    const source = owners.find(p => p.id === selected);
    if (!summary || !source) throw new Error("No accessible YNAB plans. Reconnect to choose another plan.");
    const { owner, revision } = source;
    const settings = this.cache.scope("plan." + owner);
    const meta = settings.read<{ plan: CachedPlan; revision: string }>("meta");
    let plan: CachedPlan;
    if (!refresh && revision && meta?.revision === revision && meta.plan?.planId === selected
      && freshMetadata(meta.plan.fetchedAt, MAX_CACHE_AGE)) {
      plan = meta.plan;
    } else {
      const loaded = await loadPlan(this.request, summary, this.markers);
      this.check();
      if (accessVersion !== this.accessVersion) throw new ApiError(403);
      plan = loaded.plan;
      settings.write("income.monthly", { revision, monthly: loaded.income }, !!revision);
      settings.write("meta", { plan, revision });
    }
    this.preferDefault = false;
    accountSettings.write("selected", summary.id);
    const selection = { plan, owner, revision, catalog, account, accountSettings, settings, checkedAt, accessVersion };
    if (!reuse) this.verified = selection;
    return selection;
  }

  // A tool switch can join either of the two active downloads.
  private month(target: Selection, id: string, force: boolean, view: AbortSignal, onHit: () => void) {
    const { owner, revision, plan } = target;
    const key = JSON.stringify([target.accessVersion, owner, revision, id, force]);
    const pending = this.pending.get(key);
    if (pending) return pending;
    const hit = !force && this.history.read(owner, revision, id);
    if (hit) {
      onHit();
      return Promise.resolve(hit);
    }
    view.throwIfAborted();
    const work = async () => {
      if (this.running >= 2) await new Promise<void>(resolve => this.queue.push(resolve));
      this.running++;
      try {
        this.check();
        const value = await fetchMonth(this.request, plan, id, this.markers);
        this.check();
        if (target.accessVersion !== this.accessVersion) throw new ApiError(403);
        await this.history.write(owner, revision, value, this.signal);
        return value;
      } finally {
        this.running--;
        this.queue.shift()?.();
      }
    };
    const job = work().finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  private async loadIncome(target: Selection, ids: string[], mode: "total" | "payees", signal: AbortSignal,
    refresh: false | "payees" | "all") {
    const { plan, revision, settings } = target;
    const view = AbortSignal.any([this.signal, signal]);
    const check = () => {
      view.throwIfAborted();
      this.check();
      if (target.accessVersion !== this.accessVersion) throw new ApiError(403);
    };
    const request = async (path: string) => {
      check();
      const data = await this.request(path, view);
      check();
      return data;
    };
    const saved = settings.read<MonthlyIncome>("income.monthly");
    let monthly: Map<string, number>;
    if (refresh !== "all" && saved?.revision === revision && saved.monthly instanceof Map &&
        ids.every(id => Number.isSafeInteger(saved.monthly.get(id)))) {
      monthly = saved.monthly;
    } else {
      monthly = await fetchIncome(request, plan.planId);
      check();
      settings.write("income.monthly", { revision, monthly }, !!revision);
    }
    const income = selectIncome(monthly, ids);
    if (mode === "total") return { income };

    // The exact period matters for partial years. Each breakdown expires
    // independently, even if another year is opened or refreshed.
    const key = "income.payees." + ids.join(",");
    const totals = settings.read<PayeeTotals>(key);
    const amounts = [...income.values()];
    if (!refresh && revision && totals?.revision === revision &&
        amounts.every((value, i) => totals.amounts[i] === value)) {
      return { income, breakdown: totals.breakdown };
    }
    const breakdown = await fetchIncomePayees(request, plan, income);
    check();
    if (revision && breakdown) settings.write(key, { revision, amounts, breakdown });
    return { income, breakdown };
  }

  async load(target: Selection, ids: string[], force: boolean | "retry", signal: AbortSignal, progress: (month: string) => void, incomeMode?: "total" | "payees") {
    this.check();
    signal.throwIfAborted();
    if (target.accessVersion !== this.accessVersion) throw new ApiError(403);
    // Refresh normally comes with a newly selected plan and fresh summaries.
    const refreshIncome = !force ? false : this.verified === target ? "payees" : "all";
    this.verified = undefined;
    const { owner, revision } = target;
    const previous = this.retryBatch;
    const batch = !force ? undefined :
      force === "retry" && revision && previous?.owner === owner && previous.revision === revision
        ? previous : { owner, revision, completed: new Set<string>() };
    this.retryBatch = batch;
    const rows: CachedMonth[] = [];
    let next = 0, cachedMonths = 0;
    // Count every hit before waiting on any missing month, even when the
    // earliest months in a multi-year report still need to download.
    for (const [i, id] of ids.entries()) {
      if (batch && !batch.completed.has(id)) continue;
      const hit = this.history.read(owner, revision, id);
      if (hit) {
        rows[i] = hit;
        cachedMonths++;
        progress(id);
      }
    }
    let failure: unknown;
    const worker = async () => {
      while (!failure && next < ids.length) {
        this.check();
        signal.throwIfAborted();
        const i = next++;
        if (rows[i]) continue;
        try {
          const download = !!batch && !batch.completed.has(ids[i]);
          rows[i] = await this.month(target, ids[i], download, signal, () => cachedMonths++);
          batch?.completed.add(ids[i]);
          if (!signal.aborted) progress(ids[i]);
        } catch (e) {
          if (!failure || (e instanceof ApiError && [401, 403, 404].includes(e.status))) failure = e;
          if (target.accessVersion === this.accessVersion) await this.invalidate(e);
        }
      }
    };
    await Promise.all([worker(), worker()]);
    if (failure) throw failure;
    this.check();
    signal.throwIfAborted();
    if (target.accessVersion !== this.accessVersion) throw new ApiError(403);
    let report;
    if (incomeMode) {
      try {
        report = await this.loadIncome(target, ids, incomeMode, signal, refreshIncome);
      } catch (error) {
        if (target.accessVersion === this.accessVersion) await this.invalidate(error);
        throw error;
      }
    }
    if (this.retryBatch === batch) this.retryBatch = undefined;
    const months = report ? rows.map(row => ({ ...row, income: report.income.get(row.month) })) : rows;
    return { ...target.plan, months, cachedMonths, ...report?.breakdown };
  }
}
