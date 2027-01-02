import { afterEach, expect, test, vi } from "vitest";
import { parseConfig } from "./config";
import { usable, type Entry } from "./month-cache";
import * as monthCache from "./month-cache";
import { Session, requiredMonths, lastTool } from "./session";
import { BrowserCache } from "./session-cache";
import { savedDisplay } from "./sankey/view";
import { spending } from "./sankey/plan";
import { shiftMonth } from "./range";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const end = "2026-12-01";
const now = new Date("2026-12-20T12:00Z");
const signal = () => new AbortController().signal;
const range = { id: "last_12" } as const;

function fixture() {
  const calls: string[] = [];
  const requests: string[] = [];
  const months = Array.from({ length: 108 }, (_, i) => ({ month: shiftMonth(end, i - 107), income: 3000 }));
  const state = { defaultId: "", revision: "2026-12-20T11:00Z", budgeted: 2000, rateLimit: false, failMonth: "", failStatus: 503, user: "one" };
  const rent = { id: "rent", name: "Rent", note: "private [CSP-Fixed]", category_group_id: "home" };
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(url);
    const data = (body: object) => Response.json({ data: body });
    if (url.endsWith("/user")) return data({ user: { id: state.user } });
    if (url.endsWith("/plans")) return data({
      default_plan: state.defaultId ? { id: state.defaultId, name: "Test " + state.defaultId } : null,
      plans: ["a", "b"].map(id => ({
        id, name: "Test " + id, currency_format: { iso_code: "EUR", currency_symbol: "€" },
        last_modified_on: state.revision,
      })),
    });
    if (url.endsWith("/categories")) return data({ category_groups: [{ id: "home", name: "Home", categories: [rent] }] });
    if (url.endsWith("/months")) return data({ months });
    const month = url.slice(-10);
    calls.push(month);
    if (month === state.failMonth) return new Response(null, { status: state.failStatus });
    if (state.rateLimit) return new Response(null, { status: 429, headers: { "Retry-After": "90" } });
    return data({ month: { month, categories: [{ ...rent, budgeted: state.budgeted, activity: -1000 }] } });
  });
  const cache = new BrowserCache("test", Date.now() + 7200000);
  const session = new Session("fake", cache, parseConfig(null).markers);
  return { calls, requests, state, session, cache };
}

test("CSP and Sankey Year over Year share all overlapping months and keep historical activity separate from assigned money", async () => {
  const { calls, session } = fixture();
  const target = await session.select();
  expect(target.plan.categories[0].marker).toBe("fixed");
  expect(sessionStorage.length).toBe(0);
  const csp = requiredMonths(target.plan, "csp", range, now);
  const years = requiredMonths(target.plan, "sankey-yoy", range, now);
  const load = (ids: string[]) => session.load(target, ids, false, signal(), () => {});
  expect((await load(csp)).months[0].amounts.rent.budgeted).toBe(2000);
  expect(calls).toHaveLength(12);
  const annual = await load(years);
  expect(annual.cachedMonths).toBe(12);
  const sankey = spending(annual, now);
  expect(sankey.years).toHaveLength(9);
  expect(sankey.records[0].values[2020][0]).toBe(1000);
  expect(calls).toHaveLength(108);
  expect((await load(csp)).cachedMonths).toBe(12);
  expect(calls).toHaveLength(108);
});

test("in-flight downloads join, refresh forces details, assigned-only edits invalidate the revision", async () => {
  const { calls, session, state } = fixture();
  const a = await session.select("a");
  const load = (s: typeof a, force = false) => session.load(s, [end], force, signal(), () => {});
  await Promise.all([load(a), load(a)]);
  expect(calls).toHaveLength(1);
  expect((await load(a, true)).cachedMonths).toBe(0);
  expect(calls).toHaveLength(2);
  state.revision = "2026-12-20T11:04Z";
  state.budgeted = 5000;
  const updated = await session.select("a", true);
  expect((await load(updated)).months[0].amounts.rent.budgeted).toBe(5000);
  expect(calls).toHaveLength(3);
  const b = await session.select("b");
  expect(b.owner).not.toEqual(a.owner);
  await load(b);
  expect(calls).toHaveLength(4);
  state.user = "another";
  await expect(session.select("a", true)).rejects.toMatchObject({ status: 401 });
});

