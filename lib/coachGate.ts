import { supabase } from '@/lib/supabase';

export class CoachLimitError extends Error {
  constructor() {
    super("You've used today's Coach requests. They reset tomorrow. Everything you've already planned is still here.");
    this.name = 'CoachLimitError';
  }
}

export class CoachRefusalError extends Error {
  alternative: string;
  constructor(message: string, alternative: string) {
    super(message);
    this.name = 'CoachRefusalError';
    this.alternative = alternative;
  }
}

export function coachNoticeFromError(error: unknown): { title: string; body: string } | null {
  if (error instanceof CoachLimitError) {
    return { title: "That's enough Coach for today", body: error.message };
  }
  if (error instanceof CoachRefusalError) {
    const body = [error.message, error.alternative].filter(Boolean).join(' ');
    return { title: "Let's keep this safe", body };
  }
  return null;
}

const SAFETY_ERROR = /clarify the safe outcome|cannot help with|won't help with|will not help with|i can't help|i cannot help|harmful request/i;

async function readFunctionError(error: { message?: string; context?: { json?: () => Promise<unknown> } }): Promise<Record<string, unknown> | null> {
  try {
    const body = await error.context?.json?.();
    return body && typeof body === 'object' ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function refusalFrom(payload: Record<string, unknown> | null): CoachRefusalError | null {
  if (!payload) return null;
  if (payload.refusal === true || payload.code === 'coach_refusal') {
    return new CoachRefusalError(
      String(payload.message || "I won't help with a plan that could hurt you."),
      String(payload.alternative || 'A safer step is something gentle you can do today, or talking with a doctor or someone you trust.'),
    );
  }
  const text = typeof payload.error === 'string' ? payload.error : '';
  if (SAFETY_ERROR.test(text)) {
    return new CoachRefusalError(
      "I won't help with a plan that could hurt you. You deserve a kinder way forward.",
      'A safer step is a regular meal, some water, and an easy walk if that feels okay — or talking with a doctor or someone you trust.',
    );
  }
  return null;
}

/** Calls a Coach edge function and turns limit / safety responses into typed errors. */
export async function invokeCoach<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  const payload = data && typeof data === 'object' ? data as Record<string, unknown> : null;
  if (payload?.code === 'coach_limit') throw new CoachLimitError();
  const directRefusal = refusalFrom(payload);
  if (directRefusal) throw directRefusal;
  if (error) {
    const server = await readFunctionError(error);
    if (server?.code === 'coach_limit') throw new CoachLimitError();
    const refused = refusalFrom(server);
    if (refused) throw refused;
    const message = typeof server?.error === 'string' ? server.error : error.message;
    throw new Error(message || 'Coach is unavailable.');
  }
  return data as T;
}
