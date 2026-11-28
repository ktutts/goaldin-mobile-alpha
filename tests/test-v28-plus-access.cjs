const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),os=require('node:os');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function parse(rel){
 const s=read(rel);
 const t=ts.createSourceFile(rel,s,ts.ScriptTarget.Latest,true,rel.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 assert.equal(t.parseDiagnostics.length,0,`${rel} parse diagnostics: ${t.parseDiagnostics.map(d=>d.messageText).join('; ')}`);
 return s;
}
function load(rel){
 const code=ts.transpileModule(read(rel),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(code,{module,exports:module.exports,Date,Object,Number}, {filename:rel});
 return module.exports;
}
const paths=['lib/plus/entitlementPolicy.ts','lib/legal/legalCopy.ts','lib/plus/access.ts','lib/plus/revenuecatClient.tsx','components/plus/PlusMembershipStatus.tsx','app/plus-preview.tsx','supabase/functions/plus-access/index.ts','supabase/functions/plus-access/policy.ts'];
for(const p of paths)parse(p);
const front=load('lib/plus/entitlementPolicy.ts');
const edge=load('supabase/functions/plus-access/policy.ts');
const now=Date.parse('2026-11-20T12:00:00Z');
// Match RevenueCat REST v1 actual subscriber schema: entitlement has NO store field.
const cases=[
 [{subscriber:{entitlements:{plus:{product_identifier:'rc_promo_plus_test',purchase_date:'2026-11-20T00:00:00Z',expires_date:null}},subscriptions:{rc_promo_plus_test:{store:'promotional',expires_date:null}}}},true,'complimentary'],
 [{subscriber:{entitlements:{plus:{product_identifier:'rc_promo_plus_test',expires_date:'2026-12-01T00:00:00Z'}},subscriptions:{rc_promo_plus_test:{store:'promotional'}}}},true,'complimentary'],
 [{subscriber:{entitlements:{plus:{product_identifier:'plus_monthly',expires_date:'2026-12-01T00:00:00Z'}},subscriptions:{plus_monthly:{store:'play_store'}}}},true,'subscription'],
 [{subscriber:{entitlements:{plus:{product_identifier:'plus_monthly',expires_date:'2026-01-01T00:00:00Z'}},subscriptions:{plus_monthly:{store:'play_store'}}}},false,'none'],
 [{subscriber:{entitlements:{plus:{product_identifier:'rc_promo_plus_test',expires_date:'2026-01-01T00:00:00Z'}},subscriptions:{rc_promo_plus_test:{store:'promotional'}}}},false,'none'],
 [{subscriber:{entitlements:{plus:{product_identifier:'plus_monthly',expires_date:'garbage'}}}},false,'none'],
 [{subscriber:{entitlements:{plus:{product_identifier:'plus_monthly'}}}},false,'none'],
 [{subscriber:{entitlements:{plus:{expires_date:null}}}},false,'none'],
 [{subscriber:{entitlements:{other:{product_identifier:'rc_promo_other',expires_date:null}}}},false,'none'],
 [{subscriber:{entitlements:{plus:{store:'promotional',expires_date:null}}}},true,'complimentary'],
 [null,false,'none'],
];
for(const [payload,active,source] of cases){for(const policy of [front,edge]){
 const actual=policy.parsePlusEntitlement(payload,now);assert.equal(actual.active,active);assert.equal(actual.source,source);
}}
const fn=read('supabase/functions/plus-access/index.ts');
assert.match(fn,/auth\.getUser\(auth\.slice\(7\)\)/);
assert.match(fn,/encodeURIComponent\(user\.id\)/);
assert.doesNotMatch(fn,/body\.user[Ii]d|req\.json\(\)/);
assert.match(fn,/REVENUECAT_REST_API_KEY/);
assert.match(fn,/Cache-Control':'no-store/);
const client=read('lib/plus/revenuecatClient.tsx');
assert.match(client,/Purchases\.configure\(\{ apiKey: androidKey, appUserID: nextId \}\)/);
assert.match(client,/EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY/);
const gate=read('components/legal/LegalAcceptanceGate.tsx');
assert.match(gate,/if\(status==='accepted'\)return <RevenueCatIdentityBridge \/>/);
assert.match(client,/Purchases\.logIn\(nextId\)/);
assert.match(client,/Purchases\.logOut\(\)/);
assert.doesNotMatch(client,/purchasePackage|purchaseProduct/);
const screen=read('app/plus-preview.tsx');
assert.match(screen,/<PlusMembershipStatus \/>/);
assert.doesNotMatch(screen,/Purchases\.purchasePackage/);
const membership=read('components/plus/PlusMembershipStatus.tsx');
assert.match(membership,/getVerifiedPlusStatus\(\)/);
assert.match(membership,/REFRESH MY MEMBERSHIP/);
assert.match(membership,/accountId/);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'gdi-v28-'));
try{
 fs.mkdirSync(path.join(tmp,'scripts'),{recursive:true});fs.mkdirSync(path.join(tmp,'components/legal'),{recursive:true});
 fs.copyFileSync(path.join(root,'scripts/apply-v28-revenuecat.cjs'),path.join(tmp,'scripts/apply-v28-revenuecat.cjs'));
 const layout="import { LegalDocumentView, type DocumentKind } from './LegalDocumentView';\nfunction Gate(){if(status==='accepted'||status==='signedOut')return null;}";
 fs.writeFileSync(path.join(tmp,'components/legal/LegalAcceptanceGate.tsx'),layout);
 const run=()=>cp.execFileSync(process.execPath,[path.join(tmp,'scripts/apply-v28-revenuecat.cjs')],{encoding:'utf8'});
 run();const once=fs.readFileSync(path.join(tmp,'components/legal/LegalAcceptanceGate.tsx'),'utf8');
 assert.match(once,/RevenueCatIdentityBridge/);assert.match(once,/if\(status==='accepted'\)return <RevenueCatIdentityBridge \/>/);
 run();assert.equal(fs.readFileSync(path.join(tmp,'components/legal/LegalAcceptanceGate.tsx'),'utf8'),once);
 assert.equal(fs.readFileSync(path.join(tmp,'components/legal/LegalAcceptanceGate.tsx.v28.bak'),'utf8'),layout);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
const legal=read('lib/legal/legalCopy.ts');assert.match(legal,/2026-11-20\.2/);assert.match(legal,/RevenueCat/);
console.log('V28 PASS: entitlement policy, complimentary/expired grants, JWT account isolation, legal notice, UI parsing, consent-gated patch idempotence.');
