import { formatPct } from "./format";
import { useMemo, useState } from "react";

export type Series = {
  id: string;
  name: string;
  color: string;
  data: number[];
};

type TipLine = { color: string; text: string };
type Tooltip = { x: number; y: number; label: string; lines: TipLine[] };

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.floor(Math.log10(value));
  const frac = value / 10 ** exp;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return nice * 10 ** exp;
}

function formatAxis(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}m`;
  if (abs >= 1000) return `${Math.round(n / 1000)}k`;
  return String(Math.round(n));
}

type PctMark = {
  id: string;
  pct: number;
  x: number;
  y: number;
};

function mixPctMarks(
  parts: { id: string; raw: number }[],
  total: number,
  yOf: (value: number) => number,
  midX: number,
  barW: number,
): PctMark[] {
  const marks: PctMark[] = [];
  let positive = 0, negative = 0;
  for (const p of parts) {
    const share = total <= 0 ? 0 : p.raw / total;
    const acc = share < 0 ? negative : positive;
    const y1 = yOf(acc + share);
    const y2 = yOf(acc);
    if (share < 0) negative += share; else positive += share;
    const h = Math.abs(y2 - y1);
    const pct = Math.round(share * 100);
    if (pct === 0 || h < 14 || barW < 16) continue;
    marks.push({ id: p.id, pct, x: midX, y: (y1 + y2) / 2 });
  }
  return marks;
}

export function StackedBars(props: {
  labels: string[];
  series: Series[];
  formatValue: (milliOrUnits: number) => string;
  height?: number;
  normalized?: boolean;
  reference?: { value: number; label: string };
  valuesAreMilliunits?: boolean;
}) {
  const {
    labels,
    series,
    formatValue,
    height = 280,
    normalized = false,
    reference,
    valuesAreMilliunits = true,
  } = props;
  const [tip, setTip] = useState<Tooltip | null>(null);
  const width = 720;
  const pad = { l: 44, r: 12, t: 16, b: 36 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const n = labels.length || 1;
  const gap = innerW / n;
  const dense = gap < 30;
  const barW = dense ? Math.max(1.2, gap * 0.9) : Math.min(36, gap * 0.62);
  const tickEvery = Math.max(1, Math.ceil(50 / gap));

  const units = (v: number) => (valuesAreMilliunits ? v / 1000 : v);

  const stacks = useMemo(() => {
    return labels.map((_, i) => {
      const parts = series.map((s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        raw: s.data[i] ?? 0,
      }));
      const total = parts.reduce((sum, p) => sum + p.raw, 0);
      return { parts, total };
    });
  }, [labels, series]);

  if (labels.length === 0) return null;
  const scale = (raw: number, total: number) =>
    normalized ? (total > 0 ? raw / total : 0) : units(raw);
  const limits = stacks.map(({ parts, total }) => {
    const min = parts.reduce((sum, p) => sum + Math.min(0, scale(p.raw, total)), 0);
    return { min, max: scale(total, total) - min };
  });
  const min = Math.min(0, ...limits.map(l => l.min));
  const max = normalized ? Math.max(1, ...limits.map(l => l.max))
    : niceMax(Math.max(units(reference?.value ?? 0), ...limits.map(l => l.max)));
  const y = (v: number) => pad.t + innerH * (max - v) / (max - min);
  const ticks = min < 0 ? [min, 0, max] : [0, max / 2, max];

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Monthly bucket shares. Values are in the monthly table below."
        className="chart"
        onMouseLeave={() => setTip(null)}
      >
        {ticks.map((t) => {
          const yy = y(t);
          const label = normalized ? `${Math.round(t * 100)}%` : formatAxis(t);
          return (
            <g key={t}>
              <line
                x1={pad.l}
                x2={width - pad.r}
                y1={yy}
                y2={yy}
                className="chart-grid"
              />
              <text x={pad.l - 8} y={yy + 3} className="chart-axis" textAnchor="end">
                {label}
              </text>
            </g>
          );
        })}
        {reference && !normalized && (
          <g>
            <line
              x1={pad.l}
              x2={width - pad.r}
              y1={y(units(reference.value))}
              y2={y(units(reference.value))}
              className="chart-ref"
            />
            <text
              x={width - pad.r}
              y={y(units(reference.value)) - 4}
              className="chart-ref-label"
              textAnchor="end"
            >
              {reference.label}
            </text>
          </g>
        )}
        {stacks.map((stack, i) => {
          const colX = pad.l + gap * i;
          const x = colX + (gap - barW) / 2;
          let positive = 0, negative = 0;
          const total = stack.total;
          const lines = stack.parts
            .filter((q) => q.raw !== 0)
            .map((q) => {
              const pct = formatPct(q.raw, total);
              return {
                color: q.color,
                text: normalized
                  ? `${q.name} · ${formatValue(q.raw)} · ${pct}`
                  : `${q.name} · ${formatValue(q.raw)}`,
              };
            });
          const pctMarks =
            normalized && !dense
            ? mixPctMarks(stack.parts, total, y, x + barW / 2, barW)
            : [];
          return (
            <g key={labels[i]}>
              {stack.parts.map((p) => {
                const value = scale(p.raw, total);
                const acc = value < 0 ? negative : positive;
                const y1 = y(acc + value);
                const y2 = y(acc);
                if (value < 0) negative += value; else positive += value;
                const h = Math.abs(y2 - y1);
                return (
                  <rect
                    key={p.id}
                    x={x}
                    y={Math.min(y1, y2)}
                    width={barW}
                    height={h}
                    fill={p.color}
                    pointerEvents="none"
                  />
                );
              })}
              <rect
                x={colX}
                y={pad.t}
                width={gap}
                height={innerH}
                fill="transparent"
                onMouseEnter={(ev) => {
                  const svg = ev.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!svg) return;
                  const next = {
                    x: ((colX + gap / 2) / width) * svg.width,
                    y: (pad.t / height) * svg.height,
                    label: labels[i],
                    lines,
                  };
                  setTip((prev) => (prev?.label === next.label ? prev : next));
                }}
              />
              {pctMarks.map((m) => (
                <text
                  key={`pct-${m.id}`}
                  x={m.x}
                  y={m.y}
                  className="chart-bar-pct"
                  textAnchor="middle"
                  dominantBaseline="central"
                  pointerEvents="none"
                >
                  {m.pct}%
                </text>
              ))}
              {(!dense ||
                i === 0 ||
                i === n - 1 ||
                (i % tickEvery === 0 && i + tickEvery < n)) && (
                <text
                  x={x + barW / 2}
                  y={height - 10}
                  className="chart-tick"
                  textAnchor="middle"
                >
                  {labels[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {tip && <ChartTip tip={tip} />}
      <ChartLegend series={series} />
    </div>
  );
}

export type PieSlice = {
  id: string;
  name: string;
  color: string;
  value: number;
};

function polar(cx: number, cy: number, r: number, a: number) {
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
}

function donutPath(
  cx: number,
  cy: number,
  rOut: number,
  rIn: number,
  start: number,
  end: number,
) {
  const [x0, y0] = polar(cx, cy, rOut, start);
  const [x1, y1] = polar(cx, cy, rOut, end);
  const [x2, y2] = polar(cx, cy, rIn, end);
  const [x3, y3] = polar(cx, cy, rIn, start);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${x0} ${y0} A ${rOut} ${rOut} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${rIn} ${rIn} 0 ${large} 0 ${x3} ${y3} Z`;
}

