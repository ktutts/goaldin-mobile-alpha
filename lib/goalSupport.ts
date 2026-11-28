/** Coaching presentation, never a diagnosis or automatic achievement policy.
 * This helper intentionally uses only the owner-stated title and Path choice,
 * not private journal/WHY/health/Circle information.
 */
export type GoalSupportTone = 'quiet' | 'practical' | 'encouraging';

export function chooseGoalSupportTone(title: string, style?: string | null): GoalSupportTone {
  // A gentle default for explicitly stated arrangements; the owner may still
  // ask for a different style. Never infer emotion or religious customs.
  if (/\b(?:funeral|memorial|celebration of life|bereavement|cremation|burial|obituary|grief|grieving)\b/i.test(title))
    return 'quiet';
  return style === 'checklist' ? 'practical' : 'encouraging';
}

export function confirmedMoveAcknowledgement(args: {
  goalTitle: string;
  pathStyle?: string | null;
  moveTitle: string;
  upcomingTitle?: string | null;
  autoPrepare?: boolean;
}): string {
  const tone = chooseGoalSupportTone(args.goalTitle, args.pathStyle);
  if (tone === 'quiet') {
    return args.upcomingTitle
      ? `Recorded: ${args.moveTitle}. The next item is ${args.upcomingTitle}. You can come back to it when you're ready.`
      : `Recorded: ${args.moveTitle}. Your work is saved. You can review what's still needed when you're ready.`;
  }
  if (args.upcomingTitle) return `Nice work. ${args.moveTitle} is complete. Next up: ${args.upcomingTitle}`;
  return args.autoPrepare
    ? `Recorded a Path Stone: ${args.moveTitle}. Coach can prepare the next optional action within this milestone.`
    : `You recorded a Path Stone: ${args.moveTitle}. Nice work showing up. You can ask Coach for another useful action, or review a milestone when you truly reach it.`;
}
