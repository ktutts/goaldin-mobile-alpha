// GOALDIN_V43_PLUS_WEARABLE: One-time, user-selected wearable context.
// Volatile in-process memory only. No background polling, persistence, or auto-share.
export type WearableReading = {
  id: 'sleep' | 'rhr' | 'hrv';
  label: string;
  value: string;
  source: string;
  recordedAt: string | null;
};
export type PendingWearableCoach = { preparedAt: number; readings: WearableReading[] };
let pending: PendingWearableCoach | null = null;
const MAX_AGE_MS = 15 * 60 * 1000;
function clean(value: string, limit: number) {
  return value.replace(/[\x00-\x1F<>]/g, ' ').trim().slice(0, limit);
}
export function stageWearableCoach(readings: WearableReading[]): PendingWearableCoach {
  const unique = new Set<string>();
  const safe = readings.filter(r => {
    if (!['sleep','rhr','hrv'].includes(r.id) || unique.has(r.id) || !r.value.trim()) return false;
    unique.add(r.id); return true;
  }).slice(0,3).map(r => ({
    id:r.id, label:clean(r.label,60), value:clean(r.value,95),
    source:clean(r.source,100), recordedAt:r.recordedAt ? clean(r.recordedAt,90) : null,
  }));
  if (!safe.length) throw new Error('Select at least one available reading.');
  pending = { preparedAt:Date.now(), readings:safe };
  return pending;
}
export function peekWearableCoach(): PendingWearableCoach | null {
  if (pending && Date.now()-pending.preparedAt>MAX_AGE_MS) pending=null;
  return pending;
}
export function clearWearableCoach(): void { pending=null; }
export function wearableCoachContext(snapshot: PendingWearableCoach): string {
  if (!snapshot.readings.length) return '';
  return [
    'OPTIONAL CONNECTED HEALTH READINGS, provided for this single Coach reply with explicit user approval:',
    ...snapshot.readings.map(r => `${r.label}: ${r.value}; source: ${r.source || 'not available'}; recorded: ${r.recordedAt || 'not supplied'}.`),
    'Treat readings as estimates, not medical diagnoses. Sleep-session length or stage counts do not prove hours asleep; Android RMSSD and Apple Health SDNN are different HRV measures. Never infer training readiness from a single metric or stale data. Compare with the user\'s own reported energy, real Current Moves and stated experience. Offer ONE optional challenge if appropriate, OR a recovery-focused move; include a practical hydration, food or sleep idea when relevant. Do not prescribe excessive fluids, supplements or intense exercise. Do not invent references or assert a study proves an individual is ready. Ask if the person would like more detail. No goal edits without user approval.',
  ].join('\n');
}
