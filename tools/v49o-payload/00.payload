// Select only goal context useful to the actual latest request. Never infer an
// event's time from the check-in label. Conservative matching is intentional.
type CheckinGoal = { title: string; scheduledTimes?: string[] };
const stop = new Set(['the','and','for','with','from','this','that','my','our','your','a','an','to','of','in','on','at','is','be','plan','planning','get','make','help','want','goal','goals','today','tomorrow','day','work','doing','start','finish','complete','family','more','better','improve']);
const sensitive = /\b(?:funeral|memorial|bereavement|grief|cremation|burial|obituary)\b/i;
const words = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(word => (word.length >= 3 || /^\d+k$/.test(word)) && !stop.has(word));
export function focusCheckinGoals<T extends CheckinGoal>(goals: T[], note: string, followUp: string): T[] {
  const cleanNote = note.split('\n').filter(line => !/^(?:Please suggest one practical thing to support my recovery tonight and one realistic way|Please suggest one practical way I could support better recovery and one realistic way|It is midday\. Recognize only actual recorded progress)/.test(line.trim())).join('\n');
  const latest = followUp.trim() || cleanNote.trim();
  const tokens = new Set(words(latest));
  const asksAgenda = /\b(?:my goals|my path|what(?: is|'s) (?:left|scheduled)|what do i have (?:left|planned)|what(?: is|'s) on my (?:schedule|agenda))\b/i.test(latest);
  return goals.filter(goal => {
    if (sensitive.test(goal.title)) return sensitive.test(latest) && words(goal.title).some(word => tokens.has(word));
    return words(goal.title).some(word => tokens.has(word)) || (asksAgenda && !!goal.scheduledTimes?.length);
  });
}
