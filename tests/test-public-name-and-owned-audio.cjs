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

const names = load('lib/profileName.ts', [
  'isEmailDerivedName', 'ownDisplayName', 'nameForNewProfile', 'emailLocalPart', 'validateDisplayName',
]);
const audio = load('lib/ownedAudioPlayer.ts', ['pauseIfAlive', 'playIfAlive']);

const email = 'runner.handle@example.com';
assert.equal(names.emailLocalPart(email), 'runner.handle');
assert.equal(names.isEmailDerivedName('runner.handle', email), true);
assert.equal(names.isEmailDerivedName('Runner.Handle', email), true);
assert.equal(names.isEmailDerivedName('runner.handle@example.com', email), true);
assert.equal(names.ownDisplayName('runner.handle', email), '');
assert.equal(names.ownDisplayName('', email), '');
assert.equal(names.ownDisplayName('Alex', email), 'Alex');
assert.equal(names.nameForNewProfile({ email, user_metadata: {} }), 'Member');
assert.equal(names.nameForNewProfile({ email, user_metadata: { full_name: 'runner.handle' } }), 'Member');
assert.equal(names.nameForNewProfile({ email, user_metadata: { full_name: 'Alex' } }), 'Alex');
assert.throws(() => names.validateDisplayName('runner.handle', email), /not your email/);
assert.throws(() => names.validateDisplayName('   ', email), /first name/);
assert.equal(names.validateDisplayName('  Alex   Rivera  ', email), 'Alex Rivera');

let pauses = 0;
audio.pauseIfAlive({ pause() { pauses += 1; } });
assert.equal(pauses, 1);
audio.pauseIfAlive({ pause() { throw new Error('Cannot use shared object that was already released'); } });
audio.pauseIfAlive(null);
audio.playIfAlive({ play() { throw new Error('Cannot use shared object that was already released'); } });

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const rhythm = read('components/RhythmTool.tsx');
assert.match(rhythm, /useOwnedAudioPlayer\(/);
assert.doesNotMatch(rhythm, /useAudioPlayer\(/);
assert.doesNotMatch(rhythm, /\.pause\(\)/);
assert.match(rhythm, /seekAndPlay\(\)/);

for (const file of ['app/workout-live.tsx', 'app/goal/milestone/[milestoneId].tsx']) {
  const source = read(file);
  assert.match(source, /pauseIfAlive\(/, file);
  assert.doesNotMatch(source, /\.pause\(\)/, file);
}

const roots = ['app', 'components'];
for (const root of roots) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) {
        const source = fs.readFileSync(full, 'utf8');
        assert.doesNotMatch(source, /split\(['"]@['"]\)/, `${full} must not derive a public name from an email`);
      }
    }
  };
  walk(path.join(__dirname, '..', root));
}
assert.match(read('lib/profileName.ts'), /split\('@'\)/);
assert.match(read('app/you.tsx'), /ownDisplayName\(/);
assert.match(read('app/circle.tsx'), /nameForNewProfile\(/);
assert.match(read('components/SocialCircle.tsx'), /nameForNewProfile\(/);
assert.match(read('app/today.tsx'), /<DisplayNamePrompt /);
assert.match(read('app/index.tsx'), /full_name: publicName/);

console.log('PASS: public names never use an email handle, and released audio players are not paused');
