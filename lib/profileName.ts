import { supabase } from '@/lib/supabase';

/** The part of an email before @. This is never a public name. */
export function emailLocalPart(email?: string | null): string {
  const local = (email ?? '').split('@')[0]?.trim() ?? '';
  return local;
}

export function isEmailDerivedName(name: string | null | undefined, email?: string | null): boolean {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return true;
  if (trimmed.includes('@')) return true;
  const local = emailLocalPart(email);
  return !!local && trimmed.toLowerCase() === local.toLowerCase();
}

/** A name safe to show for the signed-in person. Empty when only an email prefix exists. */
export function ownDisplayName(name: string | null | undefined, email?: string | null): string {
  const trimmed = (name ?? '').trim();
  return isEmailDerivedName(trimmed, email) ? '' : trimmed.slice(0, 40);
}

/** Name stored for other people. Never the email prefix. */
export function nameForNewProfile(user: { email?: string | null; user_metadata?: Record<string, unknown> | null }): string {
  const meta = user.user_metadata?.full_name;
  const real = ownDisplayName(typeof meta === 'string' ? meta : '', user.email);
  return real || 'Member';
}

export function validateDisplayName(name: string, email?: string | null): string {
  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (trimmed.length < 1) throw new Error('Add a first name so people know who you are.');
  if (isEmailDerivedName(trimmed, email)) throw new Error('Choose a name that is not your email address.');
  return trimmed;
}

export async function saveDisplayName(name: string): Promise<string> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw userError ?? new Error('Sign in first.');
  const trimmed = validateDisplayName(name, user.email);
  const { error } = await supabase.auth.updateUser({
    data: { ...(user.user_metadata ?? {}), full_name: trimmed },
  });
  if (error) throw error;
  const existing = await supabase.from('profiles').select('id,display_name').eq('id', user.id).maybeSingle();
  if (existing.error && existing.error.code !== '42P01' && existing.error.code !== 'PGRST205') {
    // A missing Circle schema should not block saving the name on the account.
    if (!/profiles/i.test(existing.error.message)) throw existing.error;
  }
  if (existing.data) {
    const update = await supabase.from('profiles').update({ display_name: trimmed }).eq('id', user.id);
    if (update.error) console.warn('Name saved on the account. The public profile will update when Circle is available:', update.error.message);
  }
  return trimmed;
}

/** Replace this account's public name when it is still the email prefix. */
export async function repairOwnPublicName(user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> | null }): Promise<string> {
  const real = ownDisplayName(
    typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '',
    user.email,
  );
  const existing = await supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
  if (existing.error || !existing.data) return real;
  const current = typeof existing.data.display_name === 'string' ? existing.data.display_name : '';
  if (isEmailDerivedName(current, user.email)) {
    await supabase.from('profiles').update({ display_name: real || 'Member' }).eq('id', user.id);
  }
  return real;
}
