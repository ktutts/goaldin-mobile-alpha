// GOAL'D IN V32: two-column membership and selective old-goal reminder cleanup.
// Fail closed if the live project differs from the V29–V31 source examined.
// Never replace Circle, revenuecatClient, app.json, .env, or Supabase code.
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const targets = ['app/plus-preview.tsx','app/notifications.tsx','lib/goalReminderLifecycle.ts'];
const originals = new Map();
function stop(message) { console.error('STOP:', message, '\nNo project files were modified.'); process.exit(1); }
for (const p of targets) {
  const file = path.join(root,p);
  if (!fs.existsSync(file)) stop(`Missing ${p}. Run from C:\\Projects\\goaldin-mobile-alpha.`);
  originals.set(p, fs.readFileSync(file,'utf8'));
  const backup = `${file}.before-v32-membership-reminders.bak`;
  if (fs.existsSync(backup)) stop(`Backup already exists: ${p}. Check whether V32 is installed before retrying.`);
}
for (const p of ['components/plus/FreePlusComparison.tsx','components/GoalReminderManager.tsx']) {
  if (!fs.existsSync(path.join(root,p))) stop(`Missing ${p}. Extract the whole ZIP before running installer.`);
}
const normalize = (s) => s.replace(/\r\n/g,'\n');
function once(s, needle, name) {
  if (s.split(needle).length !== 2) stop(`Expected one ${name} anchor, found ${s.split(needle).length-1}. No changes made.`);
}
const updates = new Map();
{
  let code = normalize(originals.get('app/plus-preview.tsx'));
  const importNeedle = "import { PlusMembershipStatus } from '@/components/plus/PlusMembershipStatus';";
  once(code, importNeedle, 'PLUS import');
  code = code.replace(importNeedle, importNeedle + "\nimport FreePlusComparison from '@/components/plus/FreePlusComparison';");
  const begin = "    <View style={{borderWidth:1,borderColor:EDGE,borderRadius:14,padding:14,gap:5}}>";
  const after = "    <View style={{gap:7}}>\n      <Text style={{color:CREAM,fontSize:17,fontWeight:'900'}}>What would make PLUS worth it?</Text>";
  once(code,begin,'original FREE card');
  once(code,after,'feedback section');
  const start = code.indexOf(begin), end = code.indexOf(after,start);
  if (end <= start || !code.slice(start,end).includes('proposed $7.99/month') ||
      !code.slice(start,end).includes('FREE  ·  $0')) stop('The old FREE/PLUS cards differ. No changes made.');
  code=code.slice(0,start)+"    {/* V32: SIDE-BY-SIDE FREE AND PLUS */}\n    <FreePlusComparison />\n"+code.slice(end);
  updates.set('app/plus-preview.tsx', code);
}
{
  let code = normalize(originals.get('app/notifications.tsx'));
  const importNeedle = "import type { CircleNotification } from '@/lib/circleNotifications';";
  once(code,importNeedle,'notification import');
  code=code.replace(importNeedle,importNeedle+"\nimport GoalReminderManager from '@/components/GoalReminderManager';");
  const tail = '    </ScrollView>}';
  once(code,tail,'notification ScrollView');
  code=code.replace(tail, '      {/* V32: review and stop stale on-device GOAL\'D IN goal reminders only */}\n      <GoalReminderManager />\n'+tail);
  updates.set('app/notifications.tsx',code);
}
{
  let code = normalize(originals.get('lib/goalReminderLifecycle.ts'));
  const owner = "  if (source != null && source !== 'goal-schedule') return null;\n  return data.goalId;";
  once(code,owner,'reminder ownership predicate');
  code=code.replace(owner, "  if (source != null && source !== 'goal-schedule') return null;\n  if (data.timerId || data.actionId || data.milestoneId) return null;\n  // Legacy goal reminders without a source are safe only when they carry a goalId.\n  return data.goalId;");
  // Only the user can remove an orphaned/deleted goal's old untagged alert
  // from the visible reminder list. A missing Supabase row alone is not proof
  // of deletion because Row Level Security might also hide it.
  updates.set('lib/goalReminderLifecycle.ts',code);
}
// Validate everything before making ANY project edit.
for(const [p,code] of updates) {
  if (code === normalize(originals.get(p))) stop(`No changes generated for ${p}.`);
  if (code.includes('cancelAllScheduledNotificationsAsync')) stop('Unexpected global cancellation code.');
}
// Backup before writing, but only after all anchors validated.
try {
  for (const p of targets) {
    const file=path.join(root,p);
    fs.copyFileSync(file,`${file}.before-v32-membership-reminders.bak`,fs.constants.COPYFILE_EXCL);
  }
  for(const [p,code] of updates) {
    const before=originals.get(p);
    fs.writeFileSync(path.join(root,p),before.includes('\r\n')?code.replace(/\n/g,'\r\n'):code);
    console.log('V32 patched:',p);
  }
  console.log('V32 READY: FREE vs PLUS and selective goal reminder cleanup installed.');
} catch(error) {
  console.error('V32 install failed:',error.message);
  // If partial write occurred, restore originals and leave .bak files for inspection.
  for(const [p,raw] of originals) {try { fs.writeFileSync(path.join(root,p),raw); } catch { /* best effort */ }}
  process.exit(1);
}
