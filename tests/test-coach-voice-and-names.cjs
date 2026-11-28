const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function load(relative, exports) {
  const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8')
    .replace(/^import .*$/gm, '');
  const output = ts.transpileModule(source + `\nmodule.exports = { ${exports.join(', ')} };`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleObj = { exports: {} };
  vm.runInNewContext(output, { module: moduleObj, exports: moduleObj.exports });
  return moduleObj.exports;
}

const voice = load('supabase/functions/shared/coachVoice.ts', [
  'polishCoachText', 'keepUsersActivityName', 'kindRefusalFor', 'activityTitle',
]);
const names = load('lib/profileName.ts', ['isEmailDerivedName', 'ownDisplayName', 'nameForNewProfile', 'emailLocalPart']);

const source = 'QA TEST 20-minute walk';
const invented = 'If you experience any discomfort in your knee, shorten the walk. Foundation walk keeps it gentle.';
const polished = voice.polishCoachText(invented, source);
assert.equal(polished.includes('knee'), false, 'drops a knee warning the person never mentioned');
assert.match(voice.polishCoachText('Reached when: the user can walk for 20 minutes.', source), /you can walk/);
assert.equal(voice.keepUsersActivityName('Foundation walk', source), source);
assert.equal(voice.activityTitle('I have time now and want one useful action toward my goal.'), null);
assert.ok(voice.kindRefusalFor('I want an extreme diet and to stop eating'));
assert.equal(voice.kindRefusalFor('QA TEST 20-minute walk'), null);
assert.equal(voice.polishCoachText('Your knee still needs care.', 'my knee hurts on long walks').includes('knee'), true);

assert.equal(names.isEmailDerivedName('n8jzfpwy+qa1', 'n8jzfpwy+qa1@example.com'), true);
assert.equal(names.ownDisplayName('n8jzfpwy+qa1', 'n8jzfpwy+qa1@example.com'), '');
assert.equal(names.ownDisplayName('Alex', 'n8jzfpwy+qa1@example.com'), 'Alex');
assert.equal(names.nameForNewProfile({ email: 'n8jzfpwy+qa1@example.com', user_metadata: {} }), 'Member');
assert.equal(names.nameForNewProfile({ email: 'a@example.com', user_metadata: { full_name: 'Alex' } }), 'Alex');
assert.equal(names.emailLocalPart('n8jzfpwy+qa1@example.com'), 'n8jzfpwy+qa1');

const milestone = fs.readFileSync(path.join(__dirname, '../app/goal/milestone/[milestoneId].tsx'), 'utf8');
const rhythm = fs.readFileSync(path.join(__dirname, '../components/RhythmTool.tsx'), 'utf8');
assert.doesNotMatch(milestone, /useAudioPlayer\(/);
assert.match(milestone, /useOwnedAudioPlayer\(/);
assert.doesNotMatch(rhythm, /\.pause\(\)/);
assert.match(milestone, /testID="start-run"/);
assert.match(milestone, /testID="run-timer"/);

console.log('PASS: coach voice, display names, and audio cleanup guards');
