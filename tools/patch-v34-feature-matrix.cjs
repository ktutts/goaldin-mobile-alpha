// GOAL'D IN V34 - replace only the V33 membership comparison with a 3-column feature matrix.
// No billing, authorization, HR controls, notifications, or Circle code is changed.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = process.cwd();
const target = path.join(root, 'components', 'plus', 'FreePlusComparison.tsx');
const input = path.join(root, 'tools', 'v34', 'FreePlusComparison.tsx.txt');
const backup = `${target}.before-v34-feature-matrix.bak`;
const expectedV33 = 'bdc6ebeae11cffc196aab504921571d93a972873c8a071abbd3d90dce03c3ced';
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
function stop(msg) { console.error('STOP:', msg, 'No existing UI file changed.'); process.exit(1); }
if (!fs.existsSync(target)) stop('The current FREE/PLUS comparison is missing. Install V33 first.');
if (!fs.existsSync(input)) stop('V34 source missing. Extract the entire V34 ZIP into the project.');
const original = fs.readFileSync(target);
const replacement = fs.readFileSync(input, 'utf8');
const next = original.includes(Buffer.from('\r\n')) ? replacement.replace(/\n/g, '\r\n') : replacement;
if (digest(original) === digest(Buffer.from(next))) {
  console.log('V34 ALREADY INSTALLED. No files changed.');
  process.exit(0);
}
if (digest(original) !== expectedV33) stop('Membership comparison differs from the tested V33 file. Preserve local changes; do not overwrite.');
if (fs.existsSync(backup)) stop('A prior V34 backup exists. Please inspect it before rerunning.');
for (const word of ['AVAILABLE NOW', 'COMING TO PLUS', 'PLANNED']) {
  if (!replacement.includes(word)) stop(`Patch source is missing safeguard ${word}`);
}
const staged = `${target}.v34-tmp`;
try {
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(staged, next, { flag: 'wx' });
  fs.renameSync(staged, target);
  console.log('V34 READY: feature list + FREE/PLUS checkmarks and X marks, with planned items clearly separated.');
  console.log('Backup:', path.relative(root, backup));
} catch (e) {
  try { if (fs.existsSync(staged)) fs.unlinkSync(staged); } catch {}
  console.error('V34 installation failed:', e.message);
  process.exit(1);
}
