const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(process.cwd(), 'components/plus/FreePlusComparison.tsx'), 'utf8');
for (const label of ['AVAILABLE NOW', 'COMING TO PLUS', 'PLANNED', 'FEATURE', 'FREE', 'PLUS', '$7.99', '✓', '✕', 'heart-rate', 'Compare 2–3']) {
  assert(src.includes(label), `Missing V34 comparison marker: ${label}`);
}
assert(src.includes('Not available yet. Checks below show the planned tier'), 'Planned marks need explicit clarity');
assert(src.includes('Existing basic HR features, goals and core Circle stay FREE.'), 'Existing free features must be preserved');
assert(src.includes('proposed future price'), 'Price must not appear as active');
assert(src.includes('No purchase or upgrade is required'), 'Must not imply forced purchase');
assert(!/Purchases\.purchase|purchasePackage|cancelAllScheduledNotificationsAsync|setEntitlement|RevenueCat\.configure/.test(src), 'The comparison may not modify access or initiate purchases');
assert(/free: false, plus: true, note: 'PLUS TESTING'/.test(src), 'The testing-only comparison must remain PLUS-only');
assert(/free: true, plus: true/.test(src), 'Core FREE should be available to both tiers');
const ts = require('typescript');
const result = ts.transpileModule(src, {fileName: 'FreePlusComparison.tsx',reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}});
const errors = (result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
assert.equal(errors.length, 0, errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'));
console.log('V34 PASS: concise feature/check matrix, accurate live vs planned labels, FREE preserved, PLUS-only comparison, no purchase or gate modifications.');
