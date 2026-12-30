import { useState } from "react";
import { parseConfig } from "./config";
import { demoPlan } from "./demo";
import { formatMoney, formatPct, monthFull, monthLabel } from "./format";
import { resolveCategory } from "./mapping";
import { bucketsTotal, monthSeries } from "./metrics";
import { emptyOverrides } from "./storage";
import { BUCKET_LABEL, CHART_BUCKETS } from "./types";

function previewMonths() {
  const plan = demoPlan();
  const { markers } = parseConfig(null);
  const categories = plan.categories.map(c => resolveCategory(c, markers, emptyOverrides()));
  return monthSeries(plan.months.slice(-3), categories).map(({ month, buckets }) => {
    const total = bucketsTotal(buckets, CHART_BUCKETS);
    const money = (value: number) => formatMoney(value, plan.currency, 0);
    let offset = 0;
    const slices = CHART_BUCKETS.map(id => {
      const size = buckets[id] / total * 100;
      const slice = { id, size, offset, value: money(buckets[id]), share: formatPct(buckets[id], total) };
      offset += size;
      return slice;
    });
    return { month, total: money(total), slices };
  });
}

export function BucketPreview() {
  const [months] = useState(previewMonths);
  const [current, select] = useState(2);
  const { month, total, slices } = months[current];
  return (
    <section className="bucket-preview" aria-label="Fictional spending plan">
      <div className="preview-head">
        <div role="group" aria-label="Choose a month">
          {months.map(({ month }, index) => (
            <button key={month} onClick={() => select(index)} aria-pressed={index === current}
              aria-label={monthFull(month)}>{monthLabel(month, false)}</button>
          ))}
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div className="ring">
          <svg viewBox="0 0 160 160" aria-hidden="true">
            {slices.map(({ id, size, offset }) => (
              <circle key={id} className={id} cx="80" cy="80" r="70" fill="none"
                pathLength="100" strokeWidth="18" strokeDasharray={`${size - .55} 100`}
                strokeDashoffset={-offset} transform="rotate(-90 80 80)" />
            ))}
          </svg>
          <strong>{total}</strong>
          <time dateTime={month.slice(0, 7)} title={monthFull(month)}>
            {monthLabel(month, false)} {month.slice(0, 4)}
          </time>
        </div>
        <dl>
          {slices.map(({ id, value, share }) => (
            <div key={id}>
              <dt><i className={`swatch-${id}`} />{BUCKET_LABEL[id]}</dt>
              <dd>{value}</dd>
              <dd>{share}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
