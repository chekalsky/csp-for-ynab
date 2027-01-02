import { usePlanNames } from "../PlanNames";
import { useLayoutEffect, useRef } from "react";
import { BUCKET_COLORS, BUCKET_LABEL, CHART_BUCKETS, type CachedPlan } from "../types";
import type { Settings } from "../session-cache";
import { lastUpdatedLabel, updateDetail } from "../format";
import { spending } from "./plan";
import { savedDisplay, type SavedView } from "./view";
import { mountDashboard } from "./dashboard.js";
import markup from "./dashboard.html?raw";
import "./dashboard.css";

const demoColors = new Map(CHART_BUCKETS.map(key => [BUCKET_LABEL[key], BUCKET_COLORS[key]]));

export default function Sankey({ plan, settings, account, onPrivate, demo = false }: {
  demo?: boolean; plan: CachedPlan; settings?: Settings; account?: Settings; onPrivate?: (value: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { names, edit, clear } = usePlanNames();
  const currentNames = useRef(names);
  const dashboard = useRef<ReturnType<typeof mountDashboard> | null>(null);
  useLayoutEffect(() => {
    currentNames.current = names;
    dashboard.current?.setNames(names);
  }, [names]);
  useLayoutEffect(() => {
    const host = ref.current!;
    host.innerHTML = markup;
    if (!demo) {
      const updated = new Date(plan.fetchedAt);
      const time = document.createElement("time");
      time.className = "freshness";
      time.dateTime = updated.toISOString();
      time.title = updateDetail;
      time.textContent = lastUpdatedLabel(updated);
      host.querySelector(".dashboard-title")!.after(time);
    }
    dashboard.current = mountDashboard(host, spending(plan), {
      names: currentNames.current, edit, clear,
      groupColors: demo ? demoColors : undefined,
      view: {
        level: demo && window.matchMedia("(max-width: 600px)").matches ? "groups" : "categories",
        ...settings?.read<SavedView>("sankey-yoy"),
        display: savedDisplay(settings, account),
      },
      save: (view: SavedView) => {
        settings?.write("sankey-yoy", view);
        onPrivate?.(view.display === "percent");
      },
    });
    return () => {
      dashboard.current?.destroy();
      dashboard.current = null;
    };
  }, [plan, settings, account, onPrivate, demo, edit, clear]);
  return <div className="sankey">
    <div className="layout">
      <div className="dashboard-content" ref={ref} />
    </div>
  </div>;
}
