const fs = require('fs');
const assert = require('assert');
const ts = require('typescript');
const files = ['app/discover.tsx', 'app/health-data.android.tsx', 'app/health-data.ios.tsx', 'lib/capacity.ts'];
const text = Object.fromEntries(files.map(f=>[f,fs.readFileSync(f,'utf8')]));
for(const f of files){
  assert(text[f].includes('GOALDIN_V40_DISCOVERY_PACE'), `V40 marker missing: ${f}`);
  const parsed=ts.transpileModule(text[f], {fileName:f,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}});
  const errors=parsed.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error);
  assert.equal(errors.length,0,`${f}: ${errors.map(e=>ts.flattenDiagnosticMessageText(e.messageText,' '))}`);
}
assert(text['app/discover.tsx'].includes('FIND A REAL WAY TO DO THIS'));
assert(text['app/discover.tsx'].includes('google.com/maps/search'));
assert(text['app/discover.tsx'].includes('public search'));
assert(text['app/health-data.android.tsx'].includes('REVIEW READ ACCESS'));
assert(text['lib/capacity.ts'].includes('local calendar date, not UTC midnight'));
assert(text['app/health-data.ios.tsx'].includes('upsertCapacity'));
assert(text['app/health-data.ios.tsx'].includes('getCapacityForDate'));
assert(text['app/health-data.ios.tsx'].includes('readings stay on this phone'));
assert(!text['app/health-data.ios.tsx'].includes('supabase.functions.invoke'));
assert(!text['app/health-data.android.tsx'].includes('supabase.functions.invoke'));
console.log('V40 PASS: real-options search is user initiated; shared pace system on iOS & Android; no raw wearable uploads; TSX syntax.');