test("one rate limit pauses all tools and preserves finished months", async () => {
  vi.useFakeTimers();
  const { calls, session, state } = fixture();
  const a = await session.select();
  const load = (ids: string[]) => session.load(a, ids, false, signal(), () => {});
  await load([end]);
  const ids = [end, shiftMonth(end, -1), shiftMonth(end, -2)];
  state.rateLimit = true;
  await expect(load(ids)).rejects.toMatchObject({ status: 429 });
  const paused = calls.length;
  await expect(load(ids)).rejects.toMatchObject({ status: 429 });
  expect(calls).toHaveLength(paused);
  state.rateLimit = false;
  vi.advanceTimersByTime(91000);
  await load(ids);
  expect(calls).toHaveLength(paused + 2);
});

test.each([[0,15],[-1,60],[-2,2880]])("cache lifetime for month offset %i is %i minutes", (offset, minutes) => {
  const month = shiftMonth(end, offset);
  const row: Entry = { owner: "id", key: "id." + month, revision: "1",
    value: { month, deleted: false, amounts: { a: { budgeted: 0, activity: 100 } } },
    fetchedAt: now.getTime() - minutes * 60000,
  };
  expect(usable(row, now.getTime() - 1)).toBe(true);
  expect(usable(row, now.getTime())).toBe(false);
});

test("an earlier month's short expiry survives month rollover", () => {
  const entry = { key: "a." + end, owner: "a", revision: "v",
    value: { month: end, amounts: {}, deleted: false },
    fetchedAt: Date.parse("2026-12-31T23:50:00Z") };
  expect(usable(entry, Date.parse("2027-01-01T00:06:00Z"))).toBe(false);
});

test("aborting a view lets the next tool reuse unfinished requests", async () => {
  const { calls, session } = fixture();
  const target = await session.select();
  const view = new AbortController();
  const previous = session.load(target, [end], false, view.signal, () => {});
  view.abort();
  const next = session.load(target, [end], false, signal(), () => {});
  await expect(previous).rejects.toMatchObject({ name: "AbortError" });
  await expect(next).resolves.toMatchObject({ planId: "a" });
  expect(calls).toHaveLength(1);
});

test("a closed session cannot write new months or serve another plan", async () => {
  const { calls, session } = fixture();
  const target = await session.select();
  session.close();
  await expect(session.load(target, [end], false, signal(), () => {})).rejects.toMatchObject({ name: "AbortError" });
  expect(calls).toHaveLength(0);
});

test("Sankey settings are scoped to the verified account and plan", async () => {
  const { session } = fixture();
  const a = await session.select("a");
  a.settings.write("sankey-yoy", { years: [2025], display: "percent" });
  const b = await session.select("b");
  expect(b.settings.read("sankey-yoy")).toBeNull();
  expect(savedDisplay(b.settings, b.accountSettings)).toBe("amounts");
  const restored = await session.select("a");
  expect(restored.settings.read("sankey-yoy")).toEqual({ years: [2025], display: "percent" });
  expect(savedDisplay(restored.settings, restored.accountSettings)).toBe("percent");
  expect(sessionStorage.length).toBe(0);
});

test("cached preferences expire after 48 hours without sliding on reads or unchanged choices", () => {
  vi.useFakeTimers();
  const cache = new BrowserCache("test", Date.now() + 3 * 86400000);
  const scope = cache.scope("account.one");
  scope.write("last", "sankey-yoy");
  expect(cache.scope("account.other").read("last")).toBeNull();
  vi.advanceTimersByTime(48 * 3600000 - 1);
  expect(scope.read("last")).toBe("sankey-yoy");
  scope.write("last", "sankey-yoy");
  vi.advanceTimersByTime(1);
  expect(scope.read("last")).toBeNull();
});

