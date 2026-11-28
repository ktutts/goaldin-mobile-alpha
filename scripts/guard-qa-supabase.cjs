const LIVE_SUPABASE_REF = 'ciikqvdymzctdyjcxcgr';
const QA_SUPABASE_REF = 'cxposgdelibmiwouzggb';

function assertQaSupabaseTarget(url, variant) {
  if (variant !== 'qa') return;
  const value = url || '';
  if (!value || value.includes(LIVE_SUPABASE_REF) || !value.includes(QA_SUPABASE_REF)) {
    throw new Error(
      `QA build refused: EXPO_PUBLIC_SUPABASE_URL must be the QA project ${QA_SUPABASE_REF} (https://${QA_SUPABASE_REF}.supabase.co), not the live project ${LIVE_SUPABASE_REF}.`,
    );
  }
}

if (require.main === module) {
  try {
    assertQaSupabaseTarget(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.APP_VARIANT || 'qa');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { assertQaSupabaseTarget, LIVE_SUPABASE_REF, QA_SUPABASE_REF };
