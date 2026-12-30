import { useEffect, useState } from "react";
import "./spending-progress.css";

function monthCount(ready: number, total: number) {
  return `${ready} of ${total} ${total === 1 ? "month" : "months"} loaded`;
}

export type MonthProgress = { ids: string[]; ready: ReadonlySet<string> };

function groupByYear(progress?: MonthProgress) {
  const groups = new Map<string, boolean[]>();
  if (!progress) return [];
  for (const id of progress.ids) {
    const year = id.slice(0, 4);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year)!.push(progress.ready.has(id));
  }
  return Array.from(groups, ([year, months]) => ({ year, months }));
}

export function Loader({ label, progress, refreshing = false }: {
  label?: string;
  progress?: MonthProgress;
  refreshing?: boolean;
}) {
  // Avoid moving the saved chart for a quick check that finds no changes.
  const [visible, setVisible] = useState(!refreshing);
  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(timer);
  }, [refreshing]);
  if (refreshing && !visible) return null;

  const rows = groupByYear(progress).map(({ year, months }) => ({
    year,
    months,
    ready: months.filter(Boolean).length,
  }));
  const total = rows.reduce((sum, row) => sum + row.months.length, 0);
  const loaded = rows.reduce((sum, row) => sum + row.ready, 0);
  const percent = total ? Math.floor((loaded * 100) / total) : null;
  const title = label ?? (refreshing
    ? total ? "Updating saved view" : "Checking for changes"
    : "Loading spending data");
  const count = monthCount(loaded, total);

  return (
    <div className={refreshing ? "spending-progress" : "spending-progress initial"}>
      <div className="progress-summary">
        <svg
          className="progress-ring"
          viewBox="0 0 48 48"
          role="progressbar"
          aria-label={label ?? "Spending history"}
          aria-valuenow={total ? loaded : undefined}
          aria-valuemax={total || undefined}
          aria-valuetext={total ? count : undefined}
        >
          <circle cx="24" cy="24" r="22" />
          <circle
            className="progress-arc"
            cx="24" cy="24" r="22" pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - (percent ?? 25)}
          />
          {percent !== null && (
            <text x="24" y="24" dy=".35em" textAnchor="middle">{percent}%</text>
          )}
        </svg>
        <div>
          <div className="progress-title" role="status">{title}</div>
          {!label && <div className="progress-detail" aria-hidden={total > 0}>
            {total ? count : refreshing ? "Showing your saved view" : "Checking your plan…"}
          </div>}
        </div>
      </div>
      {total > 0 && (
        <ol
          className="progress-years"
          aria-label="Months loaded by year"
          style={{ maxWidth: rows.length * 184 }}
        >
          {rows.map(({ year, months, ready }) => (
            <li
              key={year}
              className={ready === months.length ? "complete" : ready ? "partial" : undefined}
            >
              <div className="progress-year">
                {year}
                <span className="sr-only"> {monthCount(ready, months.length)}</span>
                {ready === months.length ? (
                  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m3 8 3.25 3.25L13 4.5" />
                  </svg>
                ) : ready > 0 && (
                  <span aria-hidden="true">{ready}/{months.length}</span>
                )}
              </div>
              <div className="progress-months" aria-hidden="true">
                {months.map((done, i) => <span key={i} className={done ? "loaded" : undefined} />)}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