export function PieChart(props: {
  slices: PieSlice[];
  formatValue: (v: number) => string;
  formatShare: (v: number, of: number) => string;
  center?: string;
  centerLabel?: string;
}) {
  const { slices, formatValue, formatShare, center, centerLabel } = props;
  const [tip, setTip] = useState<Tooltip | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  // A donut cannot represent a negative share. Use a zero-centered scale
  // with the same signed values and net denominator as the bucket list.
  if (slices.some(s => s.value < 0)) {
    const largest = Math.max(...slices.map(s => Math.abs(s.value)));
    return <div className="signed-mix">
      <strong>Net total · {formatValue(total)}</strong>
      {slices.filter(s => s.value !== 0).map(s => {
        const width = Math.abs(s.value) / largest * 50;
        return <div key={s.id}>
          <div className="signed-label"><span>{s.name}</span><span>{formatShare(s.value, total)}</span></div>
          <div className="signed-track" aria-hidden="true">
            <span style={{ background: s.color, width: width + "%", left: (s.value < 0 ? 50 - width : 50) + "%" }} />
          </div>
        </div>;
      })}
      <small>Negative amounts appear to the left of zero.</small>
    </div>;
  }
  const drawn = slices.filter((s) => s.value > 0);
  const cx = 100;
  const cy = 100;
  const rOut = 92;
  const rIn = 58;
  const tau = Math.PI * 2;
  const rMid = (rOut + rIn) / 2;
  let angle = -Math.PI / 2;
  const items = drawn.map((slice) => {
    const sweep = total === 0 ? 0 : (slice.value / total) * tau;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const [lx, ly] = polar(cx, cy, rMid, (start + end) / 2);
    return {
      slice,
      start,
      end,
      sweep,
      lx,
      ly,
      pct: Math.round((slice.value / total) * 100),
    };
  });
  const arcs =
    items.length === 0
      ? [
          <circle
            key="empty"
            cx={cx}
            cy={cy}
            r={rMid}
            fill="none"
            stroke="var(--line)"
            strokeWidth={rOut - rIn}
          />,
        ]
      : items.flatMap(({ slice, start, end, sweep }) => {
          const paths =
            sweep >= tau - 1e-6
              ? [
                  donutPath(cx, cy, rOut, rIn, start, start + Math.PI),
                  donutPath(cx, cy, rOut, rIn, start + Math.PI, start + tau),
                ]
              : [donutPath(cx, cy, rOut, rIn, start, end)];
          return paths.map((d, i) => (
            <path
              key={`${slice.id}-${i}`}
              d={d}
              fill={slice.color}
              onMouseMove={(ev) => {
                const rect = ev.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!rect) return;
                setTip({
                  x: ev.clientX - rect.left,
                  y: ev.clientY - rect.top,
                  label: slice.name,
                  lines: [
                    {
                      color: slice.color,
                      text: `${formatValue(slice.value)} · ${formatShare(slice.value, total)}`,
                    },
                  ],
                });
              }}
            />
          ));
        });
  const pctMarks = items
    .filter((item) => item.pct > 0 && item.sweep * rMid >= 14)
    .map((item) => (
      <text
        key={`pct-${item.slice.id}`}
        x={item.lx}
        y={item.ly}
        className="chart-bar-pct"
        textAnchor="middle"
        dominantBaseline="central"
        pointerEvents="none"
      >
        {item.pct}%
      </text>
    ));

  return (
    <div className="pie-wrap">
      <svg
        viewBox="0 0 200 200"
        className="chart pie"
        role="img"
        aria-label={slices
          .map(
            (s) =>
              `${s.name} ${formatValue(s.value)} ${formatShare(s.value, total)}`,
          )
          .join(". ")}
        onMouseLeave={() => setTip(null)}
      >
        {arcs}
        {pctMarks}
      </svg>
      {(center || centerLabel) && (
        <div className="pie-center">
          {center && <div className="stat-value">{center}</div>}
          {centerLabel && <div className="stat-label">{centerLabel}</div>}
        </div>
      )}
      {tip && <ChartTip tip={tip} />}
    </div>
  );
}

