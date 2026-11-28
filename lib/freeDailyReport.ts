/**
 * GOALDIN_V41_EVENING_REPORT — private, self-reported daily context.
 * GOALDIN_V42_ALL_CHECKINS_COACH — time-aware Coach suggestions after explicit user tap.
 * No automatic wearable reads.
 * These qualitative answers stay device-local until a person explicitly asks Coach.
 */
export type SleepQuality = 'great' | 'okay' | 'poor' | null;
export type RecoveryFeeling = 'ready' | 'okay' | 'worn' | null;
export type FreeDailyReport = {
  sleep: SleepQuality;
  recovery: RecoveryFeeling;
  recoveryScore: string;
};

export const emptyFreeDailyReport = (): FreeDailyReport => ({
  sleep: null, recovery: null, recoveryScore: '',
});

export function isValidRecoveryScore(score: string): boolean {
  return score === '' || (/^\d{1,3}$/.test(score) && Number(score) >= 0 && Number(score) <= 100);
}

export function hasFreeDailyReport(report: FreeDailyReport): boolean {
  return report.sleep !== null || report.recovery !== null || report.recoveryScore.trim() !== '';
}

export function parseFreeDailyReport(raw: string | null): FreeDailyReport {
  if (!raw) return emptyFreeDailyReport();
  try {
    const item: any = JSON.parse(raw);
    if (!item || typeof item !== 'object') return emptyFreeDailyReport();
    const sleep: SleepQuality = ['great', 'okay', 'poor'].includes(item.sleep) ? item.sleep : null;
    const recovery: RecoveryFeeling = ['ready', 'okay', 'worn'].includes(item.recovery) ? item.recovery : null;
    const recoveryScore = typeof item.recoveryScore === 'string' && isValidRecoveryScore(item.recoveryScore)
      ? item.recoveryScore : '';
    return { sleep, recovery, recoveryScore };
  } catch { return emptyFreeDailyReport(); }
}

export function freeReportCoachContext(report: FreeDailyReport): string {
  const parts: string[] = [];
  if (report.sleep) {
    parts.push(`Sleep (self-reported): ${{ great:'great', okay:'okay', poor:'not great' }[report.sleep]}`);
  }
  if (report.recovery) {
    parts.push(`Physical recovery (self-reported): ${{ ready:'ready', okay:'a little tired but okay', worn:'worn down' }[report.recovery]}`);
  }
  if (report.recoveryScore && isValidRecoveryScore(report.recoveryScore)) {
    parts.push(`Wearable recovery score (manually entered, not verified): ${Number(report.recoveryScore)} out of 100`);
  }
  return parts.join('; ');
}

/** Exactly what is disclosed and sent when the person chooses Ask Coach. */
export function composeDailyCoachNote(note: string, report: FreeDailyReport, moment: 'today' | 'midday' | 'evening' = 'today'): string {
  const personal = note.trim();
  const reportText = freeReportCoachContext(report);
  // A written update is the conversation, not a recovery questionnaire.
  const request = personal
    ? 'Respond to my written update first. My optional report is background only. Offer an action only when useful; do not change my goals.'
    : moment === 'evening'
    ? 'Respond to my actual update. If relevant, suggest practical support for recovery tonight or tomorrow. Only discuss my goals or Current Moves tomorrow when relevant to what I have asked; do not force an additional task. Ask before changing plans, and do not treat wearable scores as a medical diagnosis.'
    : moment === 'midday'
    ? 'It is midday (the time of this check-in, not necessarily when my reported activities happened). Recognize only actual recorded progress, without assuming no log means no effort. Respond to my actual update first. If relevant, suggest a practical way to recover or restore energy during the remainder of today. Mention a goal or Current Move only when it directly fits my request. Never invent wearable data or change plans automatically.'
    : 'Respond to my actual update. If useful, suggest how to support better recovery or make the most of my energy. Only discuss my goals or Current Moves today when relevant; do not force a goal-related action. Give me options; do not change my schedule, workouts, or goals automatically. Do not treat a wearable score as a medical diagnosis.';
  return [personal, ...(reportText ? [`Today's optional daily report: ${reportText}.`] : []), request]
    .filter(Boolean).join('\n');
}

export function freeDailyReportStorageKey(userId: string, date: string): string {
  return `goaldin-free-daily-report-${userId}-${date}`;
}
