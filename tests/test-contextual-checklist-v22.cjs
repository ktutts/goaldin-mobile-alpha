// V22 smoke/regression: simplified truthful checklist and contextual, actionable coaching.
// No Supabase writes or external network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=x=>fs.readFileSync(path.join(root,x),'utf8');
const files=['app/goal/[id].tsx','app/goal/milestone/[milestoneId].tsx',
 'lib/checklistSimplicity.ts','lib/goalCoach.ts','supabase/functions/goal-coach/index.ts'];
for (const f of files) {
  const ast=ts.createSourceFile(f,read(f),ts.ScriptTarget.Latest,true,f.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  assert.equal(ast.parseDiagnostics.length,0,`${f}: ${ast.parseDiagnostics.map(x=>x.messageText).join(';')}`);
}
const mod={exports:{}};
const js=ts.transpileModule(read('lib/checklistSimplicity.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
Function('module','exports',js)(mod,mod.exports);
const c=mod.exports;
assert.deepEqual(c.checklistCounts(['One','Two','Three'],['One']),{total:3,checked:1,allChecked:false});
assert.deepEqual(c.checklistCounts(['One','Two','Three'],['One','Two','Three']),{total:3,checked:3,allChecked:true});
assert.deepEqual(c.checklistCounts([],[]),{total:0,checked:0,allChecked:false});
assert.deepEqual(c.checklistCounts(['A','A','B'],['A','B']),{total:2,checked:2,allChecked:true});
assert.equal(c.mustConfirmFinish(['One','Two'],['One','Two']),false,'No double confirmation for fully checked task list');
assert.equal(c.mustConfirmFinish(['One','Two'],['One']),true,'Incomplete work needs confirmation');
assert.equal(c.mustConfirmFinish([],[]),true,'Empty list is not proof of completion');
assert.equal(c.minimalChecklistPresentation({quiet:true,timed:false,count:3}),true);
assert.equal(c.minimalChecklistPresentation({quiet:false,timed:false,count:3}),true);
assert.equal(c.minimalChecklistPresentation({quiet:false,timed:true,count:3}),false);
assert.equal(c.minimalChecklistPresentation({quiet:false,timed:false,count:12}),false);
const main=read('app/goal/[id].tsx');
const workspace=read('app/goal/milestone/[milestoneId].tsx');
const server=read('supabase/functions/goal-coach/index.ts');
assert.match(main,/Tap a task when you have handled it/);
assert.match(main,/editingChecklistItems &&/);
assert.match(main,/EDIT LIST/);
assert.match(main,/ASK COACH →/);
assert.match(main,/ASK FOR HELP →/);
assert.match(main,/FINISH THIS CURRENT MOVE ✓/);
assert.match(main,/if \(ready\) \{ void completeMove\(nextPending.id\); return; \}/);
assert.match(main,/Some tasks are still unchecked/);
assert.match(main,/\.eq\('status', 'pending'\)\s*\.select\('id'\)\.single\(\)/);
assert.match(main,/Your checklist saves as you go\. Finishing the Move is a separate choice/);
assert.match(main,/if \(journeyStyle === 'checklist'\) return;/);
assert.match(workspace,/ASK COACH ABOUT THIS STEP →/);
assert.match(workspace,/currentMoveCoachHelp\.guidance/);
assert.match(workspace,/if \(steps\.length > 0 && !mustConfirmFinish\(steps, completedSteps\)\)/);
assert.match(workspace,/simpleChecklistUI \? `\$\{completedStepCount\} of \$\{steps\.length\} checked`/);
assert.match(workspace,/\? 'MOVE RECORDED' : '✦ PATH STONE EARNED'/);
assert.match(server,/Never respond ONLY with 'I've noted your concern'/);
assert.match(server,/When the person describes a difficult family conversation/);
assert.match(server,/Use Current Move, NEVER 'Next Move'/);
assert.match(server,/Do not send, share, save, schedule, mark progress, or alter the Path/);
console.log('PASS V22: checkbox save + optional list edits, finish once when checked, incomplete confirmation, quiet UI, immediate practical Coach help');
