const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(process.cwd(),'components/plus/FreePlusComparison.tsx'),'utf8');
for (const label of ['FREE', 'PLUS', 'YOUR COACH', 'WORKOUTS & HEART RATE', 'DISCOVERY & RESEARCH', 'CIRCLE OF STRENGTH', 'TESTING NOW', 'PLANNED', 'proposed future price']) {
  assert(src.includes(label),`Missing V33 value label: ${label}`);
}
assert(src.includes('Your goals and core Circle remain FREE.'),'Core FREE promise missing');
assert(src.includes('Advanced heart-rate zone guidance'),'Premium HR direction missing');
assert(src.includes('Compare 2–3 chosen public resource links'),'Existing live PLUS feature missing');
assert(!/Purchases\.purchase|purchasePackage|cancelAllScheduledNotificationsAsync|setEntitlement|RevenueCat\.configure/.test(src),'Comparison must not transact or authorize access');
try {
  const ts = require('typescript');
  const result = ts.transpileModule(src, { fileName:'FreePlusComparison.tsx', reportDiagnostics:true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target:ts.ScriptTarget.ES2020, module:ts.ModuleKind.ESNext } });
  const errors = (result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,'\n')).join('\n'));
} catch(e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
console.log('V33 PASS: FREE stays complete, PLUS differentiates deeper coaching/HR tools, live vs planned clearly labeled, no checkout or gate changes.');
