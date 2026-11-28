// Pure device reminder classification. Unknown legacy items require explicit review.
export type ReviewKind = 'goal' | 'unidentified' | 'other';
export function reminderKind(data: Record<string, unknown> = {}, trigger?: unknown): ReviewKind {
 const channel = trigger && typeof trigger === 'object' && 'channelId' in trigger ? String(trigger.channelId || '') : '';
 if (data.goaldinTimer || data.timerId || data.actionId || data.milestoneId || data.kind || data.goaldinFeature || (data.source != null && data.source !== 'goal-schedule') || /timer|workout|checkin|check-in|water|nutrition|circle/i.test(channel)) return 'other';
 if (typeof data.goalId === 'string' && data.goalId || data.source === 'goal-schedule') return 'goal';
 if (Object.keys(data).length) return 'other';
 return 'unidentified';
}
export function describeReminderTrigger(trigger: unknown): string {
 if (!trigger || typeof trigger !== 'object') return 'Schedule details unavailable';
 const t = trigger as Record<string, unknown>;
 const hour = Number(t.hour), minute = Number(t.minute ?? 0);
 const time = t.hour != null && Number.isInteger(hour) && hour >= 0 && hour < 24 && Number.isInteger(minute) && minute >= 0 && minute < 60 ? `${hour % 12 || 12}:${String(minute).padStart(2,'0')} ${hour < 12 ? 'AM' : 'PM'}` : '';
 const day = ['','Sun','Mon','Tue','Wed','Thu','Fri','Sat'][Number(t.weekday)] || '';
 if (time) return [day || (t.type === 'daily' ? 'Daily' : t.repeats ? 'Repeating' : ''),time].filter(Boolean).join(' · ');
 if (typeof t.seconds === 'number') return `${t.seconds}s interval${t.repeats ? ' · repeating' : ''}`;
 return typeof t.type === 'string' ? `Schedule: ${t.type}` : 'Schedule details unavailable';
}
