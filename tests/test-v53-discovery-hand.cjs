const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),ts=require('typescript');
process.chdir(path.resolve(__dirname,'..'));
const files=['app/discover.tsx','app/today.tsx','lib/discoveryHand.ts'];
const [screen,today,helper]=files.map(f=>fs.readFileSync(f,'utf8'));
const outputs=files.map(f=>{const r=ts.transpileModule(fs.readFileSync(f,'utf8'),{fileName:f,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],f);return r.outputText;});
const mod={exports:{}};new Function('module','exports',outputs[2])(mod,mod.exports);
const {buildDiscoveryHand,cards,interests}=mod.exports;
const initial=buildDiscoveryHand(null,[]);assert.equal(initial.length,3);assert.equal(new Set(initial.map(x=>x.card.interest)).size,3);assert.deepEqual(initial.map(x=>x.slot),['match','adjacent','different']);assert(initial[0].why.includes('not a prediction'));
for(const i of interests){const hand=buildDiscoveryHand(i.id,[]);assert.equal(hand[0].card.interest,i.id);assert.equal(new Set(hand.map(x=>x.card.interest)).size,3);assert(hand[0].why.includes('direction you chose'));}
const done={title:'Learn a few chords',experiencedAt:'2026-11-27'};const saved={title:'Explore a new trail'};const learned=buildDiscoveryHand(null,[done,saved,saved]);assert.equal(learned[0].card.interest,'creative');assert.notEqual(learned[0].card.title,done.title);assert.equal(buildDiscoveryHand('food',[done])[0].card.interest,'food');
assert(!buildDiscoveryHand(null,[{title:'A completely unrelated private goal'}])[0].why.includes('saved'));
assert(!buildDiscoveryHand(null,[],[initial[0].card.id]).some(x=>x.card.id===initial[0].card.id));assert.deepEqual(buildDiscoveryHand(null,[],cards.map(x=>x.id)),[]);
for(const c of cards){assert(c.steps.length>=2&&c.steps.length<=3);assert(c.time&&c.cost&&c.search);}
for(const x of ['discoveryCollectionKey(handOwner)','handHistory.owner===handOwner','setHiddenCards','openCurated(card)','<DiscoveryTogether idea={null}/>','<ShareExperienceButton','prepareDiscoveryExperience','createDiscoveryGoal','FIND A REAL WAY TO DO THIS','Illustrative pictures','OPEN MEAL PLANNER','curated?.search'])assert(screen.includes(x),x);
assert(today.includes("router.push('/discover')"));assert(today.includes('onPress={openMysteryDiscovery}'));assert(today.includes('FIND NEARBY'));assert(!helper.includes('supabase')&&!helper.includes('fetch('));
console.log('V53 PASS: curated match/adjacent/different, explicit interest override, completion weighted above saves, duplicate history, hidden-card reset path, no new network calls in ranking, source syntax and existing action links. Native UI/live services untested.');
