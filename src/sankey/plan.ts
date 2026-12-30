import { reportCategories } from "../mapping";
import type { CachedCategory, CachedPlan } from "../types";
import { chartData, eligibleYears, type Group } from "./data";

function category(c: CachedCategory, activity: number) {
  return {
    id: c.id, name: c.name, category_group_id: c.groupId, category_group_name: c.groupName,
    hidden: c.hidden, internal: c.internal, deleted: c.deleted, activity,
  };
}

// Preserve the YNAB order, including categories missing from the current plan.
export function spending(plan: CachedPlan, now = new Date()) {
  const groups = new Map<string, Group>();
  const categories = reportCategories(plan.categories, plan.months);
  const known = new Map(categories.map(c => [c.id, c]));
  for (const c of categories) {
    const groupId = c.groupId || c.groupName;
    if (!groups.has(groupId)) groups.set(groupId, {
      id: groupId, name: c.groupName, internal: false, deleted: false, categories: [],
    });
    groups.get(groupId)!.categories.push(category(c, 0));
  }
  const months = plan.months.map(m => ({
    month: m.month,
    categories: Object.entries(m.amounts).flatMap(([id, value]) => {
      const row = known.get(id);
      return row ? [category(row, value.activity)] : [];
    }),
  }));
  return chartData({
    id: plan.planId, name: plan.planName, currency_format: plan.currency,
    first_month: plan.monthIds[0], last_month: plan.monthIds.at(-1)!,
  }, [...groups.values()], months, eligibleYears(months.map(m => m.month), now), now);
}