test.each([403, 404])("a monthly %i invalidates access, old selections and downloaded amounts", async status => {
  vi.useFakeTimers({ now });
  const { session, state, cache, requests, calls } = fixture();
  const first = await session.select("a");
  first.settings.write("sankey-yoy", { display: "percent" });
  await session.load(first, [end], false, signal(), () => {});
  state.failMonth = end;
  state.failStatus = status;
  await expect(session.load(first, [end], true, signal(), () => {})).rejects.toMatchObject({ status });
  expect(cache.accountId).toBeUndefined();
  expect(first.settings.read("meta")).toBeNull();
  expect(savedDisplay(first.settings)).toBe("percent");
  await expect(session.load(first, [end], false, signal(), () => {})).rejects.toMatchObject({ status: 403 });
  requests.length = calls.length = 0;
  state.failMonth = "";
  const next = await session.select("a");
  expect(requests.some(url => url.endsWith("/user"))).toBe(true);
  expect(requests.some(url => url.endsWith("/plans"))).toBe(true);
  await session.load(next, [end], false, signal(), () => {});
  expect(calls).toEqual([end]);
});

test.each([false, true])("retry resumes only the same forced refresh, changed revision %s", async changed => {
  vi.useFakeTimers({ now });
  const { session, calls, state } = fixture();
  const ids = Array.from({ length: 12 }, (_, i) => shiftMonth(end, i - 11));
  const first = await session.select();
  await session.load(first, ids, false, signal(), () => {});
  const completed = new Set<string>();
  state.budgeted = 3000;
  state.failMonth = ids[8];
  await expect(session.load(first, ids, true, signal(), id => completed.add(id))).rejects.toMatchObject({ status: 503 });
  expect(completed.size).toBeGreaterThan(0);
  calls.length = 0;
  state.failMonth = "";
  if (changed) state.revision = "2026-12-20T11:30Z";
  const next = await session.select("a", true);
  const result = await session.load(next, ids, "retry", signal(), () => {});
  expect(calls).toEqual(changed ? ids : ids.filter(id => !completed.has(id)));
  expect(result.months.every(m => m.amounts.rent.budgeted === 3000)).toBe(true);
});

test("recheck a snapshot when extending history, or after 15 minutes", async () => {
  vi.useFakeTimers({ now });
  const { session, state } = fixture();
  const first = await session.select();
  await session.load(first, [end], false, signal(), () => {});
  expect(session.needsValidation(first, [end])).toBe(false);
  const extended = [end, shiftMonth(end, -1)];
  expect(session.needsValidation(first, extended)).toBe(true);
  state.revision = "2026-12-20T11:05Z";
  const next = await session.select("a", false, true);
  expect(session.needsValidation(next, extended)).toBe(false);
  expect((await session.load(next, extended, false, signal(), () => {})).cachedMonths).toBe(0);
  vi.advanceTimersByTime(900000);
  expect(session.needsValidation(next, extended)).toBe(true);
});

test("pruning removes obsolete catalogs and plan data without dropping view choices", async () => {
  const cache = new BrowserCache("current", Date.now() + 100000);
  const other = cache.scope("connection.old");
  const stale = cache.scope("plan.old");
  const current = cache.scope("plan.current");
  other.write("catalog", {});
  stale.write("meta", { revision: "v1" });
  current.write("meta", { revision: "v2" });
  current.write("income.monthly", { revision: "v2" });
  current.write("income.payees.2026-01-01", { revision: "v2" });
  current.write("income-breakdown", { year: 2026 });
  current.write("sankey-yoy", { display: "percent" });
  await cache.prune(new Map([["current", "v2"]]));
  expect(other.read("catalog")).toBeNull();
  expect(stale.read("meta")).toBeNull();
  expect(current.read("meta")).toEqual({ revision: "v2" });
  await cache.prune(new Map([["current", "v3"]]));
  expect(current.read("meta")).toBeNull();
  expect(current.read("income.monthly")).toBeNull();
  expect(current.read("income.payees.2026-01-01")).toBeNull();
  expect(current.read("income-breakdown")).toEqual({ year: 2026 });
  expect(savedDisplay(current)).toBe("percent");
});

test("resume uses verified account settings and the view owns amount visibility", async () => {
  const { session } = fixture();
  const selection = await session.select();
  expect(lastTool(selection.accountSettings)).toBe("csp");
  selection.accountSettings.write("last", "sankey-yoy");
  selection.settings.write("sankey-yoy", { display: "percent", sortBySize: true });
  const next = await session.select("a", true);
  expect(lastTool(next.accountSettings)).toBe("sankey-yoy");
  expect(savedDisplay(next.settings, next.accountSettings)).toBe("percent");
  next.accountSettings.write("display", "amounts");
  expect(savedDisplay(next.settings, next.accountSettings)).toBe("percent");
});

