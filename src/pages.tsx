import { IncomePreview } from "./income/Preview";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BucketPreview } from "./BucketPreview";
import { authorize, type Tool } from "./oauth";
import { product, toolIds, tools } from "./tools";
import { FlowPreview } from "./FlowPreview";
import { isPlaceholderClientId } from "./config";
import type { AppConfig } from "./types";

const CSP_ARTICLE =
  "https://www.iwillteachyoutoberich.com/conscious-spending-basics/";
const YNAB_URL = "https://www.ynab.com";

function ExtLink(props: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={props.href}
      className={props.className}
      target="_blank"
      rel="noopener noreferrer"
    >
      {props.children}
    </a>
  );
}

export function CspName() {
  return <ExtLink href={CSP_ARTICLE}>Conscious Spending Plan</ExtLink>;
}

export function PublicPage({ children, home = false, workspaceHeader }: {
  children: ReactNode;
  home?: boolean;
  workspaceHeader?: ReactNode;
}) {
  return (
    <div className={workspaceHeader ? "public-page workspace" : "public-page"}>
      <header className={workspaceHeader ? "public-header app-nav" : "public-header"}>
        <a className="skip" href="#content">Skip to content</a>
        <a className="product" aria-label={product} href="/">
          <img src="/favicon.svg" alt="" width="32" height="32" />
          <span>Tools for YNAB <small>by Chekalsky</small></span>
        </a>
        {workspaceHeader ?? (home ? <WorksWithYnab /> : (
          <a className="back" href="/">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 10H3m6-6-6 6 6 6" />
            </svg>
            All tools
          </a>
        ))}
      </header>
      {children}
      <footer>
        <nav aria-label="Footer">
          <a href="/privacy">Privacy</a>
          <ExtLink href="https://github.com/chekalsky/csp-for-ynab">Source Code</ExtLink>
          <a href="https://chekalsky.com">Contact</a>
        </nav>
        <Attribution />
      </footer>
    </div>
  );
}

