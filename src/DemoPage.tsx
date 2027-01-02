import { lazy, Suspense, useState } from "react";
import { Dashboard } from "./Dashboard";
import { demoIncomePayees, demoPlan } from "./demo";
import { parseConfig } from "./config";
import { Loader } from "./SpendingProgress";
import { PublicPage } from "./pages";
import { filterMonths } from "./range";
import { PlanNamesProvider } from "./PlanNames";
import { emptyOverrides } from "./storage";
import type { DateRange } from "./types";

import { ToolNav } from "./ToolNav";
import type { Tool } from "./oauth";
import { restoreIncomeView, type Adjustments } from "./income/model";
const Income = lazy(() => import("./income/Income"));
const Sankey = lazy(() => import("./sankey/Sankey"));

export function DemoPage({ tool = "csp", change }: { tool?: Tool; change?: (tool: Tool) => void }) {
  const [plan] = useState(() => demoPlan());
  const [view, setView] = useState(() => restoreIncomeView(plan.monthIds));
  const [changes] = useState(() => new Map<number, Adjustments>());
  const [range, setRange] = useState<DateRange>({ id: "last_12" });
  const [overrides, setOverrides] = useState(emptyOverrides);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [reset, setReset] = useState(0);

  return (
    <PublicPage workspaceHeader={<>
      <ToolNav tool={tool} demo change={change} />
      <div className="demo-actions">
        <span>Demo · {plan.planName}</span>
        {tool !== "sankey-yoy" && <button className="reset-demo" onClick={() => {
          changes.clear();
          setView(restoreIncomeView(plan.monthIds));
          setRange({ id: "last_12" });
          setOverrides(emptyOverrides());
          setHideAmounts(false);
          setReset(reset + 1);
        }}>Reset demo</button>}
        <a className="back" href="/">All tools</a>
      </div>
    </>}>
      <div id="content">
        <PlanNamesProvider key={reset}>
          {tool === "income-breakdown" ?
            <Suspense fallback={<Loader label="Loading income breakdown…" />}>
              <Income key={view.year} plan={{ ...plan, incomePayees: demoIncomePayees(plan, view.year) }}
                view={view} onView={setView} demoChanges={changes} />
            </Suspense>
            : tool === "sankey-yoy" ?
            <Suspense fallback={<Loader label="Loading Sankey Year over Year…" />}><Sankey plan={plan} demo /></Suspense>
            : <main className="demo">
              <Dashboard
                hideAmounts={hideAmounts} onHideAmounts={setHideAmounts}
                demo plan={plan} markers={parseConfig(null).markers}
                months={filterMonths(plan.months, range)} monthIds={plan.monthIds}
                range={range} onRange={setRange} overrides={overrides} onOverrides={setOverrides}
                rangeReady={true} rangeMessage={null} error={null} rateLimited={false}
              />
            </main>}
        </PlanNamesProvider>
      </div>
    </PublicPage>
  );
}