test("an older display preference expiring does not expose amounts in a newer saved view", () => {
  vi.useFakeTimers();
  const hour = 3600000;
  const cache = new BrowserCache("tab", Date.now() + 72 * hour);
  const account = cache.scope("account.one");
  const plan = cache.scope("plan.one");
  account.write("display", "percent");
  vi.advanceTimersByTime(hour);
  plan.write("sankey-yoy", { display: "percent", sortBySize: true });
  vi.advanceTimersByTime(47 * hour);
  expect(account.read("display")).toBeNull();
  expect(savedDisplay(plan, account)).toBe("percent");
  vi.advanceTimersByTime(hour);
  expect(plan.read("sankey-yoy")).toBeNull();
  expect(savedDisplay(plan, account)).toBe("amounts");
});

test("income breakdown requests only the chosen year and keeps income separate from spending", async () => {
  vi.useFakeTimers({ now });
  const { session, calls, requests } = fixture();
  const a = await session.select("a");
  const tool = "income-breakdown";
  const ids = requiredMonths(a.plan, tool, { id: "year", year: 2026 }, new Date("2026-02-03Z"));
  expect(ids).toEqual(["2026-01-01", "2026-02-01"]);
  expect(requiredMonths(a.plan, tool, { id: "year", year: 2028 }, now)).toEqual([]);
  await session.load(a, ids, false, signal(), () => {});
  const report = await session.load(a, ids, false, signal(), () => {}, "total");
  expect(report.cachedMonths).toBe(2);
  expect(report.months.map(m => m.income)).toEqual([3000, 3000]);
  const standard = await session.load(a, ids, false, signal(), () => {});
  expect(standard.months.every(m => m.income === undefined)).toBe(true);
  expect(calls).toEqual(ids);
  expect(requests.some(r => r.includes("/transactions"))).toBe(false);
  a.accountSettings.write("last", tool);
  a.settings.write(tool, { year: 2026, hidden: true });
  const b = await session.select("b");
  expect(lastTool(b.accountSettings)).toBe(tool);
  expect(b.settings.read(tool)).toBeNull();
  expect((await session.select("a")).settings.read(tool)).toEqual({ year: 2026, hidden: true });
  const second = fixture();
  second.state.user = "another";
  const other = await second.session.select("a");
  expect(other.owner).not.toEqual(a.owner);
  expect(lastTool(other.accountSettings)).toBe("csp");
  expect(other.settings.read(tool)).toBeNull();
});

test("payee access is report-only and never attaches to cached months or plan metadata", async () => {
  vi.useFakeTimers({ now });
  const { session, requests } = fixture();
  const a = await session.select("a");
  a.plan.categories.push({ ...a.plan.categories[0], id: "inflow", groupName: "Internal Master Category",
    name: "Inflow: Ready to Assign", internal: true });
  const original = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (!url.includes("/transactions?")) return original(url, init);
    requests.push(url);
    return Response.json({ data: { transactions: [
      { date: "2026-12-10", amount: 3000, category_id: "inflow", payee_name: "Employer", memo: "private" },
      { date: "2026-12-11", amount: -1000, category_id: "inflow", payee_name: "Transfer",
        transfer_account_id: "target", transfer_transaction_id: "other" },
    ] } });
  });
  const payees = await session.load(a, [end], false, signal(), () => {}, "payees");
  expect(payees.incomePayees).toEqual([{ id: expect.any(String), name: "Employer", amount: 3000 }]);
  const combined = await session.load(a, [end], false, signal(), () => {}, "total");
  expect(combined.cachedMonths).toBe(1);
  expect(payees.incomeReconciliation).toEqual([{ month: end, excludedTransfers: 1000, difference: 0 }]);
  expect(combined.incomePayees).toBeUndefined();
  expect(combined.incomeReconciliation).toBeUndefined();
  expect(requests.filter(r => r.includes("/transactions?"))).toHaveLength(1);
  expect(JSON.stringify([combined, a.settings.read("meta")])).not.toContain("Employer");
});

