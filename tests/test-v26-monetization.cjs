const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function getMod(file){
 const code=ts.transpileModule(read(file),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(code,{module,exports:module.exports,URL,Date,Set,Map}, {filename:file});
 return module.exports;
}
for (const filename of ['lib/monetization/partnerOffers.ts','components/PartnerOfferSection.tsx','components/SpecificResources.tsx','components/WhatCanHelp.tsx','app/plus-preview.tsx','supabase/functions/resource-finder/index.ts']) {
 const kind=filename.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS;
 const ast=ts.createSourceFile(filename,read(filename),ts.ScriptTarget.Latest,true,kind);
 assert.equal(ast.parseDiagnostics.length,0,`${filename}: ${ast.parseDiagnostics.map(d=>d.messageText).join(';')}`);
}
const p=getMod('lib/monetization/partnerOffers.ts');
assert.equal(p.APPROVED_PARTNER_OFFERS.length,0,'NEVER activate a hypothetical partner');
assert.match(p.AFFILIATE_DISCLOSURE,/may earn a commission/i);
assert.equal(p.sensitiveCommercialContext('Planning my dad funeral'),true);
assert.equal(p.sensitiveCommercialContext('Practice making a color wheel'),false);
const partner={id:'sample-partner',title:'Sample course',merchant:'Example School',summary:'Beginner course',why:'Builds relevant skills',theme:'color',destinationUrl:'https://partner.example.test/ref?promo=1',approvedHost:'partner.example.test',approvedPlatforms:['android'],approvedForMobileApps:true,partnerAgreementActive:true,termsReviewedAt:'2026-11-10',isAffiliate:true};
assert.equal(p.eligiblePartnerOffers('color','android','2026-11-20T00:00:00Z',[partner]).length,1);
assert.equal(p.eligiblePartnerOffers('personal','android','2026-11-20T00:00:00Z',[partner]).length,0,'no paid recommendations for sensitive planning');
assert.equal(p.eligiblePartnerOffers('color','ios','2026-11-20T00:00:00Z',[partner]).length,0,'platform approval is distinct');
assert.equal(p.eligiblePartnerOffers('color','android','2026-11-20T00:00:00Z',[{...partner,partnerAgreementActive:false}]).length,0,'contract required');
assert.equal(p.eligiblePartnerOffers('color','android','2026-11-20T00:00:00Z',[{...partner,approvedForMobileApps:false}]).length,0,'mobile app approval required');
assert.equal(p.eligiblePartnerOffers('color','android','2026-11-20T00:00:00Z',[{...partner,destinationUrl:'https://other.test/affiliate'}]).length,0,'registered merchant host must match');
assert.equal(p.eligiblePartnerOffers('color','android','2026-11-20T00:00:00Z',[{...partner,destinationUrl:'javascript:alert(1)'}]).length,0,'invalid scheme');
assert.equal(p.eligiblePartnerOffers('color','android','2026-11-20T00:00:00Z',[{...partner,expiresOn:'2026-11-01'}]).length,0,'expired partner');
assert.deepEqual(Array.from(p.organicFirst(['Adobe lesson'],['Affiliate lesson'])),['Adobe lesson','Affiliate lesson'],'organic resources must stay first');
assert.match(read('components/SpecificResources.tsx'),/<PartnerOfferSection theme=\{theme\} subject=\{subject\}/,'referrals integrated only into resource view');
assert.match(read('components/PartnerOfferSection.tsx'),/AFFILIATE_DISCLOSURE/,'clear commission disclosure on recommendation and before click');
assert.match(read('app/plus-preview.tsx'),/Preview only — no subscription is offered or charged/,'no fake checkout');
assert.match(read('app/plus-preview.tsx'),/Share.share/,'feedback shared only by user choice');
const sql=read('supabase/migrations/202611200001_v26_resource_lookup_budget.sql');
assert.match(sql,/pg_advisory_xact_lock/,'atomic quota');
assert.match(sql,/user_used>=3 or day_used>=20 or month_used>=600/);
assert.match(sql,/revoke all on function public.claim_resource_lookup\(uuid\) from public, anon, authenticated/);
assert.match(sql,/grant execute on function public.claim_resource_lookup\(uuid\) to service_role/);
const edge=read('supabase/functions/resource-finder/index.ts');
assert.match(edge,/await budgetDb.rpc\('claim_resource_lookup'/);
assert.match(edge,/if\(budgetApproved!==true\)return json/);
assert.ok(edge.indexOf("budgetDb.rpc('claim_resource_lookup'")<edge.indexOf("fetch('https://api.tavily.com/search'"),'budget must precede paid request');
assert.match(edge,/SUPABASE_SERVICE_ROLE_KEY/,'credentials only server-side');
console.log('V26 partner approval, mobile restrictions, disclosure, organic-first, PLUS preview, budget migration, privacy and parse tests PASS');