function Shield() {
  return (
    <svg className="shield" viewBox="0 0 32 36" aria-hidden="true">
      <path fill="currentColor" d="M16 1Q9 5 2 6v11q0 11 14 18 14-7 14-18V6Q23 5 16 1Z" />
      <path fill="white" opacity=".1" d="M16 4q6 3 11 4v9q0 9-11 15Z" />
      <path d="m10 17 4 4 8-9" fill="none" stroke="white" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClearData({ onClear, signedIn = true, inline = false }: {
  onClear: () => void;
  signedIn?: boolean;
  inline?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const action = signedIn ? "Disconnect and clear data" : "Clear saved data";
  return <>
    <button className={inline ? "inline-clear" : "action"} onClick={() => dialog.current?.showModal()}>
      {!inline && <svg className="disconnect-icon" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M8 3H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4m6-11 4 4-4 4M8 10h10" />
      </svg>}
      {inline ? "Clear saved data" : "Disconnect"}
    </button>
    <dialog ref={dialog} aria-labelledby="clear-title" aria-describedby="clear-detail">
      <h2 id="clear-title">{action}?</h2>
      <p id="clear-detail">This clears the shared cache, including income and payee totals, and removes CSP category mappings, monthly adjustments, date ranges, filters, custom income and expenses, custom display names and Sankey view settings from this browser. Your YNAB plan stays unchanged.</p>
      <div className="actions">
        <button className="action" onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="action destructive" onClick={() => {
          dialog.current?.close();
          onClear();
        }}>{action}</button>
      </div>
    </dialog>
  </>;
}

function SessionNotice({ dismiss }: { dismiss: () => void }) {
  return <div className="session-notice">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
    <p role="status"><strong>Your session expired.</strong> Reconnect to YNAB to continue.</p>
    <button type="button" aria-label="Dismiss session notice" onClick={dismiss}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6" /></svg>
    </button>
  </div>;
}

export function ConnectPage({ config, retryConfig, signedIn, storageBlocked, error, clear, landing, dismissExpiry }: {
  config?: AppConfig;
  retryConfig?: () => void;
  dismissExpiry?: () => void;
  signedIn: boolean;
  storageBlocked: boolean;
  error: string | null;
  landing?: Tool;
  clear: () => void;
}) {
  const info = landing && tools[landing];
  const related = toolIds.filter(id => id !== landing);
  const placeholder = config && isPlaceholderClientId(config.ynabClientId);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    if (landing && location.hash === "#data-access") document.getElementById("data-access")?.scrollIntoView();
  }, [landing]);
  function connect(tool: Tool) {
    if (!config) return;
    try {
      authorize(config.ynabClientId, tool);
    } catch {
      setIssue("Allow browser session storage to connect.");
    }
  }
  function primaryAction(tool: Tool, openLabel: string) {
    if (signedIn) return <a className="action primary" href={"/app/" + tool} aria-label={`Open ${tools[tool].name}`}>{openLabel}</a>;
    return <button className="action primary" type="button"
      aria-label={`Connect to YNAB for ${tools[tool].name}`}
      disabled={!config || placeholder || storageBlocked}
      onClick={() => connect(tool)}>Connect to YNAB</button>;
  }
  return (
    <PublicPage home={!landing}>
      <main id="content">
        {info && landing ? <div className="product-intro">
          <div className="intro-copy">
            <h1>{info.title}</h1>
            <p>{info.summary}</p>
            <div className="actions">
              {primaryAction(landing, "Open dashboard")}
              <a className="action" href={"/demo/" + landing}>Try demo</a>
            </div>
            <p className="read-only">Free · Shared read-only access · <a href="/privacy">Privacy</a></p>
          </div>
          {landing === "csp" ? <BucketPreview /> : landing === "income-breakdown" ? <IncomePreview /> : <FlowPreview />}
        </div> : <h1 className="home-title">See where your money goes.</h1>}
        {retryConfig && <p className="callout" role="alert">
          Couldn’t load the YNAB connection settings. <button className="inline-clear" onClick={retryConfig}>Retry</button>
        </p>}
        {storageBlocked && <p role="status" className="callout">
          Allow browser storage to connect to YNAB. You can still try the demos.
        </p>}
        {dismissExpiry && !error && !issue && !retryConfig && !storageBlocked &&
          <SessionNotice dismiss={dismissExpiry} />}
        {(error || issue) && <p className="banner err" role="alert">{issue || error}</p>}
        {placeholder && !signedIn && (
          <p className="callout">Set a public YNAB Client ID in <code>public/config.json</code> to connect locally.</p>
        )}
        {info ? <article className="guide">
          <h2>{info.heading}</h2>
          {info.sections.map(([title, text]) => <section key={title}><h3>{title}</h3><p>{text}</p></section>)}
          <section id="data-access">
            <h2>What this tool reads from YNAB</h2>
            <p>{info.access}</p>
          </section>
          <h2>Common questions</h2>
          {info.questions.map(([title, text]) => <section key={title}><h3>{title}</h3><p>{text}</p></section>)}
          {landing === "csp" && <p>This tool is based on the <CspName /> and is independent of Ramit Sethi and I Will Teach You to Be Rich.</p>}
          {related.length > 0 && <p>Also available with the same connection
            {related.map(id => <span key={id}> · <a href={"/" + id}>{tools[id].title}</a></span>)}
          </p>}
        </article> : <div className="tool-grid">
          <article>
            <h2><a href="/csp">Conscious Spending Plan</a></h2>
            <p>Group your YNAB categories into fixed costs, investments, savings and guilt-free spending. See how the split changes each month.</p>
            <BucketPreview />
            <div className="actions">
              {primaryAction("csp", "Open CSP")}
              <a className="action" href="/demo/csp">
                Try demo<span className="sr-only"> for CSP</span>
              </a>
            </div>
          </article>
          <article>
            <h2><a href="/sankey-yoy">{tools["sankey-yoy"].name}</a></h2>
            <p>Follow your YNAB categories across years in a Sankey chart. Compare amounts and export the results as PNG or CSV to share.</p>
            <FlowPreview />
            <div className="actions">
              {primaryAction("sankey-yoy", "Open Sankey")}
              <a className="action" href="/demo/sankey-yoy">
                Try demo<span className="sr-only"> for {tools["sankey-yoy"].name}</span>
              </a>
            </div>
          </article>
          {/* Keep off the homepage until launch. See homeToolIds in tools.ts. */}
          {/*
          <article className="income-card">
            <h2><a href="/income-breakdown">{tools["income-breakdown"].name}</a></h2>
            <p>{tools["income-breakdown"].summary}</p>
            <IncomePreview />
            <div className="actions">
              {primaryAction("income-breakdown", "Open breakdown")}
              <a className="action" href="/demo/income-breakdown">
                Try demo<span className="sr-only"> for {tools["income-breakdown"].name}</span>
              </a>
            </div>
          </article>
          */}
          <article className="upcoming-tools">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <path d="M14 17.5h7M17.5 14v7" />
            </svg>
            <h2>More tools are coming</h2>
          </article>
        </div>}
        <section className="privacy-note">
          <Shield />
          <div>
            <h2>Your financial data stays in your browser.</h2>
            <div className="privacy-copy">All tools share one read-only connection to YNAB. Your browser checks category notes for CSP markers, discards the notes and saves assigned amounts, spending, income and Sankey views for up to two days. When a report shows income by payee, your browser groups Ready to Assign transactions, saves payee names and totals for up to two days and discards the transactions.
              CSP settings and shared display names stay here until cleared or disconnected.{" "}
              <a href="/privacy">Privacy</a>{!storageBlocked && (!landing || !signedIn) &&
                <> · <ClearData inline signedIn={signedIn} onClear={clear} /></>}
            </div>
          </div>
        </section>
      </main>
    </PublicPage>
  );
}

function WorksWithYnab() {
  return (
    <ExtLink className="ynab-badge" href="https://api.ynab.com/">
      <img
        src="/works-with-ynab.svg"
        alt="Works with YNAB"
        height={40}
      />
    </ExtLink>
  );
}

export function Attribution() {
  return (
    <div className="legal">
      <p>
        We are not affiliated, associated, or in any way officially connected with
        YNAB or any of its subsidiaries or affiliates. The official YNAB website
        can be found at <ExtLink href={YNAB_URL}>{YNAB_URL}</ExtLink>.
      </p>
      <p>
        The names YNAB and You Need A Budget, as well as related names,
        tradenames, marks, trademarks, emblems, and images are registered
        trademarks of YNAB.
      </p>
    </div>
  );
}

export const privacyIntro = "Apps connect directly to YNAB with read-only access. Your financial data stays on your device and is never uploaded to our servers.";
export const privacyDate = "2027-01-01";
export const topics = [
  {
    id: "access", title: "What we read from YNAB",
    body: <>
      <p>You sign in on YNAB’s website. We never see your password. Your browser uses a read-only OAuth token to request data directly from <code>api.ynab.com</code>.</p>
      <p>YNAB’s authorization screen lists the data the token can read, including transactions. We never make any changes to your plan.</p>
      <p>Your browser checks your YNAB user ID and plan list to match saved data to your account. All tools share a local cache. Whichever tool you open first, we read the selected plan’s currency settings, category groups, categories and available months. We save monthly income, assigned amounts and spending activity and check category names and notes for Conscious Spending Plan (CSP) bucket markers. We keep the matching bucket and discard the note text.</p>
      <ul>
        {Object.entries(tools).map(([id, tool]) => (
          <li key={id}><a href={`/${id}#data-access`}>{tool.name}</a> {tool.purpose}</li>
        ))}
      </ul>
      <p>Income Breakdown uses income totals from YNAB’s month summaries. By default, <strong>Show payees</strong> is on and your browser requests Ready to Assign transactions for the selected period. Turn it off to use monthly totals alone on subsequent loads. We group amounts by payee in your browser and discard the transactions. Your browser saves monthly income, payee names, totals by payee and reconciliation amounts in IndexedDB for up to 48 hours. These survive page reloads. Disconnect or clear saved data to remove them sooner.</p>
    </>,
  },
  {
    id: "storage", title: "What your browser saves",
    body: <>
      <p><strong>In this tab.</strong> Session storage holds only the sign-in request and your YNAB access token. Access expires within two hours. Browsers can restore closed tabs.</p>
      <p><strong>For up to two days.</strong> Your browser saves your plan list, category details, monthly income, assignments and spending activity in IndexedDB to reduce requests to YNAB. It also remembers your last tool, selected plan and each plan’s Sankey views, including whether you chose Amounts or Percentages. For {tools["income-breakdown"].name}, this includes the selected year, the <strong>Show payees</strong> setting, filters, custom entries and amounts.</p>
      <table className="cache-times">
        <caption className="sr-only">How long the tools can reuse spending and assignment data after download</caption>
        <thead><tr><th scope="col">Spending and assignments</th><th scope="col">Reuse for up to</th></tr></thead>
        <tbody>
          <tr><th scope="row">Current month</th><td>15 minutes</td></tr>
          <tr><th scope="row">Previous month</th><td>1 hour</td></tr>
          <tr><th scope="row">Earlier months</th><td>48 hours</td></tr>
        </tbody>
      </table>
      <p>IndexedDB uses fingerprints of your account ID, plan ID and access token to keep saved data separate. The token itself stays in session storage. We verify your account and plan list on each new connection. We can reuse that check for 15 minutes and check again before adding missing months to a saved report.</p>
      <p>When your session expires or YNAB rejects your token, we stop using it. Downloads can remain in this browser. We discard outdated downloads when a check shows a changed or removed plan, or if YNAB denies access to a plan or confirms it is unavailable. The two-day limit applies to reuse. Expired records are removed at the next cache check or when you clear saved data.</p>
      <p><strong>Last updated</strong> shows when we loaded the plan details from YNAB. Individual months may be older. Open reports don’t refresh automatically. Choose <strong>Refresh</strong> to reload the plan details and all months needed for the current view.</p>
      <p><strong>Until you clear them.</strong> Conscious Spending Plan keeps your category mappings, calculation choices, manual adjustment amounts, date ranges, filters and display settings in local storage. Custom payee, category and group names are shared across tools and years for the same account and plan. Your browser saves them in local storage using category and group IDs and a fingerprint of the payee ID or, if missing, the payee name. These settings stay on this device after your session expires. Choose <strong>Disconnect</strong> or <strong>Clear saved data</strong> to remove them.</p>
      <p>The tools rely on your browser and device for protection. They do not add encryption to browser storage. If storage is limited, some changes may last only for this visit.</p>
    </>,
  },
  {
    id: "hosting", title: "Hosting and analytics",
    body: <>
      <p>Cloudflare Pages serves the site and receives ordinary web request details such as your IP address and the page you visit. Your browser may also send Cloudflare network failure reports with the requested site URL and connection timing. Your YNAB data and access token go directly between your browser and YNAB. We never send them to Cloudflare or any other third party.</p>
      <p>We don’t sell your data. The app uses no analytics scripts, ads, tracking pixels or app error reporting services.</p>
      <p>Before we access new types of data or change how we use your data, we’ll update this policy and ask you to authorize the tools again through YNAB.</p>
    </>,
  },
  {
    id: "downloads", title: "Sharing and downloads",
    body: <>
      <p>Your browser creates PNG and CSV files on your device. Check them before sharing. Payee names, group names, categories and custom labels can still reveal personal details, including numbers without a currency symbol.</p>
    </>,
  },
  {
    id: "deletion", title: "How to clear your data",
    body: <>
      <ul>
        <li><strong>While connected</strong>, choose <strong>Disconnect</strong> in any tool, then confirm <strong>Disconnect and clear data</strong>.</li>
        <li><strong>After your session ends</strong>, use <strong>Clear saved data</strong> on the <a href="/">homepage</a>.</li>
      </ul>
      <p>This clears downloaded data and settings for all tools in this browser, including CSP mappings, adjustments and shared display names. We keep a sign-out time in local storage so restored tabs can’t reuse an old session. It contains no account details and is removed at the next session check after two hours.</p>
      <p>You can also clear site data in your browser settings. Delete downloaded files and data on other devices or older sites separately.</p>
      <p>To revoke access at YNAB, open <ExtLink href="https://app.ynab.com/settings">YNAB Account Settings</ExtLink> and choose <strong>Authorized Applications</strong>.</p>
      <p>For privacy questions or help deleting data, email Ilya Chekalsky at <a href="mailto:ilya@chekalsky.com">ilya@chekalsky.com</a>. We keep no financial records on our servers.</p>
    </>,
  },
];

export function PrivacyPage() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(topics[0].id);
  useEffect(() => {
    const sections = topics.map(({ id }) => document.getElementById(id)!).reverse();
    const linked = () => sections.find(section => section.id === location.hash.slice(1));
    linked()?.scrollIntoView();
    function update() {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      const target = linked();
      if (bottom) {
        setCurrent(target && target.getBoundingClientRect().top >= 23 ? target.id : sections[0].id);
      } else {
        setCurrent(sections.find(section => section.getBoundingClientRect().top <= 48)?.id ?? topics[0].id);
      }
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("hashchange", update);
    };
  }, []);
  return (
    <PublicPage>
      <main id="content">
        <div className="policy-intro">
          <div>
            <h1>Privacy</h1>
            <p>{privacyIntro}</p>
            <small>Last updated <time dateTime={privacyDate}>{new Date(privacyDate).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" })}</time></small>
          </div>
          <div className="policy-art" aria-hidden="true">
            <i /><i /><Shield /><i /><i />
          </div>
        </div>
        <div className="policy-layout">
          <nav aria-label="On this page">
            <strong>On this page</strong>
            <button aria-expanded={open} aria-controls="topics" onClick={() => setOpen(!open)}>
              On this page <span aria-hidden="true">{open ? "−" : "+"}</span>
            </button>
            <div id="topics">
              {topics.map(({ id, title }) => (
                <a key={id} href={`#${id}`} aria-current={current === id ? "location" : undefined}>{title}</a>
              ))}
            </div>
          </nav>
          <article>
            {topics.map(({ id, title, body }) => (
              <section key={id} id={id}>
                <h2>{title}</h2>
                {body}
              </section>
            ))}
          </article>
        </div>
      </main>
    </PublicPage>
  );
}

export function BootError({ retry }: { retry: () => void }) {
  return <PublicPage>
    <main id="content">
      <h1>Couldn’t load the connection settings</h1>
      <button className="action primary" onClick={retry}>Retry</button>
    </main>
  </PublicPage>;
}

export function NotFoundPage() {
  return <PublicPage>
    <main id="content" className="missing-page">
      <p>404</p>
      <h1 className="home-title">Page not found</h1>
      <p>Choose a tool to continue or <a href="/">return to the homepage</a>.</p>
      <ul>{toolIds.map(id => <li key={id}><a href={"/" + id}>{tools[id].name}</a></li>)}</ul>
    </main>
  </PublicPage>;
}
