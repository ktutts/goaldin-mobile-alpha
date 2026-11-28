/** Device-independent, UI-only classification. Not clinical zone advice. */
export type HeartRateTarget = { low: number; high: number; alert: number | null };
export type HeartRateZone = 'unavailable' | 'below' | 'within' | 'above' | 'high';
export const HR_ZONE_COLORS: Record<HeartRateZone,string> = {
  unavailable:'#8F969D', below:'#59ACF3', within:'#51CE9C',
  above:'#F2A14B', high:'#E8616A',
};
export const HR_ZONE_LABELS: Record<HeartRateZone,string> = {
  unavailable:'ZONE NOT AVAILABLE', below:'BELOW YOUR TARGET', within:'IN YOUR TARGET',
  above:'ABOVE YOUR TARGET', high:'ABOVE YOUR HIGH ALERT',
};
export function validateHeartRateTarget(low: number, high: number, alert: number | null): HeartRateTarget | null {
  if (!Number.isInteger(low) || !Number.isInteger(high) || low < 40 || high > 240 || high <= low + 4) return null;
  if (alert !== null && (!Number.isInteger(alert) || alert <= high + 4 || alert > 250)) return null;
  return {low,high,alert};
}
export function classifyHeartRate(bpm: number | null, target: HeartRateTarget | null): HeartRateZone {
  if (!target || bpm === null || !Number.isFinite(bpm) || bpm < 25 || bpm > 250) return 'unavailable';
  if (bpm < target.low) return 'below';
  if (target.alert !== null && bpm >= target.alert) return 'high';
  if (bpm > target.high) return 'above';
  return 'within';
}
