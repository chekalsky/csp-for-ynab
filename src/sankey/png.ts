import mark from "/favicon.svg?raw";
import { spendingChange, type AnnualItem } from "./comparison";
import { flowNodes, ribbonPath } from "./flow";
import { privateLabel } from "./privacy";

type Column = {
  year: number;
  index: number;
  partial: boolean;
  total: number;
  label: string;
};

type Chart = {
  columns: Column[];
  items: AnnualItem[];
  level: "categories" | "groups";
  sortBySize?: boolean;
  colors: Record<string, string>;
  currency: string | null;
  decimalSeparator: string;
  format: (item: AnnualItem, index: number) => string;
};

const font = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const ink = "#172b44", muted = "#52677e", blue = "#245dd0";
const domain = "tools-for-ynab.chekalsky.com";
const margin = 36;
const brand = "Tools for YNAB", suffix = "from Chekalsky";

function text(x: number, y: number, value: string, size: number, weight = 500, fill = ink, anchor = "start") {
  const escaped = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">${escaped}</text>`;
}

function header(width: number, categories: boolean, columns: Column[], wordmark: number) {
  const first = columns[0].year, last = columns.at(-1)!.year;
  const period = first === last ? first : last - first + 1 === columns.length
    ? `${first}–${last}` : `${columns.length} selected years`;
  const right = width - margin;
  return [
    text(margin, 48, categories ? "Spending by category" : "Spending by category group", 28, 700),
    text(margin, 75, `January–December  ·  ${period}`, 15, 500, muted),
    `<g transform="translate(${right - wordmark - 42} 25) scale(1.12)">${mark.replace("<svg ", '<svg width="32" height="32" ')}</g>`,
    `<text x="${right}" y="48" text-anchor="end" font-size="19" font-weight="700" fill="${ink}">${brand} <tspan fill="${muted}" font-size="15" font-weight="500">${suffix}</tspan></text>`,
    text(right, 74, domain, 14, 500, blue, "end"),
    `<path d="M${margin} 98H${right}" stroke="#dce3eb"/>`,
  ].join("");
}

function trend(
  columns: Column[], xs: number[], currency: string | null,
  changes: ReturnType<typeof spendingChange>[],
) {
  const baseline = columns.find((c) => !c.partial);
  const reference = currency ? `Selected spending in ${currency}`
    : !baseline ? "No complete year"
    : baseline.total > 0 ? `${baseline.year} = 100%` : "No positive baseline";
  const headingY = columns.length === 1 ? 134 : 154;
  const parts = [
    text(margin, headingY, "Annual total", 18, 650),
    text(margin, headingY + 24, reference, 14, 500, muted),
  ];
  if (columns.length === 1)
    return parts.join("") + text(xs[0], 150, columns[0].label, 22, 700, ink, "middle");

  const totals = columns.map((column) => column.total);
  const max = Math.max(...totals), min = Math.min(...totals);
  // Don't turn a tiny difference in annual totals into a steep slope.
  const range = Math.max(max - min, Math.abs(max) * 0.3, 1);
  const ys = totals.map((total) => 176 + 48 * ((max + min) / 2 - total) / range);
  changes.forEach((change, k) => {
    const color = change.cls === "rise" ? "#9c4c30" : change.cls === "fall" ? "#236c54" : muted;
    const partial = columns[k].partial || columns[k + 1].partial;
    const midX = (xs[k] + xs[k + 1]) / 2, midY = (ys[k] + ys[k + 1]) / 2;
    parts.push(
      `<path d="M${xs[k]} ${ys[k]}L${xs[k + 1]} ${ys[k + 1]}" fill="none" stroke="#79a8ff" stroke-width="2.5" ${partial ? 'stroke-dasharray="6 5"' : ""}/>`,
      text(midX, midY - 12, change.text, 14, 600, color, "middle"),
    );
  });
  columns.forEach(({ label, partial }, k) => {
    parts.push(
      text(xs[k], ys[k] - 16, label, 22, 700, ink, "middle"),
      `<circle cx="${xs[k]}" cy="${ys[k]}" r="5" stroke="${blue}" stroke-width="2.5" fill="${partial ? "white" : blue}"/>`,
    );
  });
  return parts.join("");
}

