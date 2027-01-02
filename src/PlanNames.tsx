import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getPlanNames, planNamesKey, savePlanNames, type PlanNames } from "./storage";
import { privateLabel } from "./sankey/privacy";
import type { CachedCategory } from "./types";

type Target = { kind: "category" | "group" | "payee"; id: string; name: string; original: string };
const Names = createContext<{ names: PlanNames; edit: (target: Target) => void; clear: () => void }>({
  names: {}, edit: () => {}, clear: () => {},
});
export const usePlanNames = () => useContext(Names);

// Apply labels after bookkeeping and marker matching, preserving the original group key.
export function categoryLabels(c: CachedCategory, names: PlanNames, hidden: boolean) {
  const groupId = c.groupId || c.groupName;
  const clean = (name: string) => privateLabel(name, hidden) || "Unnamed";
  return {
    groupId, original: clean(c.name), originalGroup: clean(c.groupName),
    name: clean(names["category:" + c.id] || c.name),
    groupName: clean(names["group:" + groupId] || c.groupName),
  };
}

// Key the provider by the verified owner. Demos have no owner and never touch storage.
export function PlanNamesProvider({ owner, children }: { owner?: string; children: ReactNode }) {
  const [names, setNames] = useState<PlanNames>(() => owner ? getPlanNames(owner) : {});
  const [target, edit] = useState<Target>();
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    if (!owner) return;
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key === planNamesKey(owner)) {
        setNames(getPlanNames(owner));
        setUnsaved(false);
      }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [owner]);

  const save = useCallback((next: PlanNames) => {
    if (owner) setUnsaved(!savePlanNames(owner, next));
    setNames(next);
  }, [owner]);
  const clear = useCallback(() => {
    if (confirm("Restore all payee, category and group names across all tools and years for this plan?")) save({});
  }, [save]);
  function rename(value: string) {
    if (!target) return;
    const key = target.kind + ":" + target.id;
    const next = { ...names };
    if (value && value !== target.original) next[key] = value;
    else delete next[key];
    save(next);
    edit(undefined);
  }
  return <Names.Provider value={{ names, edit, clear }}>
    {unsaved && <p role="status">Browser storage is limited. Name changes may only last for this visit.</p>}
    {children}
    {target && <dialog className="rename-dialog" aria-labelledby="rename-title"
      ref={el => { if (el && !el.open) el.showModal(); }} onCancel={() => edit(undefined)}>
      <form onSubmit={event => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get("name")).trim();
        if (value === target.name) edit(undefined);
        else rename(value);
      }}>
        <h2 id="rename-title">{renameTitle(target.kind)}</h2>
        <p>YNAB name · {target.original}</p>
        <label>Display name<input name="name" defaultValue={target.name} maxLength={100}
          onFocus={e => e.currentTarget.select()} required pattern=".*\S.*" /></label>
        <p>{owner
          ? "This name applies across all tools and years for this plan. It stays in this browser until cleared. Your YNAB plan stays unchanged."
          : "This name applies across demo tools until you reset or leave the demo."}</p>
        <div className="actions">
          {names[target.kind + ":" + target.id] && <button className="action" type="button" onClick={() => rename("")}>Restore name</button>}
          <button className="action" type="button" onClick={() => edit(undefined)}>Cancel</button>
          <button className="action primary" type="submit">Save name</button>
        </div>
      </form>
    </dialog>}
  </Names.Provider>;
}

export function renameTitle(kind: Target["kind"]) {
  return "Rename " + (kind === "group" ? "category group" : kind);
}

export function Rename(target: Target) {
  const { edit } = usePlanNames();
  const title = renameTitle(target.kind);
  return <button type="button" className="rename" aria-label={title + " " + target.name}
    title={title} onClick={() => edit(target)} />;
}

export function ClearRenames() {
  const { names, clear } = usePlanNames();
  return Object.keys(names).length ? <button className="clear-names" onClick={clear}>Clear all renames</button> : null;
}
