const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
let ts;try{ts=require('typescript')}catch{ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript')}
process.chdir(path.resolve(__dirname,'..'));
const files=['lib/discoveryCollection.ts','components/DiscoveryTogether.tsx','app/discover.tsx','app/connected-devices.tsx'];
const compiled={};for(const f of files){const result=ts.transpileModule(fs.readFileSync(f,'utf8'),{fileName:f,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});assert.equal(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,f);compiled[f]=result.outputText;}
const mod={exports:{}};new Function('module','exports',compiled[files[0]])(mod,mod.exports);
const {discoveryCollectionKey,parseCollection,saveDiscovery,markExperienced,invitationText}=mod.exports;
const idea={title:'Visit a garden',body:'Enjoy nature',detail:'Explore a walking path',whyYou:'PRIVATE COACH CONTEXT'};
const at='2026-11-26T12:00:00Z';
assert.notEqual(discoveryCollectionKey('userA'),discoveryCollectionKey('userB'));
assert.deepEqual(parseCollection(null),[]);assert.throws(()=>parseCollection('{'));assert.throws(()=>parseCollection('[null]'));
const saved=saveDiscovery([],idea,at);assert.equal(saved.length,1);assert.equal(saved[0].experiencedAt,undefined);assert.equal(saved[0].whyYou,undefined);
assert.equal(saveDiscovery(saved,idea,at).length,1);assert.deepEqual(parseCollection(JSON.stringify(saved)),saved);
const done=markExperienced(saved,idea,at);assert.equal(done[0].experiencedAt,at);assert.equal(saved[0].experiencedAt,undefined);assert.equal(markExperienced(done,idea,'later')[0].experiencedAt,at);assert.equal(markExperienced([],idea,at).length,1);
const plain=invitationText(idea.title);assert(plain.includes('Visit a garden'));assert(!plain.includes(idea.detail));assert(!plain.includes('enter my code'));assert(invitationText(idea.title,'ABC123').includes('ABC123'));assert(!invitationText(idea.title,'ABC123').includes('PRIVATE COACH CONTEXT'));
const c=fs.readFileSync(files[1],'utf8');assert(c.includes('Share.share({message:invitationText(item.title,code)})'));assert(c.includes('if(ownerRef.current!==owner)'));assert(c.includes('this saves a private memory')||c.includes('This saves a private memory'));assert(c.includes('Share + Circle code'));assert(!c.includes("from('wins')"));
const d=fs.readFileSync(files[2],'utf8');assert(d.includes('<DiscoveryTogether idea='));assert(d.includes('<KeyboardModalBody typingBar>'));assert(d.includes('recordWin'));assert(d.includes('findRealOptions'));assert(d.includes('makeGoal'));
const w=fs.readFileSync(files[3],'utf8');assert(w.includes("id:'whoop'"));assert(w.includes('not connected'));assert(w.includes('live:false,records:false'));assert(w.includes('rejoin-whoop'));
const eas=JSON.parse(fs.readFileSync('eas.json','utf8'));assert(eas.build.production);const cfg=JSON.parse(fs.readFileSync('app.json','utf8')).expo;assert(cfg.ios.bundleIdentifier&&cfg.android.package);
console.log('V49P PASS: collection save/deduplicate/complete and account keys, invitation privacy, four-file syntax, existing Discovery actions retained, WHOOP guide and dual build config guards. Runtime UI, full typecheck and actual builds pending.');
