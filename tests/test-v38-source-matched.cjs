// Targeted V38 regression test: display only, no billing, new native modules, or access bypasses.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = process.cwd();
const read = rel => fs.readFileSync(path.join(root,rel),'utf8');
const page = read('app/plus-preview.tsx');
const status = read('components/plus/PlusMembershipStatus.tsx');
const comparison = read('components/plus/FreePlusComparison.tsx');
const you = read('app/you.tsx');
assert.match(page,/GOALDIN_V38_COMPACT_MEMBERSHIP/);
assert.match(page,/SafeAreaView edges=\{\['top','left','right'\]\}/);
assert.match(page,/accessibilityLabel="Return to YOU" onPress=\{\(\)=>router\.replace\('\/you'\)\}/);
assert.match(page,/<PlusMembershipStatus \/>/);
assert.match(page,/<FreePlusComparison \/>/);
assert.match(page,/feedbackOpen && <View/);
assert.match(page,/SAVE MY FEEDBACK/);
assert.match(page,/REMOVE MY SAVED FEEDBACK/);
assert.match(status,/getVerifiedPlusStatus\(\)/);
assert.match(status,/COMPLIMENTARY PLUS · VERIFIED/);
assert.match(status,/GOAL’D IN FREE/);
assert.match(status,/status\.error \? 'MEMBERSHIP CHECK UNAVAILABLE'/);
assert.match(status,/\{showDetails &&/);
assert.match(status,/selectable/);
assert.match(status,/REFRESH/);
assert.match(comparison,/AVAILABLE NOW/);
assert.match(comparison,/FREE/);
assert.match(comparison,/PLUS/);
assert.match(comparison,/PLUS TESTING/);
assert.match(comparison,/Live HR zone session summary/);
assert.match(comparison,/foreground & compatible BLE monitor only/);
assert.match(comparison,/showPlanned &&/);
assert.match(comparison,/PLANNED/);
assert.match(comparison,/proposed future price/);
assert.match(you,/♛ PLANS/);
assert.doesNotMatch(you,/>♛ PLUS<\/Text><\/Pressable>/);
for(const src of [page,status,comparison,you]){
  assert.doesNotMatch(src,/purchases\.purchasePackage|purchaseProduct|cancelAllScheduledNotificationsAsync/);
}
// Parse TSX with the installed TS compiler without requiring npm install in this small patch.
let ts;
try { ts=require('typescript'); } catch { ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js'); }
for(const rel of ['app/plus-preview.tsx','components/plus/PlusMembershipStatus.tsx','components/plus/FreePlusComparison.tsx','app/you.tsx']){
  const source=read(rel);
  const parsed=ts.createSourceFile(rel,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  assert.equal(parsed.parseDiagnostics.length,0,`${rel}: ${parsed.parseDiagnostics.map(x=>x.messageText).join('; ')}`);
}
console.log('V38 SOURCE FIX PASS: verified entitlement display, clear plans badge, readable comparison, safe navigation, collapsible account/feedback/planned sections, TSX syntax.');
