import { isTool } from "./tools";
import { clearAppStorage, disconnectBrowser, signedOutSince, tabStorage } from "./browser-storage";

const PREFIX = "tools-for-ynab.";
const TOKEN = PREFIX + "token";
const STATE = PREFIX + "state";
// Bump when new data or purposes require a new authorization. Check pending
// requests too, since an older tab could return after the release.
export const DATA_USE_VERSION = "income-by-payee-v1";
export type Tool = "csp" | "sankey-yoy" | "income-breakdown";
export type Token = {
  accessToken: string;
  dataUseVersion?: string;
  expiresAt: number;
  issuedAt?: number;
};
export const clearSession = disconnectBrowser;
export const expireSession = () => clearAppStorage();

export function readToken(): Token | null {
  try {
    const token = JSON.parse(tabStorage()?.getItem(TOKEN) || "null");
    const disconnected = signedOutSince(token?.issuedAt);
    if (
      token?.dataUseVersion === DATA_USE_VERSION &&
      typeof token.accessToken === "string" &&
      token.accessToken &&
      !disconnected &&
      Number.isFinite(token.expiresAt) &&
      token.expiresAt > Date.now() + 30000 &&
      token.expiresAt <= Date.now() + 7200000
    )
      return token;
  } catch {
    /* Invalid or blocked storage requires reconnection. */
  }
  expireSession();
  return null;
}
export function authorize(clientId: string, tool: Tool) {
  const storage = tabStorage();
  if (!storage)
    throw new Error("Browser session storage is required to connect securely.");
  const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  storage.setItem(
    STATE,
    JSON.stringify({
      value: state, tool, dataUseVersion: DATA_USE_VERSION,
      created: Date.now(),
    }),
  );
  const url = new URL("https://app.ynab.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: location.origin + "/",
    response_type: "token",
    scope: "read-only",
    state,
  }).toString();
  location.assign(url);
}
export function captureCallback(): string | null {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("access_token") && !params.has("error")) return null;
  history.replaceState(null, "", location.pathname);
  const storage = tabStorage();
  let expected;
  try {
    expected = JSON.parse(storage?.getItem(STATE) || "null");
    storage?.removeItem(STATE);
  } catch {
    return "Browser session storage is unavailable. Enable it for this site and connect again.";
  }
  const age = Date.now() - expected?.created;
  if (
    !expected?.value ||
    expected.dataUseVersion !== DATA_USE_VERSION ||
    expected.value !== params.get("state") ||
    !Number.isFinite(age) ||
    age < 0 ||
    signedOutSince(expected.created) ||
    age > 600000
  )
    return "This connection request expired or could not be verified. Connect again.";
  if (params.has("error"))
    return "YNAB access was not granted. You can connect again when ready.";
  const accessToken = params.get("access_token"),
    seconds = Number(params.get("expires_in"));
  if (
    !accessToken ||
    params.get("token_type")?.toLowerCase() !== "bearer" ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    seconds > 7200
  )
    return "YNAB returned an invalid session. Connect again.";
  try {
    if (!storage) throw new Error("Unavailable storage");
    storage.setItem(
      TOKEN,
      JSON.stringify({
        accessToken,
        dataUseVersion: DATA_USE_VERSION,
        issuedAt: Date.now(),
        expiresAt: Date.now() + seconds * 1000,
      }),
    );
  } catch {
    return "This browser could not save the connection. Enable session storage for this site and connect again.";
  }
  // Keep the registered callback at / and never put credentials in the dashboard URL.
  history.replaceState(null, "", "/app/" + (isTool(expected.tool) ? expected.tool : "csp"));
  return null;
}