test("a fresh authorization prefers YNAB’s default once, then respects manual plan switches", async () => {
  const { session, cache, state } = fixture();
  await session.select("a");
  state.defaultId = "b";
  const fresh = new Session("fake", cache, parseConfig(null).markers, true);
  expect((await fresh.select()).plan.planId).toBe("b");
  expect((await fresh.select("a")).plan.planId).toBe("a");
  expect((await fresh.select()).plan.planId).toBe("a");
  expect((await session.select()).plan.planId).toBe("a");
});

test("a legacy catalog forces a new account and plan check on reload", async () => {
  const { session, cache, requests } = fixture();
  const { account } = await session.select();
  cache.authorization.write("catalog", { account, at: Date.now(), catalog: { kind: "budgets", plans: [] } });
  requests.length = 0;
  expect((await session.select()).plan.planId).toBe("a");
  expect(requests.map(url => url.split("/").pop()).sort()).toEqual(["plans", "user"]);
});

function incomeFixture() {
  const mock = fixture();
  const original = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/categories")) {
      mock.requests.push(url);
      return Response.json({ data: { category_groups: [{ id: "internal", name: "Internal Master Category",
        categories: [{ id: "inflow", name: "Inflow: Ready to Assign" }] }] } });
    }
    if (!url.includes("/transactions?")) return original(url, init);
    mock.requests.push(url);
    const date = new URL(url).searchParams.get("since_date")!;
    return Response.json({ data: { transactions: [
      { date, amount: 3000, category_id: "inflow", payee_name: (url.includes("/a/") ? "A " : "B ") + date },
    ] } });
  });
  return mock;
}

test("all tools reuse overlapping months and returning to a year needs no requests", async () => {
  vi.useFakeTimers({ now });
  const { session, calls, requests } = incomeFixture();
  let target = await session.select("a");
  const year = (year: number) => requiredMonths(target.plan, "income-breakdown", { id: "year", year }, now);
  const load = (ids: string[], mode?: "payees" | "total") => session.load(target, ids, false, signal(), () => {}, mode);
  await load(requiredMonths(target.plan, "csp", range, now));
  const first = await load(year(2026), "payees");
  expect(first.cachedMonths).toBe(12);
  expect(first.incomePayees?.[0].name).toBe("A 2026-01-01");
  expect(session.needsValidation(target, year(2025))).toBe(true);
  target = await session.select("a", false, true);
  expect((await load(year(2025), "payees")).incomePayees?.[0].name).toBe("A 2025-01-01");
  expect(calls).toHaveLength(24);
  target = await session.select("a", false, true);
  const ready: string[] = [];
  const years = requiredMonths(target.plan, "sankey-yoy", range, now);
  const annual = session.load(target, years, false, signal(), id => ready.push(id));
  expect(ready).toEqual([...year(2025), ...year(2026)]);
  expect((await annual).cachedMonths).toBe(24);
  expect(calls).toHaveLength(years.length);
  expect(requests.filter(r => r.endsWith("/months"))).toHaveLength(1);
  expect(requests.filter(r => r.includes("/transactions?"))).toHaveLength(2);
  const count = requests.length;
  expect(session.needsValidation(target, year(2026))).toBe(false);
  expect((await load(year(2026), "total")).incomePayees).toBeUndefined();
  expect((await load(year(2026), "payees")).incomePayees).toEqual(first.incomePayees);
  expect((await load(year(2025))).months.every(row => row.income === undefined)).toBe(true);
  expect(requests).toHaveLength(count);
  expect(JSON.stringify(target.settings.read("meta"))).not.toContain("income");
});

test("income survives rechecks and reloads but respects plan, revision and refresh", async () => {
  vi.useFakeTimers({ now });
  const { session, state, requests, cache } = incomeFixture();
  const load = async (id: string, refresh = false, current = session) => {
    const target = await current.select(id, refresh, true);
    const report = await current.load(target, [end], refresh, signal(), () => {}, "payees");
    return report.incomePayees?.[0].name;
  };
  const count = () => requests.filter(url => url.includes("/transactions?")).length;
  expect(await load("a")).toBe("A " + end);
  expect(await load("b")).toBe("B " + end);
  expect(await load("a")).toBe("A " + end);
  expect(count()).toBe(2);
  await load("a", true);
  expect(count()).toBe(3);
  state.revision = "2026-12-20T11:30Z";
  await load("a");
  expect(count()).toBe(4);
  vi.advanceTimersByTime(900000);
  await load("a");
  expect(count()).toBe(4);
  session.close();
  expect(await load("a", false, new Session("fake", cache, parseConfig(null).markers))).toBe("A " + end);
  expect(count()).toBe(4);
  expect(requests.filter(url => url.endsWith("/months"))).toHaveLength(4);
});

