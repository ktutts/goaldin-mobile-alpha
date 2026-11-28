const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const files=['components/WhatCanHelp.tsx','lib/resourceMatch.ts','lib/resourceShelf.ts',
  'app/goal/[id].tsx','app/discover.tsx','supabase/functions/goal-coach/index.ts'];
for(const filename of files){
  const tree=ts.createSourceFile(filename,read(filename),ts.ScriptTarget.Latest,true,
    filename.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  assert.equal(tree.parseDiagnostics.length,0,`${filename} parses: ${JSON.stringify(tree.parseDiagnostics)}`);
}
const source=read('lib/resourceMatch.ts');
const transpiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2021,module:ts.ModuleKind.CommonJS}}).outputText;
const virtualModule={exports:{}};
vm.runInNewContext(transpiled,{module:virtualModule,exports:virtualModule.exports,URL,encodeURIComponent,console});
const m=virtualModule.exports;
assert.equal(m.classifyTopic('Planning my dad\'s funeral'),'personal');
assert.equal(m.classifyTopic('Restore my 68 Chevy truck'),'repair');
assert.equal(m.classifyTopic('Volunteer at a food pantry'),'service');
assert.equal(m.classifyTopic('Train for a 5K'),'fitness');
assert.equal(m.resourceOptions('Volunteer', 'todo')[0].id,'opportunities');
assert.equal(m.resourceOptions('Funeral arrangements','goal')[0].id,'knowledge');
assert.equal(m.resourceOptions('Rebuild Chevy truck','move')[0].id,'knowledge');
assert.equal(m.resourceOptions('Learn guitar','idea')[0].id,'knowledge');
assert.equal(m.resourceOptions('', 'idea',7).length,7);
const just=m.resourceOptions('Volunteer near me','idea')[0];
assert.equal(m.directoryUrl(just,'secret details'),'https://www.justserve.org/');
const maps=m.resourceOptions('Fix a truck','todo',7).find(v=>v.id==='places');
assert(m.directoryUrl(maps,'auto repair shops near me').includes('auto%20repair%20shops'));
assert(!m.directoryUrl(maps,'').includes('Fix a truck'));
for(const bad of ['javascript:alert(1)','http://example.com','ftp://example.com','https://localhost/','https://example.com/space here','']){
  assert.equal(m.validResourceUrl(bad),null,bad);
}
assert.equal(m.validResourceUrl('https://www.justserve.org/'),'https://www.justserve.org/');
// Shelf writes are local-only; no Goal, Circle, or Supabase write API present.
const shelf=read('lib/resourceShelf.ts');
assert(!/\.from\(|\.functions\.invoke|\.insert\(|\.update\(/.test(shelf));
const ui=read('components/WhatCanHelp.tsx');
assert.match(ui,/ASK COACH WHY THIS MAY FIT/);
assert.match(ui,/mode:'resource-fit'/);
assert.match(ui,/includeWording&&activeSubject/);
assert.match(ui,/SAVE THIS RESOURCE SEARCH/);
assert.match(ui,/SAVE LINK/);
assert.match(ui,/REVIEW FIRST/);
assert.match(ui,/shareGoalId:goalId,shareKind:'help'/);
assert.match(ui,/Saved only to this account on this device/);
assert.match(ui,/Quick items are saved only on this device/);
assert.match(ui,/Marking one done does not earn progress/);
const firstEffect=ui.slice(ui.indexOf('useEffect(()=>'),ui.indexOf('async function openDirectory()'));
assert(!firstEffect.includes("supabase.functions.invoke('goal-coach'"));
const edge=read('supabase/functions/goal-coach/index.ts');
const block=edge.slice(edge.indexOf("mode === 'resource-fit'"),edge.indexOf("mode === 'volunteer-fit'"));
assert.match(block,/auth\.getUser/);
assert.match(block,/\.eq\('user_id',identity\.user\.id\)/);
assert.match(block,/goalId/);
assert.match(block,/optInWording/);
assert.match(block,/NO browsing or live directory/);
assert(!/\.insert\(|\.update\(|\.upsert\(/.test(block));
assert.match(read('app/discover.tsx'),/<WhatCanHelp subject=\{title\} contextKind="idea" allowQuickEntry/);
assert.match(read('app/goal/[id].tsx'),/<WhatCanHelp subject=\{`\$\{goal\.title\} — \$\{nextPending\.title\}`\} contextKind="move" goalId=\{goalId\}/);
console.log('V24 resource relevance, URL safety, privacy gates, syntax, and UI source tests passed.');
