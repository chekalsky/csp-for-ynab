import { useRef, useState } from "react";
import { formatMoney, formatNumber, lastUpdatedLabel, monthFull, updateDetail } from "../format";
import { downloadPNG } from "../sankey/download";
import { privateLabel } from "../sankey/privacy";
import type { Settings } from "../session-cache";
import { tools } from "../tools";
import type { CachedPlan, IncomePayee } from "../types";
import { categoryLabels, ClearRenames, Rename, usePlanNames } from "../PlanNames";
import { Diagram } from "./Diagram";
import { annualCategories, breakdown, incomeYears, parseAmount, restoreAdjustments,
  type Adjustments, type Entry, type View } from "./model";
import "../sankey/dashboard.css";
import "./income.css";

const kinds = { income: "Income", expense: "Expense", deduction: "Payroll deduction" };

function EntryEditor({ entry, year, currency, save, close }: {
  entry?: Entry; year: number; currency: CachedPlan["currency"];
  save: (entry: Entry) => void; close: () => void;
}) {
  const [kind, setKind] = useState(entry?.kind ?? "income");
  const [error, setError] = useState("");
  return <dialog aria-labelledby="entry-heading" ref={el => { if (el && !el.open) el.showModal(); }} onCancel={close}>
    <form onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = String(fields.get("label")).trim();
      const amount = parseAmount(String(fields.get("amount")), currency);
      if (!name || !amount) return setError("Enter a name and a positive amount, for example " + formatNumber(12000, currency) + ".");
      save({ kind, name, amount });
      close();
    }}>
      <h2 id="entry-heading">{entry ? "Edit entry" : "Add an entry"} for {year}</h2>
      <label>Entry type<select value={kind} onChange={e => setKind(e.target.value as Entry["kind"])}>
        {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <p>{kind === "deduction"
        ? "Add the amount to both income and expenses. Use this for taxes or retirement contributions withheld before your paycheck reached YNAB."
        : "Include only " + (kind === "income" ? "income" : "expenses") + " missing from your YNAB totals."}</p>
      <label>Name<input name="label" required maxLength={80} defaultValue={entry?.name}
        placeholder={kind === "income" ? "Freelance work" : kind === "expense" ? "Property tax" : "Income tax"} /></label>
      <label>Annual amount ({currency.iso_code})<input name="amount" inputMode="decimal" required
        placeholder={formatNumber(12000, currency)}
        defaultValue={entry ? String(entry.amount / 1000).replace(".", currency.decimal_separator) : ""} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="actions"><button type="button" onClick={close}>Cancel</button>
        <button className="add-entry" type="submit">{entry ? "Save changes" : "Add entry"}</button></div>
    </form>
  </dialog>;
}

type FilterRow = ReturnType<typeof annualCategories>["categories"][number] & {
  original: string; originalGroup: string;
};