test("reading a year never extends the 48-hour limit or renews other years", async () => {
  vi.useFakeTimers({ now });
  const { requests } = incomeFixture();
  const hour = 3600000;
  // Allow the test clock to cross the cache boundary independently of OAuth expiry.
  const cache = new BrowserCache("test", Date.now() + 72 * hour);
  const session = new Session("fake", cache, parseConfig(null).markers);
  const load = async (month: string) => {
    const target = await session.select("a", false, true);
    return session.load(target, [month], false, signal(), () => {}, "payees");
  };
  const first = "2024-01-01", second = "2025-01-01";
  await load(first);
  vi.advanceTimersByTime(hour);
  await load(second);
  requests.length = 0;
  vi.advanceTimersByTime(47 * hour - 1);
  expect((await load(first)).months[0].income).toBe(3000);
  expect(requests.filter(url => url.includes("/months") || url.includes("/transactions?"))).toEqual([]);
  vi.advanceTimersByTime(1);
  await load(first);
  await load(second);
  expect(requests.filter(url => url.endsWith("/months"))).toHaveLength(1);
  expect(requests.filter(url => url.includes("/transactions?"))).toEqual([expect.stringContaining(first)]);
});

test.each([403, 404])("denied plan access (%i) clears income and payees, preserving view settings", async status => {
  vi.useFakeTimers({ now });
  const { session, state } = incomeFixture();
  const target = await session.select("a");
  await session.load(target, [end], false, signal(), () => {}, "payees");
  const { settings } = target;
  settings.write("income-breakdown", { year: 2026 });
  expect(settings.read("income.monthly")).toBeTruthy();
  expect(settings.read("income.payees." + end)).toBeTruthy();
  state.failMonth = end;
  state.failStatus = status;
  await expect(session.load(target, [end], true, signal(), () => {}, "payees")).rejects.toMatchObject({ status });
  expect(settings.read("income.monthly")).toBeNull();
  expect(settings.read("income.payees." + end)).toBeNull();
  expect(settings.read("income-breakdown")).toEqual({ year: 2026 });
});

test("leaving the income report cancels a pending payee download without saving it", async () => {
  vi.useFakeTimers({ now });
  const { session } = incomeFixture();
  const a = await session.select();
  await session.load(a, [end], false, signal(), () => {});
  const view = new AbortController();
  const original = globalThis.fetch;
  const download = vi.fn(async (url: string) => {
    expect(url).toContain("/transactions?");
    view.abort();
    return original(url);
  });
  vi.stubGlobal("fetch", download);
  await expect(session.load(a, [end], false, view.signal, () => {}, "payees")).rejects.toMatchObject({ name: "AbortError" });
  expect(download).toHaveBeenCalledTimes(1);
  expect((await session.load(a, [end], false, signal(), () => {}, "payees")).incomePayees).toHaveLength(1);
  expect(download).toHaveBeenCalledTimes(2);
});

test("a payee preference write requests commit immediately, before navigation", () => {
  const put = vi.fn();
  const commit = vi.fn();
  const transaction = vi.spyOn(monthCache, "transaction").mockImplementation(async (name, run) => {
    expect(name).toBe("cache");
    run({ put, transaction: { commit } } as unknown as IDBObjectStore);
  });
  try {
    const cache = new BrowserCache("test", Date.now() + 7200000);
    cache.scope("plan.one").write("income-breakdown", { showPayees: false });
    expect(put).toHaveBeenCalledWith(expect.objectContaining({
      key: "plan.one.income-breakdown", value: { showPayees: false },
    }));
    expect(commit).toHaveBeenCalledAfter(put);
  } finally {
    transaction.mockRestore();
  }
});
