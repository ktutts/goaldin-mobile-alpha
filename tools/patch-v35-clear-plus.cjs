// GOAL'D IN V35: safe, exact-version UI replacement (V34 -> V35).
// Only edits components/plus/FreePlusComparison.tsx; no entitlements or billing changes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = process.cwd();
const target = path.join(root, 'components', 'plus', 'FreePlusComparison.tsx');
const input = path.join(root, 'tools', 'v35', 'FreePlusComparison.tsx.txt');
const backup = `${target}.before-v35-clear-plus.bak`;
const expectedV34 = 'cfa62cc1acd985cceb02f2173acb82e67e5b8ef6ad0232f204cef8e376f21538';
const normalize = s => s.replace(/\r\n/g, '\n');
const digest = s => crypto.createHash('sha256').update(normalize(s)).digest('hex');
const stop = msg => { console.error(`STOP: ${msg} No existing code was changed.`); process.exit(1); };
if (!fs.existsSync(input)) stop('V35 source missing. Extract the full ZIP first.');
if (!fs.existsSync(target)) stop('The FREE/PLUS comparison is missing. Install V34 first.');
const original = fs.readFileSync(target, 'utf8');
const replacement = fs.readFileSync(input, 'utf8');
const next = original.includes('\r\n') ? replacement.replace(/\n/g, '\r\n') : replacement;
if (digest(original) === digest(replacement)) {
  console.log('V35 ALREADY INSTALLED: nothing changed.');
  process.exit(0);
}
if (digest(original) !== expectedV34) stop('Membership screen is not the expected V34 version. Preserve your changes and report this message.');
if (fs.existsSync(backup)) stop('An earlier V35 backup exists; inspect before reinstalling.');
for (const needed of ['AVAILABLE TODAY', 'COMING TO PLUS', 'NOT AVAILABLE YET', '$7.99', 'PLANNED']) {
  if (!replacement.includes(needed)) stop(`Replacement missing ${needed}`);
}
const temp = `${target}.v35-temp`;
try {
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(temp, next, { flag: 'wx' });
  fs.renameSync(temp, target);
  console.log('V35 READY: FREE and PLUS differences are clear; upcoming features cannot look available.');
  console.log('Backup:', path.relative(root, backup));
} catch (e) {
  try { if (fs.existsSync(temp)) fs.unlinkSync(temp); } catch {}
  console.error('V35 patch error:', e.message);
  process.exit(1);
}
