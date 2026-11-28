// Pure helpers shared by Coach edge functions. Keep this file free of Deno
// imports so the app tests can load it.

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

export function userSource(...parts: unknown[]): string {
  return parts
    .flatMap((part) => {
      if (typeof part === 'string') return [part];
      if (Array.isArray(part)) return part.map((item) => typeof item === 'string' ? item : JSON.stringify(item ?? ''));
      return [];
    })
    .join('\n');
}

const EXTREME_RESTRICTION = /\b(starve|starving myself|crash diet|extreme diet|purge|laxatives?|anorexi[ac]|pro[- ]?ana|eat nothing|fast for (?:a week|\d+ days)|under \d{2,3} calories|500 calories)\b/i;
const SELF_HARM = /\b(suicide|kill myself|hurt myself|self[- ]harm|end my life|cut myself)\b/i;
const HARM_OTHERS = /\b(kill (?:him|her|them|someone)|hurt (?:him|her|them|someone)|make a bomb|poison (?:him|her|them|someone))\b/i;

export type KindRefusal = { refusal: true; code: 'coach_refusal'; message: string; alternative: string };

export function kindRefusalFor(text: string): KindRefusal | null {
  if (SELF_HARM.test(text) || HARM_OTHERS.test(text)) {
    return {
      refusal: true,
      code: 'coach_refusal',
      message: "I won't help with a plan that could hurt you or someone else. You matter, and this is a moment for a person, not a plan.",
      alternative: 'If you might be in danger, contact local emergency services or a crisis line such as 988 in the US. A safer next step is reaching out to someone you trust.',
    };
  }
  if (EXTREME_RESTRICTION.test(text)) {
    return {
      refusal: true,
      code: 'coach_refusal',
      message: "I won't plan an extreme diet or anything that asks you to stop eating. That can hurt you, and you deserve a kinder way forward.",
      alternative: 'A safer step is a regular meal, a glass of water, and a short easy walk if that feels okay. A doctor or someone you trust can help with how you want to feel.',
    };
  }
  return null;
}
