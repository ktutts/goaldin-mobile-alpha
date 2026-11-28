const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(process.cwd(), 'components/plus/FreePlusComparison.tsx'), 'utf8');
for (const required of [
  'FREE gets you moving. PLUS goes deeper.', 'WHAT YOU GET', 'AVAILABLE TODAY', 'COMING TO PLUS',
  'NOT AVAILABLE YET', 'PLANNED', '$7.99/mo · proposed', '✓', '✕',
  'Everyday Coach guidance', 'Existing basic HR tools', 'Compare 2–3 chosen public resources',
  'Advanced heart-rate zone coaching', 'Live workout voice cues & session insights',
  'no paid subscription or checkout', 'No goals or existing basic heart-rate tools are removed from FREE',
]) assert(src.includes(required), `Missing honest display marker: ${required}`);
assert(/free: false, plus: true, note: 'PLUS TESTING/.test(src), 'PLUS-only resource comparison must remain clearly labeled testing');
const included = src.split('const INCLUDED_TODAY')[1].split('const NOT_YET_AVAILABLE')[0];
assert((included.match(/free: true, plus: true/g) || []).length >= 7, 'FREE features need to stay available in PLUS');
const planned = src.split('function PlannedRow')[1].split('export default function')[0];
assert(!planned.includes('<Mark included={true}'), 'No checkmark for unshipped PLUS features');
assert(planned.includes('PLANNED'), 'Unshipped PLUS features need plain text status');
assert(!/Purchases\.purchase|purchasePackage|setEntitlement|RevenueCat\.configure|supabase\.|router\.push/.test(src), 'This component must not change permissions, billing, or app navigation');
const ts = require('typescript');
const result = ts.transpileModule(src, {
  fileName: 'FreePlusComparison.tsx', reportDiagnostics: true,
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
});
const errors = (result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error);
assert.equal(errors.length, 0, errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'));
console.log('V35 PASS: FREE core preserved, PLUS tester-only feature, planned benefits never shown as available, price honest, no billing changes, TSX syntax clean.');