// Lay out the file from the selected data, independent of dashboard width,
// hover styles and the shortened labels used on small screens.
export function spendingSVG({ columns, items, level, sortBySize = false, colors, currency, decimalSeparator, format }: Chart) {
  const categories = level === "categories", single = columns.length === 1;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw Error("PNG export is unavailable in this browser.");
  const measure = (value: string, size: number, weight = 650) => {
    context.font = `${weight} ${size}px ${font}`;
    return Math.ceil(context.measureText(value).width);
  };
  const labels = items.map((item) => ({
    name: privateLabel(item.name, !currency),
    group: categories ? privateLabel(item.group, !currency) : "",
    color: colors[item.group],
    values: columns.map(({ index }) => format(item, index)),
  }));
  const legend = Math.min(320, Math.max(204, ...labels.map(({ name, group }) =>
    40 + Math.max(measure(name, 16), measure(group, 13)))));
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  const fit = (value: string, size: number, maxWidth = legend - 40) => {
    if (measure(value, size) <= maxWidth) return value;
    let short = "";
    for (const { segment } of segmenter.segment(value)) {
      if (measure(short + segment + "…", size) > maxWidth) break;
      short += segment;
    }
    return short + "…";
  };

  const nameWidth = sortBySize && !single
    ? Math.min(180, Math.max(...labels.map(({ name }) => measure(name, 13))))
    : 0;
  const valueSpace = 8 + Math.ceil(Math.max(nameWidth, ...labels.flatMap(({ values }) =>
    values.map((value) => measure(value, 15)))) / 2);
  const totalSpace = Math.ceil(Math.max(...columns.map(({ label }) => measure(label, 22, 700))) / 2);
  const inset = Math.max(76, totalSpace + 8, valueSpace);
  const changes = columns.slice(1).map(({ total }, k) => spendingChange(total, columns[k].total, true, true, decimalSeparator));
  const changeWidth = Math.max(60, ...changes.map(({ text }) => measure(text, 14)));
  const step = Math.max(200, 2 * valueSpace + 100, 2 * totalSpace + changeWidth + 32);
  const width = Math.max(920, 2 * (margin + inset) + legend + step * (columns.length - 1));
  const start = margin + legend + inset, end = width - margin - inset;
  const xs = columns.map((_, k) => single ? end : start + (end - start) * k / (columns.length - 1));

  const band = single ? 180 : 222;
  const gap = categories || sortBySize ? 54 : 40;
  const top = band + 44 + gap / 2 + 12;
  const space = single ? 0 : Math.min(260, 65 + items.length * 9);
  const nodes = flowNodes(items, columns.map((c) => c.index), top, gap, space, sortBySize);
  const height = top + gap * (items.length - 1) + space + gap / 2 + 24;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${font}" style="font-variant-numeric:tabular-nums">`,
    '<rect width="100%" height="100%" fill="white"/>',
    header(width, categories, columns, measure(brand + " ", 19, 700) + measure(suffix, 15, 500)),
    trend(columns, xs, currency, changes),
    `<rect x="${margin - 14}" y="${band}" width="${width - 2 * margin + 28}" height="44" rx="6" fill="#eff4fc"/>`,
    text(margin, band + 28, currency ? `Net spending (${currency})` : "Share of annual total", 15, 650),
  ];
  columns.forEach(({ year, partial }, k) => {
    parts.push(text(xs[k], band + 28, String(year), 16, 700, ink, "middle"));
    if (partial) parts.push(text(xs[k] + 30, band + 27, "Partial", 13, 600, "#855513"));
  });

  const largest = single ? Math.max(1, ...items.map((item) => item.values[columns[0].index])) : 0;
  labels.forEach(({ name, group, color, values }, j) => {
    const center = nodes[0][j].center;
    parts.push(
      `<rect x="${margin}" y="${center - 6}" width="12" height="12" rx="3" fill="${color}"/>`,
      text(margin + 24, center + (group ? -3 : 6), fit(name, 16), 16, 600),
    );
    if (group) parts.push(text(margin + 24, center + 16, fit(group, 13), 13, 450, muted));
    if (single) {
      const bar = (end - valueSpace - margin - legend) * Math.max(0, items[j].values[columns[0].index]) / largest;
      parts.push(`<rect x="${margin + legend}" y="${center - 6}" width="${bar}" height="12" rx="3" fill="${color}" opacity=".45"/>`);
    }
    values.forEach((value, k) => {
      const node = nodes[k][j];
      const left = xs[k] - valueSpace, right = xs[k] + valueSpace;
      if (k > 0) {
        const previous = nodes[k - 1][j];
        if (previous.h || node.h)
          parts.push(`<path fill="${color}" opacity=".3" d="${ribbonPath(previous, node, xs[k - 1] + valueSpace, left)}"/>`);
      }
      // Continue wide ribbons behind their values, leaving a clear label
      // column wherever a narrow ribbon would cut through the digits.
      if (k > 0 && k < values.length - 1 && node.h >= 24)
        parts.push(`<rect x="${left}" y="${node.y}" width="${valueSpace * 2}" height="${node.h}" fill="${color}" opacity=".3"/>`);
      if (node.h)
        parts.push(`<rect x="${k ? left - 5 : right}" y="${node.y}" width="5" height="${node.h}" rx="1" fill="${color}"/>`);
      if (sortBySize && k > 0) {
        parts.push(text(xs[k], node.center - 4, fit(name, 13, valueSpace * 2 - 12), 13, 500, ink, "middle"));
        parts.push(text(xs[k], node.center + 14, value, 15, 550, ink, "middle"));
      } else {
        parts.push(text(xs[k], node.center + 5, value, 15, 550, ink, "middle"));
      }
    });
  });
  return parts.join("") + "</svg>";
}
