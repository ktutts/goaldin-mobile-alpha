// GOALDIN_V52_TODAY_VISUAL: display existing private responses, never trigger coaching.
export type InsightKind = 'morning' | 'midday' | 'evening';
export type TodayInsight = { owner: string; day: string; kind: InsightKind; note: string; reply: string };
export function chooseTodayInsight(
  entries: Partial<Record<InsightKind, TodayInsight>>, owner: string | null, day: string,
  phase: InsightKind, notes: Record<InsightKind, string>,
): TodayInsight | null {
  if (!owner) return null;
  const order: InsightKind[] = ['morning', 'midday', 'evening'];
  for (const kind of order.slice(0, order.indexOf(phase) + 1).reverse()) {
    const entry = entries[kind];
    if (entry?.owner === owner && entry.day === day && entry.kind === kind &&
        entry.note === notes[kind].trim() && entry.reply.trim()) return entry;
  }
  return null;
}
