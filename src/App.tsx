import { lazy, Suspense, useEffect, useState } from "react";
import { ACCESS_KEY, ACCOUNT_KEY, DISCONNECT_KEY, canSaveSession, clearLegacyTabData } from "./browser-storage";
import { pageMetadata, routeInfo, signedOutDestination } from "./seo";
import { loadConfig } from "./config";
import { openCache, type BrowserCache } from "./session-cache";
import { clearHistory } from "./month-cache";
import { captureCallback, clearSession, expireSession, readToken, type Tool } from "./oauth";
import { BootError, ConnectPage, NotFoundPage, PrivacyPage } from "./pages";
import { Loader } from "./SpendingProgress";
import type { AppConfig } from "./types";

const Workspace = lazy(() => import("./Workspace"));
const Demo = lazy(() => import("./DemoPage").then(m => ({ default: m.DemoPage })));
// Only a fresh authorization should override an existing plan preference.
const fromOAuth = location.pathname === "/" && new URLSearchParams(location.hash.slice(1)).has("access_token");
const callbackError = location.pathname === "/" ? captureCallback() : null;
const requestedPath = location.pathname.replace(/\/$/, "") || "/";
const route = requestedPath === "/example" ? "/demo/csp" : requestedPath;
const { guide: landing, app: isApp, demo: isDemo, tool: initialTool, missing } = routeInfo(route);

// Public guides have their own HTML, structured data and indexing policy.
// Load that document on a signed-out visit, replacing the bookmark in history.
const destination = signedOutDestination(route);
const redirect = destination && !readToken() ? destination : null;
if (redirect) location.replace(redirect);

function page(path: string) {
  const { title, canonical, meta, markdown, schema } = pageMetadata(path);
  document.title = title;
  for (const [key, value] of Object.entries(meta)) {
    const attr = key.startsWith("og:") ? "property" : "name";
    const tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
      ?? document.head.appendChild(document.createElement("meta"));
    tag.setAttribute(attr, key);
    tag.content = value;
  }
  for (const [rel, href] of [["canonical", canonical], ["alternate", markdown]] as const) {
    const existing = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!href) { existing?.remove(); continue; }
    const link = existing ?? document.head.appendChild(document.createElement("link"));
    link.rel = rel;
    if (rel === "alternate") link.type = "text/markdown";
    link.href = href;
  }
  const ld = document.head.querySelector('script[type="application/ld+json"]');
  if (schema) {
    const script = ld ?? document.head.appendChild(document.createElement("script"));
    script.setAttribute("type", "application/ld+json");
    script.textContent = JSON.stringify(schema);
  } else ld?.remove();
  if (location.pathname !== path) history.replaceState(null, "", path);
}

export function App() {
  useEffect(() => {
    if (!isDemo && !missing && route !== "/privacy") return;
    page(route);
    // These pages deliberately do not open the account cache.
    function changed(event: StorageEvent) {
      if (event.newValue && (event.key === DISCONNECT_KEY || event.key === ACCOUNT_KEY)) expireSession();
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  if (redirect) return null;
  if (missing) return <NotFoundPage />;
  if (route === "/privacy") return <PrivacyPage />;
  if (isDemo) return <Suspense fallback={<Loader label="Loading demo…" />}>
    <DemoWorkspace />
  </Suspense>;
  return <Connection />;
}

function DemoWorkspace() {
  const [tool, setTool] = useState<Tool>(initialTool ?? "csp");
  useEffect(() => {
    const back = () => setTool(routeInfo(location.pathname).tool ?? "csp");
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => { page("/demo/" + tool); }, [tool]);
  return <Demo tool={tool} change={id => {
    history.pushState(null, "", "/demo/" + id);
    setTool(id);
    window.scrollTo(0, 0);
  }} />;
}

function Connection() {
  const [config, setConfig] = useState<AppConfig>();
  const [configFailed, setConfigFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [error, setError] = useState(callbackError);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [blocked] = useState(() => {
    clearLegacyTabData();
    return !canSaveSession();
  });
  const [token, setToken] = useState(() => blocked || callbackError ? null : readToken());
  const [cache, setCache] = useState<BrowserCache>();
  const [limited, setLimited] = useState(false);
  const [tool, setTool] = useState<Tool>(initialTool ?? "csp");
  const active = isApp && !!token;
  useEffect(() => {
    if (!token) return;
    let current = true;
    openCache(token, () => { if (current) setLimited(true); }).then(value => {
      if (!current) return;
      setCache(value);
    }).catch(() => { if (current) expire("Couldn’t open your connection. Connect again."); });
    return () => { current = false; };
  }, [token]);
  const needsConfig = active || (!token && !blocked);
  useEffect(() => {
    if (!needsConfig) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let current = true;
    loadConfig(controller.signal)
      .then(value => { if (current) setConfig(value); })
      .catch(() => { if (current) setConfigFailed(true); })
      .finally(() => clearTimeout(timeout));
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [attempt, needsConfig]);
  function retryConfig() {
    setConfigFailed(false);
    retry(n => n + 1);
  }
  useEffect(() => {
    function restored(e: PageTransitionEvent) { if (e.persisted) location.reload(); }
    function back() {
      const target = signedOutDestination(location.pathname);
      if (!token && target) return location.replace(target);
      setTool(routeInfo(location.pathname).tool ?? "csp");
    }
    window.addEventListener("pageshow", restored);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("popstate", back);
    };
  }, [token]);
  useEffect(() => {
    if (active && !cache) return;
    page(active ? "/app/" + tool : landing ? "/" + landing : "/");
  }, [tool, active, cache]);

  function expire(message: string | null = null) {
    expireSession();
    setToken(null);
    setCache(undefined);
    setSessionExpired(message === null);
    setError(message);
  }
  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(() => expire(), token.expiresAt - Date.now() - 30000);
    function changed(event: StorageEvent) {
      if (!event.newValue) return;
      if (event.key === ACCESS_KEY) expire("Plan access changed. Reconnect to verify access.");
      if (event.key === DISCONNECT_KEY) expire("Disconnected in another tab.");
      if (event.key === ACCOUNT_KEY) {
        if (cache?.accountId !== event.newValue)
          expire("The YNAB account changed in another tab.");
      }
    }
    window.addEventListener("storage", changed);
    return () => { clearTimeout(timer); window.removeEventListener("storage", changed); };
  }, [token, cache]);

  async function disconnect() {
    setSessionExpired(false);
    setToken(null);
    setCache(undefined);
    const cleared = clearSession();
    const historyCleared = await clearHistory();
    setError(cleared && historyCleared ? null : "Some browser storage was unavailable. Clear site data in your browser settings.");
  }

  if (!active || !token) return <ConnectPage config={config} signedIn={!!token}
    retryConfig={configFailed ? retryConfig : undefined}
    dismissExpiry={sessionExpired ? () => setSessionExpired(false) : undefined}
    landing={landing} storageBlocked={blocked} error={error} clear={disconnect} />;
  if (configFailed) return <BootError retry={retryConfig} />;
  if (!config || !cache) return <Loader label="Opening your tools…" />;
  return <Suspense fallback={<Loader label="Opening your tools…" />}>
    <Workspace fromOAuth={fromOAuth} resume={route === "/app"} onResume={setTool} cache={cache} limited={limited} config={config} token={token} tool={tool} onExpire={expire} disconnect={disconnect}
      change={id => {
        history.pushState(null, "", "/app/" + id);
        setTool(id);
        window.scrollTo(0, 0);
      }} />
  </Suspense>;
}
