// GOAL'D IN V33: replace ONLY the FREE/PLUS comparison component from V32.
// Does not change subscription gates, Coach, HR permissions, Circle, or billing.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = process.cwd();
const target = path.join(root, 'components', 'plus', 'FreePlusComparison.tsx');
const input = path.join(root, 'tools', 'v33', 'FreePlusComparison.tsx.txt');
const backup = `${target}.before-v33-plus-value.bak`;
const expectedV32 = '86b2d761b9194c7f1761d8ba1fc8961880745055cf36de2e6abf95cad5176fd6';
function stop(msg) { console.error('STOP:', msg, 'No membership files changed.'); process.exit(1); }
if (!fs.existsSync(target)) stop('The V32 comparison is missing. Install V32 first.');
if (!fs.existsSync(input)) stop('V33 source missing. Extract the entire V33 ZIP into the project.');
const original = fs.readFileSync(target);
const hash = crypto.createHash('sha256').update(original).digest('hex');
const replacement = fs.readFileSync(input, 'utf8');
const text = original.toString('utf8');
if (text.includes('Start strong for FREE. Go further with PLUS.') && text.includes('WORKOUTS & HEART RATE')) {
  console.log('V33 ALREADY INSTALLED. No files changed.');
  process.exit(0);
}
if (hash !== expectedV32) stop('The existing comparison differs from the tested V32 source. Keep your changes and inspect before updating.');
if (fs.existsSync(backup)) stop('A V33 backup already exists. Review it before rerunning.');
for (const required of ['FREE', 'PLUS', 'TESTING NOW', 'PLANNED', 'HEART RATE', 'proposed future price']) {
  if (!replacement.includes(required)) stop(`Patch missing required label: ${required}`);
}
let staged = `${target}.v33-tmp`;
try {
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(staged, original.includes(Buffer.from('\r\n')) ? replacement.replace(/\n/g, '\r\n') : replacement, { flag: 'wx' });
  fs.renameSync(staged, target);
  console.log('V33 READY: clearer FREE/PLUS difference and advanced heart-rate coaching marked PLANNED.');
  console.log('Backup:', path.relative(root, backup));
} catch (e) {
  try { if (fs.existsSync(staged)) fs.unlinkSync(staged); } catch {}
  console.error('V33 installation failed:', e.message);
  process.exit(1);
}
