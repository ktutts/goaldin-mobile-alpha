// Daily Coach allowance. COACH_DAILY_LIMIT is the per-user cap (default 20).
// Set it to 0 to turn the cap off. The count lives in consume_coach_allowance,
// which only exists after the SQL migration is applied. Until then this logs
// and allows the request so a function deploy does not take the Coach down.

export type Allowance =
  | { ok: true }
  | { ok: false; status: number; body: Record<string, unknown> };

const NOT_INSTALLED = /PGRST202|could not find the function|schema cache/i;

export async function enforceCoachAllowance(req: Request): Promise<Allowance> {
  const raw = Deno.env.get('COACH_DAILY_LIMIT');
  const limit = raw == null || raw.trim() === '' ? 20 : Number(raw);
  if (!Number.isFinite(limit) || limit <= 0) return { ok: true };

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const authorization = req.headers.get('Authorization') ?? '';
  if (!supabaseUrl || !anonKey) {
    console.warn('Coach limit skipped: Supabase URL or key is missing in the function environment.');
    return { ok: true };
  }
  if (!authorization.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, body: { error: 'Sign in to use the Coach.', code: 'coach_auth' } };
  }

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_coach_allowance`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_limit: Math.floor(limit) }),
    });
    const payload = await response.json().catch(() => null);
    const encoded = JSON.stringify(payload ?? '');
    if (response.status === 404 || NOT_INSTALLED.test(encoded)) {
      console.warn('Coach daily limit is not installed. Apply supabase/20261128_display_names_and_coach_limits.sql.');
      return { ok: true };
    }
    if (!response.ok) {
      console.warn('Coach allowance check failed:', response.status, payload);
      return {
        ok: false,
        status: 503,
        body: { error: "The Coach could not check today's allowance. Please try again.", code: 'coach_limit_unavailable' },
      };
    }
    if (payload?.allowed === false) {
      return {
        ok: false,
        status: 429,
        body: {
          code: 'coach_limit',
          error: "You've used today's Coach requests. They reset tomorrow. Everything you've already planned is still here.",
          limit: payload.limit,
          used: payload.used,
        },
      };
    }
    return { ok: true };
  } catch (error) {
    console.warn('Coach allowance check error:', error);
    return {
      ok: false,
      status: 503,
      body: { error: "The Coach could not check today's allowance. Please try again.", code: 'coach_limit_unavailable' },
    };
  }
}

export function allowanceResponse(result: Extract<Allowance, { ok: false }>): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
}
