import { lazy, Suspense, useState } from "react";
import { Dashboard } from "./Dashboard";
import { demoPlan } from "./demo";
import { parseConfig } from "./config";
import { Loader } from "./SpendingProgress";
import { PublicPage } from "./pages";
import { filterMonths } from "./range";
import { emptyOverrides } from "./storage";
import type { DateRange } from "./types";

import { ToolNav } from "./ToolNav";
import type { Tool } from "./oauth";
const Sankey = lazy(() => import("./sankey/Sankey"));

export function DemoPage({ tool = "csp" }: { tool?: Tool }) {
  const [plan] = useState(() => demoPlan());
  const [range, setRange] = useState<DateRange>({ id: "last_12" });
  const [overrides, setOverrides] = useState(emptyOverrides);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [reset, setReset] = useState(0);

  return (
    <PublicPage workspaceHeader={<>
      <ToolNav tool={tool} demo />
      <div className="demo-actions">
        <span>Demo · {plan.planName}</span>
        {tool === "csp" && <button className="reset-demo" onClick={() => {
          setRange({ id: "last_12" });
          setOverrides(emptyOverrides());
          setHideAmounts(false);
          setReset(reset + 1);
        }}>Reset demo</button>}
        <a className="back" href="/">All tools</a>
      </div>
    </>}>
      <div id="content">
        {tool === "sankey-yoy" ?
          <Suspense fallback={<Loader label="Loading Sankey Year over Year…" />}><Sankey plan={plan} demo /></Suspense>
          : <main className="demo">
        <Dashboard
          hideAmounts={hideAmounts} onHideAmounts={setHideAmounts}
          key={reset} demo plan={plan} markers={parseConfig(null).markers}
          months={filterMonths(plan.months, range)} monthIds={plan.monthIds}
          range={range} onRange={setRange} overrides={overrides} onOverrides={setOverrides}
          rangeReady={true} rangeMessage={null} error={null} rateLimited={false}
        />
      </main>}
      </div>
    </PublicPage>
  );
}
