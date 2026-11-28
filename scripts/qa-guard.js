'use strict';

// The QA anon key is not committed. Set EXPO_PUBLIC_SUPABASE_ANON_KEY
// on the EAS "qa" environment. This script only blocks a qa-profile
// build whose Supabase URL contains the live project ref.

const LIVE_REF = 'ciikqvdymzctdyjcxcgr';
const profile = process.env.EAS_BUILD_PROFILE || '';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || '';

if (profile === 'qa' && url.includes(LIVE_REF)) {
  console.error(
    `qa-guard: refused QA build. EXPO_PUBLIC_SUPABASE_URL contains live ref ${LIVE_REF}.`,
  );
  process.exit(1);
}
