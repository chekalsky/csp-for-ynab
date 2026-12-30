import { Fragment, useState } from "react";
import { demoPlan } from "./demo";
import { spending } from "./sankey/plan";
import { annualItems } from "./sankey/comparison";
import { flowNodes, ribbonPath } from "./sankey/flow";
import { formatMoney } from "./format";

const categories = ["Utilities", "Retirement", "Eating out"];
const gap = 10;
const height = 184;

function series() {
  // Always compare three January–December periods, even early in the year.
  const now = new Date();
  const lastYear = now.getUTCFullYear() - (now.getUTCMonth() === 11 ? 0 : 1);
  const end = new Date(Date.UTC(lastYear, 11, 1));
  const plan = demoPlan(end);
  const { years, records } = spending(plan, now);
  const sample = records.filter(r => categories.includes(r.name)).map((r, id) => ({ ...r, id }));
  const items = annualItems(sample, years, new Set(sample.map(r => r.id)), "categories");
  const totals = years.map((_, i) => items.reduce((sum, item) => sum + item.values[i], 0));
  const columns = flowNodes(items, years.map((_, i) => i), 0, gap, height - gap * (items.length - 1), true);
  return { years, items, totals, columns, currency: plan.currency };
}

export function FlowPreview() {
  const [{ years, items, totals, columns, currency }] = useState(series);
  const money = (value: number) => formatMoney(value, currency, 0);
  return <section className="bucket-preview" aria-label="Fictional annual spending">
    <div className="flows" style={{ "--flow-height": height + "px" } as React.CSSProperties}>
      {years.map((year, i) => <Fragment key={year}>
        {i > 0 && <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {columns[i].map((node, j) => <path key={items[j].key}
            d={ribbonPath(columns[i-1][j], node, 0, 100)} />)}
        </svg>}
        <div className="flow-year">
          <div className="flow-total"><span>{year}</span><strong>{money(totals[i])}</strong></div>
          <div className="flow-nodes">
            {columns[i].map((node, j) => <div key={items[j].key} className="flow-node"
              style={{ top: node.y, height: node.h }}>
              <span>{items[j].name}</span>
              <strong>{money(items[j].values[i])}</strong>
            </div>)}
          </div>
        </div>
      </Fragment>)}
    </div>
  </section>;
}
