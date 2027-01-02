import {
  BUCKET_LABEL,
  CHART_BUCKETS,
  DEFAULT_METRIC,
  type BucketId,
  type ChartBucket,
  type Marker,
  type Metric,
  type PlanOverrides,
} from "./types";
import { type ResolvedCategory } from "./mapping";
import { ClearRenames, Rename } from "./PlanNames";

type Row = ResolvedCategory & { original: string; originalGroup: string };

const BUCKET_OPTIONS: BucketId[] = [
  "unmapped",
  "fixed",
  "investments",
  "savings",
  "guilt_free",
  "ignore",
];

export function Tagging(props: {
  demo?: boolean;
  categories: Row[];
  overrides: PlanOverrides;
  onChange: (next: PlanOverrides) => void;
  markers: Marker[];
}) {
  const { categories, overrides, onChange, markers } = props;
  const visible = categories.filter((c) => !c.deleted);
  const groups = new Map<string, { name: string; cats: Row[] }>();
  for (const cat of visible) {
    const key = cat.groupId || cat.groupName;
    const g = groups.get(key) ?? { name: cat.groupName, cats: [] };
    g.cats.push(cat);
    groups.set(key, g);
  }

  function setBucket(id: string, value: string) {
    const buckets = { ...overrides.buckets };
    if (value === "auto") delete buckets[id];
    else buckets[id] = value as BucketId;
    onChange({ ...overrides, buckets });
  }

  function setGroupBucket(groupId: string, cats: Row[], value: string) {
    const groupMap = { ...overrides.groups };
    const buckets = { ...overrides.buckets };
    for (const cat of cats) delete buckets[cat.id];
    if (value === "auto") delete groupMap[groupId];
    else groupMap[groupId] = value as BucketId;
    onChange({ ...overrides, groups: groupMap, buckets });
  }

  function setMetric(id: string, metric: Metric) {
    onChange({
      ...overrides,
      metrics: { ...overrides.metrics, [id]: metric },
    });
  }

  function bulkMetric(bucket: ChartBucket, metric: Metric) {
    const metrics = { ...overrides.metrics };
    for (const cat of visible) {
      if (cat.bucket === bucket) delete metrics[cat.id];
    }
    onChange({
      ...overrides,
      metrics,
      bucketMetrics: { ...overrides.bucketMetrics, [bucket]: metric },
    });
  }

  const unmapped = visible.filter((c) => c.bucket === "unmapped").length;

  return (
    <section className="panel" id="tagging">
      <header className="panel-head">
        <div>
          <h2>Map categories</h2>
          <p className="lede">
            You can also add a marker to a category name or note—or to a group
            name—to help the app assign the bucket automatically.{" "}
            {props.demo ? "Demo selections reset when you leave." : "Your choices are remembered locally, but markers can be handy for long-term use."}{" "}
            The app checks the category name and note before the YNAB group
            name. The first marker match wins. Display names you set with the pencil apply across tools and don’t affect mapping.
          </p>
        </div>
        {unmapped > 0 && (
          <span className="pill warn">
            {unmapped} need{unmapped === 1 ? "s" : ""} a bucket
          </span>
        )}
      </header>

      <div className="map-setup">
        <div>
          <h3 className="match-heading">Automatic mapping</h3>
          <table className="match-table">
            <thead>
              <tr>
                <th>Contains</th>
                <th>Bucket</th>
              </tr>
            </thead>
            <tbody>
              {markers.map((marker) => (
                <tr key={marker.bucket + marker.patterns.join()}>
                  <td>
                    {marker.patterns.map((pattern, i) => (
                      <span key={pattern}>
                        {i > 0 ? ", " : null}
                        <code>{pattern}</code>
                      </span>
                    ))}
                  </td>
                  <td>{BUCKET_LABEL[marker.bucket]}</td>
                </tr>
              ))}
              <tr>
                <td>Nothing above</td>
                <td>{BUCKET_LABEL.unmapped}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="match-heading">Assigned or Spent</h3>
          <p className="lede">
            Choose a calculation for each bucket. This resets the individual choices
            for categories shown in that bucket. You can override them below.
          </p>
          <div className="bulk-metrics">
            {CHART_BUCKETS.map((bucket) => {
              const metric =
                overrides.bucketMetrics[bucket] ?? DEFAULT_METRIC[bucket];
              return (
                <div key={bucket} className="bulk-row">
                  <span className={`swatch swatch-${bucket}`} />
                  <span>{BUCKET_LABEL[bucket]}</span>
                  <Segmented
                    label={BUCKET_LABEL[bucket]}
                    value={metric}
                    onChange={(v) => bulkMetric(bucket, v)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rename-heading">
        <h3 className="match-heading">Categories</h3>
        <ClearRenames />
      </div>

      {[...groups.entries()].map(([groupId, group]) => {
        const groupValue = overrides.groups[groupId] ?? "auto";
        const mixed = new Set(group.cats.map((c) => c.bucket)).size > 1;
        const sample = group.cats[0];
        const autoLabel = mixed
          ? "mixed"
          : sample
            ? BUCKET_LABEL[sample.inherited]
            : "Needs a bucket";
        return (
          <div key={groupId} className="group-block">
            <div className="group-head">
              <h4>{group.name} <Rename kind="group" id={groupId} name={group.name} original={sample.originalGroup} /></h4>
              <label className="group-bucket">
                <span className="sr-only">Bucket for group {group.name}</span>
                <select
                  value={groupValue}
                  onChange={(e) => setGroupBucket(groupId, group.cats, e.target.value)}
                >
                  <option value="auto">Whole group — {autoLabel}</option>
                  {BUCKET_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      Whole group — {BUCKET_LABEL[b]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <table className="cat-table">
              <colgroup>
                <col />
                <col className="col-bucket" />
                <col className="col-metric" />
              </colgroup>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Bucket</th>
                  <th>Metric</th>
                </tr>
              </thead>
              <tbody>
                {group.cats.map((cat) => (
                  <tr key={cat.id} className={cat.bucket === "unmapped" ? "needs" : ""}>
                    <td>
                      <div className={cat.hidden ? "cat-name is-hidden" : "cat-name"}>
                        {cat.name} <Rename kind="category" id={cat.id} name={cat.name} original={cat.original} />
                      </div>
                      <span className="muted">
                        {[
                          cat.hidden ? "Hidden" : null,
                          cat.source === "override"
                            ? "Override"
                            : cat.source === "group"
                              ? "Group"
                              : "Automatic",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </td>
                    <td>
                      <select
                        value={overrides.buckets[cat.id] ?? "auto"}
                        onChange={(e) => setBucket(cat.id, e.target.value)}
                        aria-label={`Bucket for ${cat.name}`}
                      >
                        <option value="auto">
                          Automatic — {BUCKET_LABEL[cat.inherited]}
                        </option>
                        {BUCKET_OPTIONS.map((b) => (
                          <option key={b} value={b}>
                            {BUCKET_LABEL[b]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {cat.bucket === "unmapped" ? (
                        <span className="muted">Map first</span>
                      ) : cat.bucket !== "ignore" ? (
                        <Segmented
                          label={cat.name}
                          value={cat.metric}
                          onChange={(v) => setMetric(cat.id, v)}
                        />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </section>
  );
}

function Segmented(props: { label: string; value: Metric; onChange: (v: Metric) => void }) {
  return (
    <div className="seg" role="group" aria-label={`Metric for ${props.label}`}>
      <button
        type="button"
        aria-pressed={props.value === "assigned"}
        className={props.value === "assigned" ? "on" : ""}
        onClick={() => props.onChange("assigned")}
      >
        Assigned
      </button>
      <button
        type="button"
        aria-pressed={props.value === "spent"}
        className={props.value === "spent" ? "on" : ""}
        onClick={() => props.onChange("spent")}
      >
        Spent
      </button>
    </div>
  );
}
