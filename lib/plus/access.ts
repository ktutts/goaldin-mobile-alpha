import { supabase } from '@/lib/supabase';
import { NO_PLUS, type PlusAccess } from './entitlementPolicy';
export type PlusStatus = PlusAccess & { configured: boolean; checkedAt: string | null; error?: string };
export const PLUS_NOT_READY: PlusStatus = { ...NO_PLUS, configured: false, checkedAt: null };

/** Server checks the signed-in Supabase identity against RevenueCat; user IDs aren't accepted from the UI. */
export async function getVerifiedPlusStatus(): Promise<PlusStatus> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ...PLUS_NOT_READY, error: 'Sign in to check PLUS access.' };
  const { data, error } = await supabase.functions.invoke('plus-access', { body: {} });
  if (error || !data || typeof data !== 'object') return { ...PLUS_NOT_READY, error: 'Could not verify PLUS right now.' };
  if (data.configured !== true) return { ...PLUS_NOT_READY, error: 'RevenueCat verification is not configured yet.' };
  if (typeof data.active !== 'boolean' || !['none', 'complimentary', 'subscription'].includes(data.source))
    return { ...PLUS_NOT_READY, error: 'Unexpected access response.' };
  return {
    active: data.active,
    source: data.active ? data.source : 'none',
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null,
    configured: true,
    checkedAt: typeof data.checkedAt === 'string' ? data.checkedAt : null,
  };
}
