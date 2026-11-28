/** Lightweight UI for ordinary or sensitive checklists.
 * No DB writes: completion always requires a separate explicit user action.
 */
export function checklistCounts(steps: readonly string[], completed: readonly string[]) {
  const uniqueSteps = [...new Set(steps.map(s => s.trim()).filter(Boolean))];
  const done = new Set(completed);
  const checked = uniqueSteps.filter(step => done.has(step)).length;
  return { total: uniqueSteps.length, checked, allChecked: uniqueSteps.length > 0 && checked === uniqueSteps.length };
}

export function mustConfirmFinish(steps: readonly string[], completed: readonly string[]): boolean {
  // One explicit FINISH button is enough after every step is checked;
  // an incomplete or empty list still requires a short confirmation dialog.
  return !checklistCounts(steps, completed).allChecked;
}

export function minimalChecklistPresentation(input: { quiet: boolean; timed: boolean; count: number }) {
  // Skip percentages, stage bars and reward messaging on small, untimed lists.
  return input.quiet || (!input.timed && input.count > 0 && input.count <= 6);
}
