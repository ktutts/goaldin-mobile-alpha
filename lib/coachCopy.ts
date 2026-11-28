/** User-facing Coach copy. Mirrors supabase/functions/shared/coachVoice.ts for the app. */

const UNSTATED_HEALTH = [
  'knee', 'knees', 'ankle', 'shoulder', 'hip', 'wrist', 'elbow',
  'asthma', 'diabetes', 'pregnant', 'pregnancy', 'arthritis', 'concussion', 'migraine',
];

export function speakToYou(text: string): string {
  return text
    .replace(/\bthe user's\b/gi, 'your')
    .replace(/\bthe user has\b/gi, 'you have')
    .replace(/\bthe user can\b/gi, 'you can')
    .replace(/\bthe user\b/gi, 'you')
    .replace(/\bthe person's\b/gi, 'your')
    .replace(/\bthe person has\b/gi, 'you have')
    .replace(/\bthe person can\b/gi, 'you can')
    .replace(/\bthe person\b/gi, 'you');
}

function mentions(text: string, term: string): boolean {
  return new RegExp(`\\b${term}\\b`, 'i').test(text);
}

export function dropUnstatedHealth(text: string, source: string): string {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = sentences.filter((sentence) =>
    !UNSTATED_HEALTH.some((term) => mentions(sentence, term) && !mentions(source, term)));
  return kept.join(' ').trim();
}

export function polishCoachText(text: string, source: string): string {
  return dropUnstatedHealth(speakToYou(text), source);
}

export function activityTitle(text: string): string | null {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 3 || trimmed.length > 80) return null;
  if (/[.!?]/.test(trimmed)) return null;
  if (/^(i |i'm |im |please |help |my knee|i feel)\b/i.test(trimmed)) return null;
  const words = trimmed.split(' ').length;
  if (words > 12) return null;
  if (!/\d|\b(walk|run|jog|stretch|workout|practice|session|minute|minutes)\b/i.test(trimmed) && words > 6) {
    return null;
  }
  return trimmed;
}

export function keepUsersActivityName(proposed: string, ...candidates: string[]): string {
  const named = candidates.map(activityTitle).find((item): item is string => !!item);
  if (!named) return proposed;
  if (proposed.toLowerCase().includes(named.toLowerCase())) return proposed;
  return named;
}

export function userSource(...parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => typeof part === 'string' && part.length > 0).join('\n');
}
