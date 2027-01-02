import { expect, test, vi } from "vitest";
import { getPlanNames, savePlanNames, emptyOverrides, getDateRange, getPlanOverrides, preferences, setDateRange, setPlanOverrides } from "./storage";
import { clearLegacyTabData, disconnectBrowser } from "./browser-storage";

test("CSP settings stay with the verified account and plan", () => {
  const overrides = emptyOverrides();
  overrides.buckets.rent = "fixed";
  setPlanOverrides("a", overrides);
  setDateRange("a", { id: "last_3" });
  preferences("a").write("IgnoreHidden", false);
  expect(getDateRange("a")).toEqual({ id: "last_3" });
  expect(getDateRange("b")).toEqual({ id: "last_12" });
  expect(getPlanOverrides("a")).toEqual(overrides);
  expect(getPlanOverrides("b")).toEqual(emptyOverrides());
  expect(preferences("a").read("IgnoreHidden", true)).toBe(false);
  expect(preferences("b").read("IgnoreHidden", true)).toBe(true);
});

test("disconnect clears all tools without touching other local sites", () => {
  localStorage.setItem("other", "yes");
  setDateRange("a", { id: "last_3" });
  sessionStorage.setItem("tools-for-ynab.cache.display", "percent");
  expect(disconnectBrowser()).toBe(true);
  expect(localStorage.getItem("other")).toBe("yes");
  expect(getDateRange("a")).toEqual({ id: "last_12" });
  expect(sessionStorage.length).toBe(0);
});

test("invalid ranges fall back and custom ranges survive reloads", () => {
  localStorage.setItem("tools-for-ynab.csp.range.a", '{"id":"bad"}');
  expect(getDateRange("a")).toEqual({ id: "last_12" });
  const custom = { id: "custom", from: "2026-01-01", to: "2026-03-01" } as const;
  setDateRange("a", custom);
  expect(getDateRange("a")).toEqual(custom);
});

test("CSP settings including adjustments survive reconnection and cache expiry until cleared", () => {
  vi.useFakeTimers();
  try {
    const overrides = emptyOverrides();
    overrides.adjustments.fixed = 9000;
    setPlanOverrides("plan", overrides);
    preferences("account").write("hideAmounts", true);
    preferences("plan").setMonth("2026-04-01");
    sessionStorage.clear();
    vi.advanceTimersByTime(3 * 86400000);
    expect(getPlanOverrides("plan")).toEqual(overrides);
    expect(preferences("account").read("hideAmounts")).toBe(true);
    expect(preferences("plan").month()).toBe("2026-04-01");
    expect(preferences("other").month()).toBeNull();
    disconnectBrowser();
    expect(getPlanOverrides("plan")).toEqual(emptyOverrides());
    expect(preferences("account").read("hideAmounts")).toBe(false);
    expect(preferences("plan").month()).toBeNull();
  } finally { vi.useRealTimers(); }
});

test("old tab cache is removed without touching OAuth or unrelated keys", () => {
  for (const key of ["last", "cache.catalog", "cache.display", "token", "state"])
    sessionStorage.setItem("tools-for-ynab." + key, "value");
  sessionStorage.setItem("other", "value");
  clearLegacyTabData();
  expect(sessionStorage.length).toBe(3);
  for (const key of ["tools-for-ynab.token", "tools-for-ynab.state", "other"])
    expect(sessionStorage.getItem(key)).toBe("value");
});

test("existing Income Breakdown renames carry over to the shared plan settings", () => {
  localStorage.setItem("tools-for-ynab.income-names.owner", JSON.stringify({
    "group:1": "Home", "category:2": "Rent", "payee:3": "Salary", "invalid:4": "Other",
  }));
  expect(getPlanNames("owner")).toEqual({ "group:1": "Home", "category:2": "Rent", "payee:3": "Salary" });
});

test("Shared renames survive expiry, stay plan-specific and clear explicitly or on disconnect", () => {
  vi.useFakeTimers();
  try {
    const names = { "group:home": "Housing", "category:home": "Mortgage", "payee:home": "Salary" };
    expect(savePlanNames("plan-a", names)).toBe(true);
    vi.advanceTimersByTime(365 * 86400000);
    expect(getPlanNames("plan-a")).toEqual(names);
    expect(getPlanNames("plan-b")).toEqual({});
    savePlanNames("plan-a", {});
    expect(getPlanNames("plan-a")).toEqual({});
    savePlanNames("plan-b", names);
    disconnectBrowser();
    expect(getPlanNames("plan-b")).toEqual({});
  } finally { vi.useRealTimers(); }
});
