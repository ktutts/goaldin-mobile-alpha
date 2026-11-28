const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript'),root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const files=['app/plus-preview.tsx','app/legal/terms.tsx','app/legal/privacy.tsx',
 'components/legal/LegalDocumentView.tsx','components/legal/LegalAcceptanceGate.tsx',
 'lib/legal/legalCopy.ts','lib/legal/feedbackPolicy.ts'];
for(const f of files){
  const sf=ts.createSourceFile(f,read(f),ts.ScriptTarget.Latest,true,f.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  assert.equal(sf.parseDiagnostics.length,0,`${f} has TS syntax errors: ${sf.parseDiagnostics.map(d=>d.messageText)}`);
}
const preview=read('app/plus-preview.tsx'),gate=read('components/legal/LegalAcceptanceGate.tsx');
assert.doesNotMatch(preview,/Share\.share|from ['"]react-native-share['"]/);
assert.match(preview,/goaldin_plus_interest/);
assert.match(preview,/\.upsert\(/);
assert.match(preview,/onConflict:'user_id'/);
assert.match(preview,/No checkout, subscription, payment or automatic upgrade here/);
assert.match(preview,/Haptics\.selectionAsync/);
assert.match(preview,/accessibilityRole="checkbox"/);
assert.match(gate,/acceptedQuery/);
assert.match(gate,/\.rpc\('accept_goaldin_legal'/);
assert.match(gate,/!terms\|\|!privacy\|\|!adult/);
assert.match(gate,/Sign out/i);
assert.match(gate,/status==='error'/);
assert.doesNotMatch(gate,/AsyncStorage/);
const legal=read('lib/legal/legalCopy.ts'),sql=read('supabase/migrations/202611200002_v27_feedback_and_legal_acceptance.sql');
const latestLegalSql=read('supabase/migrations/202611220001_v28_legal_acceptance_version.sql');
const v=legal.match(/TERMS_VERSION = '([^']+)'/)?.[1];
assert(v);assert.equal(v,legal.match(/PRIVACY_VERSION = '([^']+)'/)?.[1]);
assert(latestLegalSql.includes(`p_terms_version <> '${v}' or p_privacy_version <> '${v}'`));
assert.match(sql,/security definer set search_path = ''/);
assert.match(sql,/revoke all on public\.goaldin_legal_acceptances from anon, authenticated/);
assert.match(sql,/grant select on public\.goaldin_legal_acceptances to authenticated/);
assert.match(sql,/\(select auth\.uid\(\)\)=user_id/);
assert.match(sql,/cardinality\(benefit_ids\) between 1 and 2/);
assert.match(sql,/price_interest in \('yes','maybe','no','skip'\)/);
assert.match(sql,/benefit_ids\[1\] is distinct from benefit_ids\[2\]/);
assert.doesNotMatch(sql,/cardinality\(array\(select/);
const policy=read('lib/legal/feedbackPolicy.ts');
const js=ts.transpileModule(policy,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const m={exports:{}};vm.runInNewContext(js,{module:m,exports:m.exports});
const {validChoices,validPriceInterest}=m.exports;
assert(validChoices(['research']));assert(validChoices(['research','people']));
assert(!validChoices([]));assert(!validChoices(['health','people','research']));
assert(!validChoices(['people','people']));assert(!validChoices(['not_a_feature']));
assert(validPriceInterest('yes'));assert(!validPriceInterest('subscribe_me'));
if(fs.existsSync(path.join(root,'app/_layout.tsx'))){
 assert.match(read('app/_layout.tsx'),/<LegalAcceptanceGate\s*\/>/);
}
if(fs.existsSync(path.join(root,'app/you.tsx'))){
 const you=read('app/you.tsx');assert.match(you,/GOALDIN_V27_PROFILE_LINK/);
 assert.match(you,/\/plus-preview/);assert.match(you,/\/legal\/terms/);
}
console.log('V27 PASS: legal agreement gate, server-logged version, private RLS feedback, selection, pricing preview, TSX syntax and integration anchors');