function Filters({ categories, payees, excluded, update }: {
  categories: FilterRow[]; payees?: (IncomePayee & { original: string })[];
  excluded: string[]; update: (ids: string[]) => void;
}) {
  const [query, search] = useState("");
  const off = new Set(excluded);
  const groups = new Map<string, typeof categories>();
  for (const c of categories) {
    if (!(c.groupName + " " + c.name).toLowerCase().includes(query.trim().toLowerCase())) continue;
    const key = c.groupId || c.groupName;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  function toggle(rows: typeof categories, checked: boolean) {
    for (const c of rows) {
      if (checked) off.delete(c.id);
      else off.add(c.id);
    }
    update([...off]);
  }
  return <aside className="sidebar" id="income-filters" aria-label="Income payees and category filters">
    <div className="sidebar-content">
      <ClearRenames />
      {payees && payees.length > 0 && <details className="payee-list" open>
        <summary>Payees</summary>
        {payees.map(p => <div key={p.id} className="filter-row">
          <span>{p.name}</span><Rename kind="payee" id={p.id} name={p.name} original={p.original} />
        </div>)}
      </details>}
      <div className="side-title"><div><h2>Categories</h2>
        <span className="selection-count">{categories.length - off.size} of {categories.length} included</span></div>
        <div className="quick"><button onClick={() => update([])}>All</button>
          <button onClick={() => update(categories.map(c => c.id))}>None</button></div>
      </div>
      <input type="search" className="search" placeholder="Find a group or category" aria-label="Find a group or category"
        value={query} onChange={e => search(e.target.value)} />
      {!groups.size && <p>No matching categories</p>}
      {[...groups].map(([key, rows]) => {
        const count = rows.filter(c => !off.has(c.id)).length;
        return <div key={key} className="filter-group">
          <div className="group-heading"><label><input type="checkbox" checked={count === rows.length}
            ref={el => { if (el) el.indeterminate = count > 0 && count < rows.length; }}
            onChange={e => toggle(rows, e.target.checked)} />{rows[0].groupName}</label>
            <Rename kind="group" id={key} name={rows[0].groupName} original={rows[0].originalGroup} /></div>
          <div className="children">{rows.map(c => <div key={c.id} className="filter-row"><label className="child">
            <input type="checkbox" checked={!off.has(c.id)} onChange={e => toggle([c], e.target.checked)} />
            {c.name}{c.hidden && " (hidden)"}</label><Rename kind="category" id={c.id} name={c.name} original={c.original} /></div>)}</div>
        </div>;
      })}
    </div>
  </aside>;
}

export default function Income({ plan, view, onView, settings, demoChanges }: {
  plan: CachedPlan; view: View; onView: (next: View) => void;
  settings?: Settings; demoChanges?: Map<number, Adjustments>;
}) {
  const { names } = usePlanNames();
  const { year, hidden, groupsOnly, showPayees } = view;
  const { months, categories } = annualCategories(plan, year);
  const key = "income-breakdown." + year;
  const [changes, setChanges] = useState(() => restoreAdjustments(
    demoChanges?.get(year) ?? settings?.read<Adjustments>(key) ?? null, new Set(categories.map(c => c.id))));
  const [editing, edit] = useState<number | null>(null);
  const [filters, setFilters] = useState(false);
  const [error, setError] = useState("");
  const svg = useRef<SVGSVGElement>(null);
  const { entries, excluded } = changes;
  function save(patch: Partial<Adjustments>) {
    const next = { ...changes, ...patch };
    setChanges(next);
    demoChanges?.set(year, next);
    settings?.write(key, next);
  }
  const clean = (name: string) => privateLabel(name, hidden) || "Unnamed";
  const rows = categories.map(c => ({ ...c, ...categoryLabels(c, names, hidden) }));
  const items = entries.map(e => ({ ...e, name: clean(e.name) }));
  const ynab = months.reduce((total, m) => total + m.income!, 0);
  const payees = showPayees ? plan.incomePayees?.map(p => ({
    ...p, original: clean(p.name), name: clean(names["payee:" + p.id] || p.name),
  })) : undefined;
  const report = breakdown(ynab, rows, { excluded, entries: items }, payees);
  const { income, expenses, net } = report;
  const pct = (n: number) => income > 0 ? formatNumber(100 * n / income, plan.currency, 1) + "%" : "—";
  const show = (n: number) => hidden ? pct(n) : formatMoney(n, plan.currency);
  const partial = months.length !== 12 || year === new Date().getUTCFullYear();
  const period = String(year) + (partial ? " · Partial · " + months.length + " of 12 months" : "") +
    (excluded.length ? " · Filtered" : "");
  function segment(label: string, field: "groupsOnly" | "hidden", names: [string, string]) {
    return <div className="segments" role="group" aria-label={label}>{names.map((name, i) =>
      <button key={name} aria-pressed={view[field] === !!i} className={view[field] === !!i ? "active" : ""}
        onClick={() => onView({ ...view, [field]: !!i })}>{name}</button>)}</div>;
  }
  return <div className="sankey income">
    <div className={filters ? "layout filters-open" : "layout"}>
      <Filters categories={rows} payees={payees}
        excluded={excluded} update={excluded => save({ excluded })} />
      <main className="main">
        <div className="report-heading">
          <h1>{tools["income-breakdown"].name}</h1>
          {!demoChanges && <time className="freshness" title={updateDetail}>{lastUpdatedLabel(new Date(plan.fetchedAt))}</time>}
          <button className="mobile-filter-toggle" aria-expanded={filters} aria-controls="income-filters"
            onClick={() => setFilters(!filters)}>Filters{excluded.length ? " (" + excluded.length + ")" : ""}</button>
        </div>
        <div className="chart-tools">
          <div className="chart-switches">
            <select aria-label="Calendar year" value={year} onChange={e => onView({ ...view, year: Number(e.target.value) })}>
              {incomeYears(plan.monthIds).map(y => <option key={y}>{y}</option>)}
            </select>
            {segment("Expense detail", "groupsOnly", ["Categories", "Groups"])}
            {segment("Value display", "hidden", ["Amounts", "Percentages"])}
          </div>
          <label className="payee-toggle">
            <input type="checkbox" checked={showPayees} onChange={event => onView({ ...view, showPayees: event.target.checked })} />
            Show payees
          </label>
          <div className="income-actions">
            <button disabled={!report.total} onClick={async () => {
              const chart = svg.current;
              if (!chart) return;
              setError("");
              const data = new XMLSerializer().serializeToString(chart);
              try {
                await downloadPNG(data, "income-breakdown-" + year + ".png",
                  () => chart !== svg.current || data !== new XMLSerializer().serializeToString(chart));
              } catch { setError("Could not export the chart. Please retry."); }
            }}>Export PNG</button>
            <button className="add-entry" onClick={() => edit(entries.length)} disabled={hidden}>+ Add entry</button>
          </div>
        </div>
        {hidden && <p className="income-note">Shares use total income. {income <= 0 && "Shares are unavailable without positive income. "}Switch to Amounts to add or edit entries.</p>}
        {error && <p role="alert">{error}</p>}
        <dl className="income-totals" aria-live="polite">
          <div><dt>Income</dt><dd>{show(income)}</dd></div>
          <div><dt>Net expenses</dt><dd>{show(expenses)}</dd></div>
          <div><dt>{net < 0 ? "Net loss" : "Net gain"}</dt>
            <dd className={net < 0 ? "rise" : "fall"}>{show(Math.abs(net))}
              {!hidden && income > 0 && <small>{pct(Math.abs(net))}</small>}</dd></div>
        </dl>
        {showPayees && !payees && <p role="status" className="income-note">Couldn’t locate Ready to Assign. Showing combined YNAB income.</p>}
        {report.difference !== 0 && <p role="status" className="income-note">Payee totals differ from YNAB’s monthly income. The chart includes an income adjustment of {show(report.difference)}. See the annual breakdown for affected months.</p>}
        {items.length > 0 && <div className="custom-entries">{items.map((e, i) =>
          <div key={i}><span>{kinds[e.kind]} · <strong>{e.name}</strong></span><span>{show(e.amount)}</span>
            <button disabled={hidden} onClick={() => edit(i)} aria-label={"Edit " + e.name}>Edit</button>
            <button onClick={() => save({ entries: entries.filter((_, j) => i !== j) })} aria-label={"Remove " + e.name}>Remove</button>
          </div>)}</div>}
        {editing !== null && !hidden && <EntryEditor entry={entries[editing]} year={year} currency={plan.currency}
          close={() => edit(null)} save={e => {
            const next = entries.slice();
            next[editing] = e;
            save({ entries: next });
          }} />}
        {report.total > 0 ? <div className="income-chart" tabIndex={0} role="region" aria-label="Cash flow chart">
          <Diagram report={report} show={show} period={period} groupsOnly={groupsOnly} svgRef={svg} />
        </div> : <p className="empty">No income or spending to show for {year}. Include categories or add an entry.</p>}
        <p className="income-note">YNAB income includes Ready to Assign inflows. Refunds reduce expenses.
          {payees && " Check payee names before sharing."}
          {!entries.length && " To show taxes withheld from take-home pay, choose Add entry → Payroll deduction."}
          {excluded.length > 0 && " Net gain or loss reflects only the included categories."}{" "}
          <a href="/income-breakdown">How this works</a></p>
        <details className="data-details"><summary>Annual breakdown</summary>
          {payees && plan.incomeReconciliation?.map(({ month, excludedTransfers, difference }) =>
            <p className="income-note" key={month}>{monthFull(month)} · {excludedTransfers
              ? <>Excluded {show(excludedTransfers)} in outgoing transfers from the payee breakdown to match YNAB’s monthly income.</>
              : <>YNAB’s monthly income was {show(Math.abs(difference))} {difference > 0 ? "higher" : "lower"} than the payee total.</>}</p>)}
          <div className="table-wrap"><table>
            <thead><tr><th>Source or expense</th><th>Group</th><th>{hidden ? "Share of income" : "Amount"}</th></tr></thead>
            <tbody>
              {report.incomeRows.map((p, i) => <tr key={i}><td>{p.name}</td><td>Income</td><td>{show(p.amount)}</td></tr>)}
              {items.filter(e => e.kind !== "expense").map((e, i) => <tr key={i}><td>{e.name}</td><td>Income</td><td>{show(e.amount)}</td></tr>)}
              {rows.filter(c => c.amount && !excluded.includes(c.id)).map(c =>
                <tr key={c.id}><td>{c.name}</td><td>{c.groupName}</td><td>{show(c.amount)}</td></tr>)}
              {items.filter(e => e.kind !== "income").map((e, i) => <tr key={i}><td>{e.name}</td><td>{kinds[e.kind]}</td><td>{show(e.amount)}</td></tr>)}
            </tbody>
            <tfoot><tr><td>Income less expenses</td><td></td><td>{show(net)}</td></tr></tfoot>
          </table></div>
        </details>
      </main>
    </div>
  </div>;
}
