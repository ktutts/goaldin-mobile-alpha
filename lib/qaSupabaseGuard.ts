/** Live Goal'D In project. A QA build must never open this database. */
export const LIVE_SUPABASE_REF = 'ciikqvdymzctdyjcxcgr';

/** Separate Goal'D In QA project (us-east-2). */
export const QA_SUPABASE_REF = 'cxposgdelibmiwouzggb';

/**
 * QA builds fail immediately when their Supabase URL is missing or is the live project.
 * Other build profiles may use the live project.
 */
export function assertQaSupabaseTarget(url: string | undefined, variant: string | undefined): void {
  if (variant !== 'qa') return;
  const value = url ?? '';
  if (!value || value.includes(LIVE_SUPABASE_REF)) {
    throw new Error(
      `QA build refused: EXPO_PUBLIC_SUPABASE_URL must be the QA project ${QA_SUPABASE_REF} (https://${QA_SUPABASE_REF}.supabase.co). It is missing or points at the live project ${LIVE_SUPABASE_REF}.`,
    );
  }
}
