// Pure helpers for Coach copy. No Deno imports, so tests can load this file.
// V50 intent protection stays in intent-protection.ts. This file does not refuse requests.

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

/** Drop sentences that name a body part or condition the supplied context never mentioned. */
export function dropUnstatedHealth(text: string, source: string): string {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = sentences.filter((sentence) =>
    !UNSTATED_HEALTH.some((term) => mentions(sentence, term) && !mentions(source, term)));
  return kept.join(' ').trim();
}

export function polishCoachText(text: string, source: string): string {
  return dropUnstatedHealth(speakToYou(text), source);
}

/**
 * A short activity the person typed themselves, such as "QA TEST 20-minute walk".
 * Long coaching sentences are not titles.
 */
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

export function userSource(...parts: unknown[]): string {
  return parts
    .flatMap((part) => {
      if (typeof part === 'string') return [part];
      if (Array.isArray(part)) return part.map((item) => typeof item === 'string' ? item : '');
      return [];
    })
    .join('\n');
}

/** True only when the supplied context actually names a knee. Missing readiness is not a knee. */
export function kneeWasStated(source: string): boolean {
  return mentions(source, 'knee') || mentions(source, 'knees');
}
