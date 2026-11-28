const { assertQaSupabaseTarget } = require('./scripts/guard-qa-supabase.cjs');

/** Expo evaluates this during export and EAS builds. */
module.exports = ({ config }) => {
  assertQaSupabaseTarget(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.APP_VARIANT);
  if (process.env.APP_VARIANT === 'qa') {
    config.name = "GOAL'D IN QA";
    config.android = {
      ...(config.android || {}),
      package: 'com.mygoaldin.app.qa',
    };
  }
  return config;
};
