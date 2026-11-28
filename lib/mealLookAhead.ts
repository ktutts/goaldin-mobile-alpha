/** V49L: local, deterministic helpers. No AI, calendar, health or Circle access. */
export type ShareIngredient = { name: string; qty: string; cat: string };
export type ShareMeal = { id: string; day: number; time: string; title: string; ingredients: ShareIngredient[] };
export type SharePlan = { meals: ShareMeal[]; bought: Record<string, boolean>; onHand?: Record<string, boolean> };
const clean = (value: string) => String(value || '').replace(/[\r\n\t]+/g, ' ').trim();
const key = (value: string) => clean(value).toLowerCase();
export function compareMealWindow(available: number | null, estimated: number | null): 'unknown' | 'fits' | 'conflict' {
  if (available === null || estimated === null || !Number.isFinite(available) || !Number.isFinite(estimated) || available < 0 || estimated <= 0) return 'unknown';
  return estimated > available ? 'conflict' : 'fits';
}
/** Every quantity occurrence is retained. No conversion across incompatible units or guessed totals. */
export function grocerySnapshot(plan: SharePlan): string {
  const groups = new Map<string, {name: string; category: string; quantities: string[]}>();
  for (const meal of plan.meals) for (const item of meal.ingredients) {
    const name = clean(item.name), id = key(name);
    if (!id || plan.bought[id] || plan.onHand?.[id]) continue;
    const group = groups.get(id) || {name, category: clean(item.cat) || 'Other', quantities: []};
    group.quantities.push(clean(item.qty) || 'amount to confirm');
    groups.set(id, group);
  }
  const rows = [...groups.values()].sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name));
  if (!rows.length) return '';
  const lines = ["GOAL’D IN · Grocery list", 'Remaining items · plan snapshot, not a live list', 'Amounts listed per recipe use; check total package quantities.'];
  let previous = '';
  for (const row of rows) {
    if (row.category !== previous) { lines.push('',row.category.toUpperCase()); previous = row.category; }
    // Count exact duplicate quantities without discarding any use.
    const counts = new Map<string,number>();
    for (const qty of row.quantities) counts.set(qty,(counts.get(qty)||0)+1);
    lines.push(`☐ ${row.name} — ${[...counts].map(([qty,n])=>n===1?qty:`${n} × (${qty})`).join(' + ')}`);
  }
  return lines.join('\n');
}
export function mealDaySnapshot(meals: ShareMeal[], day: number, label: string): string {
  const rows = meals.filter(m=>m.day===day).sort((a,b)=>a.time.localeCompare(b.time));
  if (!rows.length) return '';
  return ["GOAL’D IN · Meal plan", `${clean(label)} · plan snapshot`, ...rows.map(m=>`${clean(m.time)} — ${clean(m.title)}`)].join('\n');
}
