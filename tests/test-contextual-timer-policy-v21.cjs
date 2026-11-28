/* GOAL'D IN V21: only execution that's meaningfully timed gets timer UI.
 * No network, notifications, activity recording or database writes.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const files = [
  'lib/smartTools/moveTimingPolicy.ts', 'lib/smartTools/analyzeMove.ts',
  'app/goal/[id].tsx', 'app/goal/milestone/[milestoneId].tsx',
  'supabase/functions/plan-goal/index.ts', 'supabase/functions/goal-coach/index.ts',
];
for (const rel of files) {
  const ast = ts.createSourceFile(rel, read(rel), ts.ScriptTarget.Latest, true,
    rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  assert.equal(ast.parseDiagnostics.length, 0, `Syntax in ${rel}: ${ast.parseDiagnostics.map(d => d.messageText).join('; ')}`);
}
const transpile = (s, file='test.ts') => ts.transpileModule(s, {
  fileName:file, compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText;
function load(relative, requireMock) {
  const out = {exports:{}};
  Function('module', 'exports', 'require', transpile(read(relative),relative))(out,out.exports,requireMock);
  return out.exports;
}
const timing = load('lib/smartTools/moveTimingPolicy.ts',()=>{throw Error('Timing policy has no dependencies')});
const tools = load('lib/smartTools/analyzeMove.ts', id => {
  assert.equal(id, './moveTimingPolicy'); return timing;
});
const funeral = {
  goalTitle:"Plan my Dad's funeral", milestoneTitle:'Arrange the funeral',
  nextMoveTitle:'Compile information for the funeral', estimatedMinutes:30,
  steps:['List any specific wishes your dad may have left regarding his funeral.',
  'Talk to family members about their preferences for the service.',
  'Collect information about potential venues, flowers, and any music or readings that could be included.'],
};
const scenarios = [
  [funeral,false,false,'sensitive'],
  [{goalTitle:'Get documents ready',nextMoveTitle:'Collect paperwork',estimatedMinutes:30,steps:['Call and request copies']},false,false,'administrative'],
  [{goalTitle:'Restore my truck',nextMoveTitle:'Research the brake kit',estimatedMinutes:30,steps:['Compare parts']},false,false,'administrative'],
  [{goalTitle:'Get better at 5K',nextMoveTitle:'Choose my next running session',estimatedMinutes:15,steps:['Compare sessions']},false,false,'administrative'],
  [{goalTitle:'Family reunion',nextMoveTitle:'Contact guests',estimatedMinutes:30,steps:['Call family members']},false,false,'administrative'],
  [{goalTitle:'Run a 5K',nextMoveTitle:'Run for 20 minutes',estimatedMinutes:20,steps:['Warm up for 5 minutes','Run for 10 minutes','Cool down for 5 minutes']},true,true,'timed-activity'],
  [{goalTitle:'Practice guitar',nextMoveTitle:'Practice guitar chords',estimatedMinutes:15,steps:['Play through chords for 15 minutes']},true,true,'timed-activity'],
  [{goalTitle:'Fitness',nextMoveTitle:'Go for a 30-minute walk',estimatedMinutes:30,steps:['Stay comfortable']},true,true,'timed-activity'],
  [{goalTitle:'Reading habit',nextMoveTitle:'Read for 20 minutes',estimatedMinutes:20,steps:['Read a book']},true,true,'explicit-timer'],
  [{goalTitle:'Research an idea',nextMoveTitle:'Research suppliers using a timer',estimatedMinutes:30,steps:['Set a timer for 30 minutes']},true,true,'explicit-timer'],
  [{goalTitle:'Exercise',nextMoveTitle:'Stretch gently',estimatedMinutes:30,steps:['Stretch carefully']},true,false,'timed-activity'],
  [{goalTitle:'Improve rowing endurance',nextMoveTitle:'Rowing for 15 minutes',estimatedMinutes:15,steps:['Row at a comfortable pace for 15 minutes']},true,true,'timed-activity'],
  [{goalTitle:'Music',nextMoveTitle:'Practice guitar',estimatedMinutes:30,steps:['Start with chords']},true,false,'timed-activity'],
  [{goalTitle:'Event planning',nextMoveTitle:'Arrange flowers',estimatedMinutes:30,steps:['Get a quote']},false,false,'administrative'],
];
for (const [context, timer, showMinutes, reason] of scenarios) {
  const result = timing.getMoveTimingPolicy(context);
  assert.equal(result.offerTimer,timer,`Timer policy for ${context.nextMoveTitle}`);
  assert.equal(result.showEstimatedMinutes,showMinutes,`Estimate policy for ${context.nextMoveTitle}`);
  assert.equal(result.reason,reason,`Reason for ${context.nextMoveTitle}`);
  const actualSuggestions = tools.analyzeMove({...context,availableDevices:[]});
  if (!timer) {
    assert(!actualSuggestions.some(x=>x.type==='timer'),`Suggested a timer for ${context.nextMoveTitle}`);
    assert.equal(tools.getMoveToolProfile({...context,availableDevices:[]}).heartRate,false);
  }
}
const gui = read('app/goal/milestone/[milestoneId].tsx');
assert.match(gui,/timingPolicy\.showEstimatedMinutes\s*\?/);
assert.match(gui,/timingPolicy\.offerTimer && \(!recommendsConnected/);
assert.match(gui,/timingPolicy\.offerTimer && showTimerMenu/);
assert.match(gui,/timingPolicy\.mayStartEstimatedTimer && nextMove &&/);
assert.match(gui,/timingPolicy\.offerTimer && \(timerSuggestion\?\.timerStages/);
assert.match(gui,/timingPolicy\.reason !== 'sensitive'/);
assert.match(read('app/goal/[id].tsx'),/displayedMoveTiming\.showEstimatedMinutes/);
assert.match(read('app/goal/[id].tsx'),/displayedMoveTiming\.offerTimer && preparedWorkoutPreview/);
assert.match(read('supabase/functions/goal-coach/index.ts'),/Do not suggest arbitrary timer lengths/);
// Server guard protects new data from inheriting guessed planning time.
const serverSource = read('supabase/functions/plan-goal/index.ts');
const serverAst = ts.createSourceFile('server.ts',serverSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const wanted=['normalizeAIResponse'];
const functions=serverAst.statements.filter(x=>ts.isFunctionDeclaration(x)&&wanted.includes(x.name?.text)).map(x=>x.getText(serverAst)).join('\n');
const m={exports:{}};
Function('module','exports',transpile(functions+'\nmodule.exports={normalizeAIResponse};','server.ts'))(m,m.exports);
function checkPlan(title, moveTitle, steps, minutes, expectedMinutes, style='checklist') {
  const intent={kind:'finite',pathStyle:style};
  const res=m.exports.normalizeAIResponse({pathReachesOutcome:true,milestones:[{
    title:'Handle this milestone',description:'Reached when work confirmed',nextMove:{title:moveTitle,estimatedMinutes:minutes,steps}
  }]},title,'',intent);
  assert(res,`Normalized plan for ${moveTitle}`);
  assert.equal(res.firstMove.estimatedMinutes,expectedMinutes,`Server saved estimated minutes on ${moveTitle}`);
}
checkPlan("Plan my Dad's funeral",'Compile information for the funeral',funeral.steps,30,null);
checkPlan('Restore my truck','Research brake kits',['Compare parts','Get quotes','Record decision'],30,null);
checkPlan('Run 5K','Run for 20 minutes',['Warm up for 5 minutes','Run for 10 minutes','Cool down for 5 minutes'],20,20,'guided');
checkPlan('Read daily','Read for 20 minutes',['Read a chapter','Record the book','Continue tomorrow'],20,20);
console.log('PASS V21: existing sensitive arrangement hides time & timer, admin un-timed, real run/guitar/read timers remain, client UI guarded, server normalizes estimates');
