/* GOAL'D IN V20. No live requests or database writes in this test. */
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const files = ['lib/goalSupport.ts', 'lib/goalCoach.ts', 'app/goal/[id].tsx',
  'app/goal/milestone/[milestoneId].tsx', 'supabase/functions/goal-coach/index.ts'];
for (const file of files) {
  const ast = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  assert.equal(ast.parseDiagnostics.length, 0, `Parse error in ${file}`);
}
const transpile = (rel) => ts.transpileModule(read(rel), {
  fileName: rel, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function loadModule(rel, requireMock) {
  const mod = {exports: {}};
  Function('module', 'exports', 'require', transpile(rel))(mod, mod.exports, requireMock);
  return mod.exports;
}
const support = loadModule('lib/goalSupport.ts', () => {throw Error('Unexpected dependency')});
assert.equal(support.chooseGoalSupportTone("Plan Dad's funeral", 'checklist'), 'quiet');
assert.equal(support.chooseGoalSupportTone('Restore my truck', 'checklist'), 'practical');
assert.equal(support.chooseGoalSupportTone('Improve my 5K time', 'guided'), 'encouraging');
assert.match(support.confirmedMoveAcknowledgement({goalTitle:"Plan Dad's funeral",moveTitle:'Contact service provider'}),/Recorded:/);
assert.doesNotMatch(support.confirmedMoveAcknowledgement({goalTitle:"Plan Dad's funeral",moveTitle:'Contact service provider'}),/nice work|Path Stone|gold|award|streak|congrat/i);
assert.match(support.confirmedMoveAcknowledgement({goalTitle:'Run 5K', moveTitle:'Run today'}),/Path Stone/);
const detail = read('app/goal/[id].tsx');
const workspace = read('app/goal/milestone/[milestoneId].tsx');
const server = read('supabase/functions/goal-coach/index.ts');
assert.match(detail, /ASK COACH →/);
assert.match(detail, /ASK COACH FOR HELP WITH THIS CURRENT MOVE/);
assert.match(detail, /ASK FOR HELP →/);
assert.match(detail, /OPEN WORKSPACE & TOOLS/);
assert.match(workspace,/if \(!quietRecognition\) playGoalItFeedback\(\)/);
assert.match(server,/mode === 'move-assist'/);
assert.match(server,/Do not send, share, save, schedule, mark progress, or alter the Path/);
assert.match(server,/Return ONLY JSON: \{"guidance"/);

let owned = true, invocation = null, writes = 0;
const supabase = {
  auth: { getUser: async () => ({ data: {user:{id:'owner'}} ,error: null}) },
  from: (table) => ({
    select() {return this}, eq() {return this}, order() {return this}, limit() {return this},
    async maybeSingle() {
      if (table === 'goals') return {data: owned ? {id:'goal-1'} : null, error:null};
      if (table === 'events') return {data:{metadata:{
        title:"Plan Dad's funeral", goal_context:{path_style:'checklist',stated_goal:"Plan Dad's funeral"}, when_context:{}
      }}, error:null};
      return {data:null,error:null};
    },
    update() {writes++;throw Error('No app state changes allowed')},
    insert() {writes++;throw Error('No app state changes allowed')},
  }),
  functions: {invoke: async(name,args) => {
    invocation = {name,args};
    return {error:null,data:{guidance:'Call to ask what information is needed before you make decisions.',
      suggestedActions:['Write down the questions', 'Ask what can wait']}};
  }},
};
const coach = loadModule('lib/goalCoach.ts', (id) => {
  if (id === '@/lib/supabase') return {supabase};
  if (id === '@/lib/goalSupport') return support;
  throw Error('Unexpected module '+id);
});
(async () => {
  owned = false;
  assert.equal(await coach.getMoveAssistance({goalId:'goal-1',goalTitle:"Plan Dad's funeral",moveTitle:'Arrange service',item:'Ask about dates'}),null);
  assert.equal(invocation,null, 'Do not call the model without authenticated goal ownership');
  owned = true;
  const data = await coach.getMoveAssistance({goalId:'goal-1', goalTitle:"Plan Dad's funeral",
    moveTitle:'Arrange service', item:'Contact funeral home', completedItems:['Checked known wishes']});
  assert.ok(data && data.suggestedActions.length===2);
  assert.equal(invocation.name,'goal-coach');
  assert.equal(invocation.args.body.mode,'move-assist');
  assert.equal(invocation.args.body.item,'Contact funeral home');
  assert.equal(invocation.args.body.goalContext.supportTone,'quiet');
  assert.deepEqual(invocation.args.body.completedItems,['Checked known wishes']);
  assert.equal(writes,0,'Read-only assistance must not change Supabase records');
  console.log('PASS V20: quiet/practical/encouraging tone, task/Move help, owner check, read-only, Circle explicit');
})().catch(err=>{console.error(err); process.exitCode=1});