function ChartTip(props: { tip: Tooltip }) {
  const { tip } = props;
  return (
    <div className="chart-tip" style={{ left: tip.x, top: tip.y }}>
      <strong>{tip.label}</strong>
      {tip.lines.map((line) => (
        <div key={line.color + line.text} className="chart-tip-row">
          <i style={{ background: line.color }} aria-hidden />
          {line.text}
        </div>
      ))}
    </div>
  );
}

export function ChartLegend(props: { series: Series[] }) {
  return (
    <ul className="chart-legend">
      {props.series.map((s) => (
        <li key={s.id}>
          <i style={{ background: s.color }} aria-hidden />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

export function LineChart(props: {
  labels: string[];
  series: Series[];
  formatValue: (v: number) => string;
  formatTick?: (n: number) => string;
  height?: number;
}) {
  const { labels, series, formatValue, formatTick = formatAxis, height = 240 } = props;
  const [tip, setTip] = useState<Tooltip | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const width = 720;
  const pad = { l: 44, r: 12, t: 16, b: 36 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const n = Math.max(1, labels.length - 1);
  const gap = innerW / Math.max(1, labels.length);
  const tickEvery = Math.max(1, Math.ceil(56 / gap));
  if (!labels.length) return null;
  const values = series.flatMap(s => s.data.map(v => v / 1000));
  const max = niceMax(Math.max(0, ...values));
  const min = values.some(v => v < 0) ? -niceMax(-Math.min(...values)) : 0;
  const x = (i: number) => pad.l + (labels.length <= 1 ? innerW / 2 : (innerW * i) / n);
  const y = (milli: number) => pad.t + innerH * (max - milli / 1000) / (max - min);
  const showTick = (i: number) =>
    tickEvery === 1 ||
    i === 0 ||
    i === labels.length - 1 ||
    (i % tickEvery === 0 && i + tickEvery < labels.length);

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="chart"
        role="img"
        aria-label="Spending by month. Values are in the monthly table below."
        onMouseLeave={() => {
          setTip(null);
          setHover(null);
        }}
      >
        {(min < 0 ? [min, 0, max] : [0, max / 2, max]).map((t) => {
          const yy = y(t * 1000);
          return (
            <g key={t}>
              <line
                x1={pad.l}
                x2={width - pad.r}
                y1={yy}
                y2={yy}
                className="chart-grid"
              />
              <text x={pad.l - 8} y={yy + 3} className="chart-axis" textAnchor="end">
                {formatTick(t)}
              </text>
            </g>
          );
        })}
        {series.map((s) => {
          const pts = s.data.map((v, i) => `${x(i)},${y(v)}`).join(" ");
          const area = `${x(0)},${y(0)} ${pts} ${x(s.data.length - 1)},${y(0)}`;
          return (
            <g key={s.id}>
              <polygon points={area} fill={s.color} opacity={0.12} />
              <polyline
                points={pts}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          );
        })}
        {labels.map((label, i) => (
          <g key={`${label}-${i}`}>
            <rect
              x={x(i) - innerW / labels.length / 2}
              y={pad.t}
              width={innerW / labels.length}
              height={innerH}
              fill="transparent"
              onMouseEnter={(ev) => {
                const rect = ev.currentTarget.ownerSVGElement?.getBoundingClientRect();
                if (!rect) return;
                setHover(i);
                setTip({
                  x: (x(i) / width) * rect.width,
                  y: (pad.t / height) * rect.height,
                  label,
                  lines: series.map((s) => ({
                    color: s.color,
                    text: `${s.name} · ${formatValue(s.data[i] ?? 0)}`,
                  })),
                });
              }}
            />
            {showTick(i) && (
              <text x={x(i)} y={height - 10} className="chart-tick" textAnchor="middle">
                {label}
              </text>
            )}
          </g>
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={pad.t}
              y2={pad.t + innerH}
              className="chart-hover"
            />
            {series.map((s) => (
              <circle
                key={s.id}
                cx={x(hover)}
                cy={y(s.data[hover] ?? 0)}
                r={3.5}
                fill={s.color}
                stroke="var(--sheet)"
                strokeWidth={1.5}
              />
            ))}
          </g>
        )}
      </svg>
      {tip && <ChartTip tip={tip} />}
      <ChartLegend series={series} />
    </div>
  );
}
