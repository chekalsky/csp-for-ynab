import { toolIds } from "./tools";
import { expect, test, vi } from "vitest";
import { captureCallback, readToken } from "./oauth";

const key = "tools-for-ynab.state";
const fragment = "#access_token=test&token_type=bearer&expires_in=7200&state=xyz";
test("unrelated fragment is ignored", () => {
  location.hash = "#test";
  expect(captureCallback()).toBeNull();
  expect(location.hash).toBe("#test");
});
test.each(["", "wrong", "expired"])("rejects invalid OAuth state %s", value => {
  if (value) sessionStorage.setItem(key, JSON.stringify({
    value: value === "expired" ? "xyz" : value, created: Date.now() - (value === "expired" ? 700000 : 0),
  }));
  location.hash = fragment;
  expect(captureCallback()).toMatch(/expired/);
  expect(location.hash).toBe("");
  expect(readToken()).toBeNull();
});
test.each([...toolIds, "https://example.test/", "constructor"])("callback consumes state and restricts destination %s", tool => {
  const replace = vi.spyOn(history, "replaceState");
  sessionStorage.setItem(key, JSON.stringify({ value: "xyz", created: Date.now(), tool }));
  location.hash = fragment;
  expect(captureCallback()).toBeNull();
  expect(readToken()?.accessToken).toBe("test");
  expect(replace).toHaveBeenLastCalledWith(null, "", toolIds.some(id => id === tool) ? "/app/" + tool : "/app/csp");
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(location.hash).toBe("");
  replace.mockRestore();
});

test("a restored tab cannot reuse its token or pending OAuth request after disconnect", async () => {
  const { clearSession } = await import("./oauth");
  vi.useFakeTimers();
  try {
    const pending = JSON.stringify({ value: "xyz", created: Date.now(), tool: "csp" });
    sessionStorage.setItem(key, pending);
    location.hash = fragment;
    expect(captureCallback()).toBeNull();
    const old = sessionStorage.getItem("tools-for-ynab.token")!;
    vi.advanceTimersByTime(1000);
    expect(clearSession()).toBe(true);
    sessionStorage.setItem("tools-for-ynab.token", old);
    expect(readToken()).toBeNull();
    sessionStorage.setItem(key, pending);
    location.hash = fragment;
    expect(captureCallback()).toMatch(/expired/);
    vi.advanceTimersByTime(1000);
    sessionStorage.setItem(key, JSON.stringify({ value: "xyz", created: Date.now(), tool: "csp" }));
    location.hash = fragment;
    expect(captureCallback()).toBeNull();
    expect(readToken()?.accessToken).toBe("test");
    expect(localStorage.getItem("tools-for-ynab.disconnect")).not.toBeNull();
    vi.advanceTimersByTime(7200000);
    expect(readToken()).toBeNull();
    expect(localStorage.getItem("tools-for-ynab.disconnect")).toBeNull();
  } finally { vi.useRealTimers(); }
});
