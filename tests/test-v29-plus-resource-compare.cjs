const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function parse(file){
 const source=read(file);
 const parsed=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 assert.equal(parsed.parseDiagnostics.length,0,`${file} parse errors: ${parsed.parseDiagnostics.map(x=>x.messageText).join(', ')}`);
 return source;
}
function load(file){
 const js=ts.transpileModule(parse(file),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const module={exports:{}};vm.runInNewContext(js,{module,exports:module.exports,URL,Date,Set,Math}, {filename:file});return module.exports;
}
const policy=load('supabase/functions/plus-resource-compare/policy.ts');
const items=[
 {url:'https://www.example.org/guide',title:'Guide A',organization:'Organization A',summary:'A beginner-friendly guide.',check:'Check whether instructions match your situation.'},
 {url:'https://www.example.edu/course',title:'Course B',organization:'College B',summary:'A short online course.',check:'Confirm enrollment and fees.'},
];
const clean=policy.sanitizeComparisonInput({theme:'guitar',resources:items});
assert.equal(clean.resources.length,2);
assert.equal(clean.theme,'guitar');
assert.equal(policy.sanitizeComparisonInput({theme:'personal',resources:items}),null);
assert.equal(policy.sanitizeComparisonInput({theme:'guitar',resources:[items[0]]}),null);
assert.equal(policy.sanitizeComparisonInput({theme:'guitar',resources:[...items,...items]}),null);
assert.equal(policy.sanitizeComparisonInput({theme:'guitar',resources:[items[0],items[0]]}),null);
assert.equal(policy.sanitizeComparisonInput({theme:'guitar',resources:[{...items[0],url:'http://not-secure.org'},items[1]]}),null);
assert.equal(policy.sanitizeComparisonInput({theme:'guitar',resources:[{...items[0],summary:'Contact jane@example.org'},items[1]]}),null);
assert.equal(policy.sanitizeComparisonInput({theme:'guitar',resources:[{...items[0],summary:'Call 417-555-0194'},items[1]]}),null);
for(const url of ['https://localhost/a','https://127.0.0.1/a','https://private.local/a','https://user:secret@example.org/a','javascript:alert(1)']){
 assert.equal(policy.publicUrl(url),null,`Reject ${url}`);
}
const validReply={overview:'Both offer different starting points.',options:items.map((r,i)=>({item:i+1,fit:'Useful for learning.',tradeoff:'Details not confirmed.',verify:'Check the website.',nextAction:'Open the resource.'}))};
assert.equal(policy.normalizeComparison(validReply,clean.resources).options.length,2);
assert.equal(policy.normalizeComparison(validReply,clean.resources).options[0].url,items[0].url,'AI cannot invent the source URL');
assert.equal(policy.normalizeComparison({...validReply,options:[validReply.options[0]]},clean.resources),null);
assert.equal(policy.normalizeComparison({...validReply,options:[validReply.options[0],{...validReply.options[1],item:99}]},clean.resources),null);
assert.equal(policy.normalizeComparison({...validReply,options:[validReply.options[0],validReply.options[0]]},clean.resources),null);
const edge=parse('supabase/functions/plus-resource-compare/index.ts');
const sql=read('supabase/migrations/202611220002_v29_plus_resource_comparisons.sql');
const ui=parse('components/SpecificResources.tsx');
const plusUi=parse('components/plus/PlusMembershipStatus.tsx');
const preview=parse('app/plus-preview.tsx');
assert.match(edge,/auth\.getUser\(auth\.slice\(7\)\)/);
assert.match(edge,/encodeURIComponent\(user\.id\)/);
assert.match(edge,/parsePlusEntitlement/);
assert.match(edge,/if\(!access\.active\)return reply/);
assert.match(edge,/admin\.rpc\('claim_goaldin_plus_compare',\{p_user_id:user\.id\}\)/);
assert.ok(edge.indexOf('claim_goaldin_plus_compare')<edge.indexOf('dispatchAIRequest('),'Reserve quota before AI request');
assert.doesNotMatch(edge,/req\.json\(\)\s*\.userId/);
assert.match(sql,/security definer/i);assert.match(sql,/auth\.role\(\).*service_role/);
assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/app_total\s*>=\s*30/);
assert.match(sql,/user_total\s*>=\s*3/);assert.match(sql,/row level security/i);
assert.match(sql,/grant execute on function public\.claim_goaldin_plus_compare\(uuid\) to service_role/i);
assert.match(ui,/getVerifiedPlusStatus\(\)/);
assert.match(ui,/functions\.invoke\('plus-resource-compare'/);
assert.match(ui,/theme,resources:items\.map/);
assert.doesNotMatch(ui,/plus-resource-compare'.{0,200}goalId/s);
assert.match(ui,/ASK COACH/);assert.match(ui,/FIND REAL WEB RESULTS/);assert.match(ui,/SAVE/);
assert.match(plusUi,/AVAILABLE WITH PLUS/);assert.match(preview,/side-by-side Coach comparison/);
console.log('V29 PASS: sanitization, public-link isolation, invalid output, server entitlement enforcement, atomic quotas, preserved FREE tools and syntax.');
