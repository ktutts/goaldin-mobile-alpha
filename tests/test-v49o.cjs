const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
let ts;try{ts=require('typescript')}catch{ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript')}
process.chdir(path.resolve(__dirname,'..'));
const files=['supabase/functions/shared/checkin-focus.ts','supabase/functions/goal-coach/index.ts','components/KeyboardModalBody.tsx','app/today.tsx','app/goal/[id].tsx','app/goal/milestone/[milestoneId].tsx','lib/freeDailyReport.ts'];
const source=Object.fromEntries(files.map(f=>[f,fs.readFileSync(f,'utf8')]));
function compile(f){const result=ts.transpileModule(source[f],{fileName:f,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});assert.equal(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,f);return result.outputText;}
for(const f of files)compile(f);
function load(f){const m={exports:{}};new Function('module','exports',compile(f))(m,m.exports);return m.exports;}
const {focusCheckinGoals}=load(files[0]);
const goals=[{id:'a',title:"Plan my dad's funeral",scheduledTimes:['10:00']},{id:'b',title:'Improve my 5K time',scheduledTimes:['17:00']},{id:'c',title:'Learn guitar',scheduledTimes:[]}];
assert.deepEqual(focusCheckinGoals(goals,'I played football this morning','What should I do to recover and feel less sore tomorrow?'),[]);
assert.deepEqual(focusCheckinGoals(goals,'I played football this morning',''),[]);
assert.deepEqual(focusCheckinGoals(goals,'I was working on funeral arrangements','How do I recover after football?'),[]);
assert.deepEqual(focusCheckinGoals(goals,'','Help me with the funeral').map(g=>g.id),['a']);
assert.deepEqual(focusCheckinGoals(goals,'','What is on my schedule today?').map(g=>g.id),['b']);
assert.deepEqual(focusCheckinGoals(goals,'I want to practice guitar','').map(g=>g.id),['c']);
assert.deepEqual(focusCheckinGoals(goals,'','Help me improve my 5K').map(g=>g.id),['b']);
assert.deepEqual(focusCheckinGoals(goals,'Played football this morning\nIt is midday. Recognize only actual recorded progress, without assuming no log means no effort. Suggest one practical way and one meaningful, optional step toward my goals.',''),[]);
const {composeDailyCoachNote,emptyFreeDailyReport}=load(files[6]);
for(const moment of ['today','midday','evening']){const note=composeDailyCoachNote('Played football this morning',emptyFreeDailyReport(),moment);assert(note.includes('Played football this morning'));assert(!note.includes('and one meaningful, optional step toward an existing goal'));assert(!note.includes('and one realistic way to approach my goals'));}
const server=source[files[1]],today=source[files[3]],goal=source[files[4]],move=source[files[5]],keyboard=source[files[2]];
assert(server.includes('focusCheckinGoals(candidateGoals, reportedNote, followUp)'));assert(server.includes('NOT when the person\'s reported activity occurred'));assert(server.includes('LATEST USER DIRECTION'));assert(server.includes('if (draftKind || userDirection)'));assert(server.includes('userDirection, draftKind, kneeReadiness'));assert(today.includes('reportedNote: kind ==='));assert(today.includes('<KeyboardModalBody typingBar>'));
assert(goal.includes('ASK COACH TO DEVELOP MY MOVE'));assert(goal.includes('ASK COACH TO DEVELOP THIS MILESTONE'));assert(goal.includes("draftKind: 'milestone'"));assert(goal.includes('i === index && item === phase'));assert(goal.includes('key={i} style={{ borderWidth: 1, borderColor: chosen'));assert(!goal.includes('key={`${i}-${phase.title}`}'));
assert(move.includes('userDirection: direction'));assert(move.includes('SEND MY IDEA TO COACH'));assert(move.includes('draftDirection !== postMovePreference.trim()'));assert(move.includes('setDraftDirection(direction)'));assert(move.includes('Your new idea has not been sent to Coach'));
assert(goal.includes('<KeyboardModalBody typingBar>')&&move.includes('<KeyboardModalBody typingBar>'));assert(keyboard.includes("Keyboard.addListener('keyboardDidShow'"));assert(keyboard.includes('<DoneTyping/>'));
console.log('V49O PASS: relevance selection with morning/recovery and unrelated sensitive goal cases, legacy check-in prompt removal, draft approval and stable editor source guards, keyboard wrappers and seven-file syntax. Live AI replies, full typecheck and physical keyboard tests still required.');
