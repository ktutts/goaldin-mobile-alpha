const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const guard = require('../scripts/guard-qa-supabase.cjs');

const live = 'https://ciikqvdymzctdyjcxcgr.supabase.co';
const qa = 'https://cxposgdelibmiwouzggb.supabase.co';
assert.throws(() => guard.assertQaSupabaseTarget(live, 'qa'), /ciikqvdymzctdyjcxcgr/);
assert.throws(() => guard.assertQaSupabaseTarget('', 'qa'), /QA build refused/);
assert.doesNotThrow(() => guard.assertQaSupabaseTarget(qa, 'qa'));
assert.doesNotThrow(() => guard.assertQaSupabaseTarget(live, 'production'));

const refused = spawnSync(process.execPath, ['scripts/guard-qa-supabase.cjs'], {
  env: { ...process.env, APP_VARIANT: 'qa', EXPO_PUBLIC_SUPABASE_URL: live },
  encoding: 'utf8',
});
assert.notEqual(refused.status, 0);
assert.match(refused.stderr, /ciikqvdymzctdyjcxcgr/);

const allowed = spawnSync(process.execPath, ['scripts/guard-qa-supabase.cjs'], {
  env: { ...process.env, APP_VARIANT: 'qa', EXPO_PUBLIC_SUPABASE_URL: qa },
  encoding: 'utf8',
});
assert.equal(allowed.status, 0);

delete process.env.APP_VARIANT;
const config = require('../app.config.js');
const qaConfig = config({ config: { name: "GOAL'D IN", android: { package: 'com.mygoaldin.app' } } });
process.env.APP_VARIANT = 'qa';
process.env.EXPO_PUBLIC_SUPABASE_URL = qa;
const renamed = config({ config: { name: "GOAL'D IN", android: { package: 'com.mygoaldin.app' } } });
assert.equal(renamed.name, "GOAL'D IN QA");
assert.equal(renamed.android.package, 'com.mygoaldin.app.qa');
process.env.EXPO_PUBLIC_SUPABASE_URL = live;
assert.throws(() => config({ config: { name: "GOAL'D IN", android: {} } }), /live project/);
delete process.env.APP_VARIANT;
assert.equal(qaConfig.name, "GOAL'D IN");

const eas = JSON.parse(fs.readFileSync(path.join(__dirname, '../eas.json'), 'utf8'));
assert.equal(eas.build.qa.distribution, 'internal');
assert.equal(eas.build.qa.autoIncrement, true);
assert.equal(eas.build.qa.environment, 'qa');
assert.equal(eas.build.qa.android.buildType, 'apk');
assert.equal(eas.build.qa.env.EXPO_PUBLIC_SUPABASE_URL, qa);
assert.equal(eas.build.qa.env.APP_VARIANT, 'qa');
assert.equal(JSON.stringify(eas).includes('eyJ'), false);
assert.match(fs.readFileSync(path.join(__dirname, '../lib/supabase.ts'), 'utf8'), /assertQaSupabaseTarget/);
console.log('PASS: QA build guard rejects the live Supabase project');
