import { afterEach, expect, test, vi } from "vitest";
import { parseConfig } from "./config";
import { usable, type Entry } from "./month-cache";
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
  const months = Array.from({ length: 108 }, (_, i) => ({ month: shiftMonth(end, i - 107) }));
  const state = { revision: "2026-12-20T11:00Z", budgeted: 2000, rateLimit: false, failMonth: "", failStatus: 503, user: "one" };
  const rent = { id: "rent", name: "Rent", note: "private [CSP-Fixed]", category_group_id: "home" };
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(url);
    const data = (body: object) => Response.json({ data: body });
    if (url.endsWith("/user")) return data({ user: { id: state.user } });
    if (url.endsWith("/plans")) return data({ plans: ["a", "b"].map(id => ({
      id, name: "Test " + id, currency_format: { iso_code: "EUR", currency_symbol: "€" },
      last_modified_on: state.revision,
    })) });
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
  current.write("sankey-yoy", { display: "percent" });
  await cache.prune(new Map([["current", "v2"]]));
  expect(other.read("catalog")).toBeNull();
  expect(stale.read("meta")).toBeNull();
  expect(current.read("meta")).toEqual({ revision: "v2" });
  await cache.prune(new Map([["current", "v3"]]));
  expect(current.read("meta")).toBeNull();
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
