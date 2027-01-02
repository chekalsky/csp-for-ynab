import { useEffect, useState, type Ref } from "react";
import { ribbonPath } from "../sankey/flow";
import type { Branch, breakdown } from "./model";

type Node = { y: number; h: number; center: number };
const node = (y: number, h: number): Node => ({ y, h, center: y + h / 2 });

// Each terminal gets enough space for a two-line label. Only the ribbon
// thickness represents money, with one common scale across all columns.
function layout(items: Branch[], scale: number, detail: boolean, compact = false) {
  let height = 0;
  const rows = items.map(item => {
    const leaves = detail && item.children ? item.children : [item];
    const heading = compact && detail && item.children ? height + 24 : null;
    if (heading !== null) height += 48;
    const start = height;
    const terminals = leaves.map(leaf => {
      const h = leaf.amount * scale;
      const slot = Math.max(43, h + 12);
      const box = node(height + (slot - h) / 2, h);
      height += slot;
      return { ...leaf, box };
    });
    const h = item.amount * scale;
    return { ...item, terminals, heading, box: node((start + height - h) / 2, h) };
  });
  return { rows, height };
}

function labelFitter() {
  const ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  if (ctx) ctx.font = "600 15px system-ui, sans-serif";
  return (name: string, width: number) => {
    if (!ctx || ctx.measureText(name).width <= width) return name;
    let short = "";
    for (const { segment } of segments.segment(name)) {
      if (ctx.measureText(short + segment + "…").width > width) break;
      short += segment;
    }
    return short + "…";
  };
}

export function Diagram({ report, show, period, groupsOnly, svgRef }: {
  report: ReturnType<typeof breakdown>; show: (amount: number) => string;
  period: string; groupsOnly: boolean; svgRef: Ref<SVGSVGElement>;
}) {
  const [fit] = useState(labelFitter);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const resize = () => setCompact(media.matches);
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const detail = !groupsOnly && report.uses.some(u => u.children);
  const count = report.uses.reduce((n, item) => n + (detail ? item.children?.length ?? 1 : 1), 0);
  const thickness = Math.max(296, Math.max(report.sources.length, count) * 15);
  const scale = thickness / report.total;
  const left = layout(report.sources, scale, false);
  const right = layout(report.uses, scale, detail, compact);
  const height = Math.max(left.height, right.height, thickness + 68);
  const hub = node((height - thickness) / 2, thickness);
  const input = compact ? 122 : 190, center = compact ? 172 : detail ? 390 : 448;
  const group = compact ? 218 : 660, output = compact ? 268 : detail ? 919 : 760;
  const width = output + (compact ? 164 : 222);
  const bar = compact ? 6 : 10;
  const gutter = compact ? 9 : 16;
  function label(x: number, y: number, name: string, value: number, end = false, color = "#172b44") {
    const room = end ? x - (x > center ? center + 12 : 4) : width - x - 6;
    return <g textAnchor={end ? "end" : "start"} paintOrder="stroke" stroke="#fff" strokeWidth="4" strokeLinejoin="round">
      <text x={x} y={y - 3} fontSize="15" fontWeight="600" fill={color}>{fit(name, room)}</text>
      <text x={x} y={y + 15} fontSize="14" fill="#435972">{show(value)}</text>
    </g>;
  }
  function column({ rows, height: columnHeight }: ReturnType<typeof layout>, incoming: boolean) {
    const offset = (height - columnHeight) / 2;
    let cursor = hub.y;
    return rows.map(({ name, color, amount, box, terminals, children, heading }, i) => {
      const split = detail && !!children;
      const x = incoming ? input : detail ? group : output;
      const at = node(box.y + offset, box.h);
      const slice = node(cursor, box.h);
      cursor += box.h;
      let part = at.y;
      return <g key={i}>
        <title>{name} · {show(amount)}</title>
        <path fill={color} fillOpacity=".34" d={incoming
          ? ribbonPath(at, slice, x, center) : ribbonPath(slice, at, center, x)} />
        {detail && !split && !incoming
          ? <rect x={x - .5} y={at.y} width={output - x + .5} height={at.h} fill={color} fillOpacity=".34" />
          : null}
        <rect x={(split || incoming ? x : output) - bar / 2} y={at.y} width={bar} height={at.h} fill={color} />
        {split && terminals.map((leaf, j) => {
          const from = node(part, leaf.box.h);
          part += from.h;
          const to = node(leaf.box.y + offset, from.h);
          return <g key={j}>
            <title>{leaf.name} · {show(leaf.amount)}</title>
            <path fill={color} fillOpacity=".26" d={ribbonPath(from, to, x + bar / 2, output)} />
            <rect x={output - bar / 2} y={to.y} width={bar} height={to.h} fill={color} />
            {label(output + gutter, to.center, leaf.name, leaf.amount)}
          </g>;
        })}
        {heading !== null ? label(output + gutter, heading + offset, name, amount, false, color)
          : incoming || split ? label(x - gutter, at.center, name, amount, true)
          : label(output + gutter, at.center, name, amount)}
      </g>;
    });
  }
  return <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" width={width} height={height + 72}
    viewBox={`0 0 ${width} ${height + 72}`} role="img" aria-label={"Income breakdown · " + period}
    fill="#172b44" fontFamily="system-ui, sans-serif">
    <rect width="100%" height="100%" fill="white" />
    <g fontSize="14" fontWeight="600" fill="#53677e">
      <text x="12" y="24">{period}</text>
      {!compact && <text x={width - 14} y="24" textAnchor="end">Income breakdown</text>}
    </g>
    <g transform="translate(0 40)">
      {column(left, true)}
      {column(right, false)}
      <rect x={center - 6} y={hub.y} width="12" height={thickness} fill="#274464" />
      {!compact && <g textAnchor="middle" paintOrder="stroke" stroke="white" strokeWidth="4">
        <text x={center} y={hub.y - 11} fontSize="15" fontWeight="650">
          {report.total === report.income ? "Income" : "Total in"} · {show(report.total)}
        </text>
      </g>}
    </g>
    <text x={width - 14} y={height + 60} fill="#53677e" textAnchor="end" fontSize="12">tools-for-ynab.chekalsky.com</text>
  </svg>;
}
