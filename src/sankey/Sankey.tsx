import { useEffect, useRef } from "react";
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
  useEffect(() => {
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
    return mountDashboard(host, spending(plan), {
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
  }, [plan, settings, account, onPrivate, demo]);
  return <div className="sankey">
    <div className="layout">
      <div className="dashboard-content" ref={ref} />
    </div>
  </div>;
}
