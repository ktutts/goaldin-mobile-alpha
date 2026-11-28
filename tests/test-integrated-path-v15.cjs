// New additive checks for the integrated Path / Circle / activity changes.
// No database writes: only a simulated Supabase API and TypeScript parsing.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript'),root=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const screen=read('app/goal/[id].tsx');
const workspace=read('app/goal/milestone/[milestoneId].tsx');
const circle=read('app/circle.tsx');
for (const filename of ['app/goal/[id].tsx','app/goal/milestone/[milestoneId].tsx','app/circle.tsx']) {
  const tree=ts.createSourceFile(filename,read(filename),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  assert.equal(tree.parseDiagnostics.length,0,`${filename} should parse`);
}
assert.match(screen,/\.from\('activity_sessions'\)[\s\S]*\.eq\('user_id', userId\)/);
assert.match(screen,/progress=\{pathProgress\} sessions=\{pathSessions\}/);
assert.match(screen,/!completedMoveIds\.has\(session\.action_id \?\? ''\)/);
assert.match(screen,/Move not marked complete/);
assert.match(screen,/shareKind: 'help', shareMove: nextPending\.title/);
assert.match(circle,/setNote\(suggestedNote\.slice\(0, 160\)\)/);
assert.match(circle,/invite_goal_teammate/);
assert.match(circle,/Message they receive/);
assert.match(circle,/if \(incomingMove && note\.includes\(incomingMove\)\)/);
assert.match(circle,/The recipient can read your message even with title-only Path access/);

const start=workspace.indexOf('async function approveProgram()');
const end=workspace.indexOf('\n  useEffect(() => {\n    if (!endAt)',start);
assert(start>=0&&end>start);
const fragment=workspace.slice(start,end);
const js=ts.transpileModule(fragment,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;

function harness({duplicateStage=false,failActions=false,sameStageOnly=false}={}) {
  const existing=[{id:'current',title:'Build endurance',status:'active',position:0}];
  if (duplicateStage) existing.push({id:'other',title:'Build 5K pace',status:'pending',position:1});
  const phases=sameStageOnly?[{title:'Build endurance',description:'Practice regularly',moves:[{title:'Run today',steps:['Warm up','Run comfortably'],minutes:20}]}]:[
    {title:'Build endurance',description:'Practice regularly',moves:[{title:'Run today',steps:['Warm up','Run comfortably'],minutes:20}]},
    {title:'Build 5K pace',description:'Reached when: several appropriate sessions',moves:[{title:'Pace session',steps:['Warm up','Practice pace','Cool down'],minutes:30}]},
    {title:'Confirm stronger time',description:'Reached when: confirmed comparable result',moves:[{title:'Record a time',steps:['Complete chosen effort','Record actual time'],minutes:null}]},
  ];
  const writes={stages:[],moves:[],events:[],deleted:[],alerts:[],guidance:[]};
  function from(t){
    const query={
      select(){return query;},eq(){return query;},order(){return t==='milestones' ? Promise.resolve({data:existing,error:null}):query;},single(){return Promise.resolve({data:{status:'active'},error:null});},then(res,rej){return Promise.resolve({data:t==='actions'?[]:existing,error:null}).then(res,rej);},
      insert(input){
        if(t==='milestones'){
          writes.stages.push(...input);
          const inserted=input.map((r,i)=>({id:'new-stage-'+i,position:r.position}));
          return {select(){return Promise.resolve({data:inserted,error:null})}};
        }
        if(t==='actions'){
          writes.moves.push(...input);
          return Promise.resolve({error:failActions?{message:'Simulated action insert failure'}:null});
        }
        if(t==='events') {writes.events.push(input);return Promise.resolve({error:null});}
        throw Error('Unexpected insert '+t);
      },
      delete(){return {in(k,ids){writes.deleted.push(...ids);return {eq(){return Promise.resolve({error:null})}}}};},
    };
    return query;
  }
  const env={
    supabase:{auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from},
    milestone:{id:'current',goal_id:'goal-a'},
    programDraft:{phases},
    selectedProgramMoves:phases.flatMap((p,i)=>p.moves.map((m,j)=>`${i}:${j}`)),
    programSaveLock:{current:false},
    setProgramSaving:()=>{},setGuidanceResponse:(m)=>writes.guidance.push(m),
    setSelectedProgramMoves:()=>{},setProgramDraft:()=>{},
    Alert:{alert:(...args)=>writes.alerts.push(args)},
    console:{error:()=>{},warn:()=>{}},Promise,Set,Map,Math,String,Number,Error,
  };
  vm.runInNewContext(js+'\nthis.executeProgram = approveProgram;',env);
  return {run:env.executeProgram,writes};
}
(async()=>{
  let h=harness(); await h.run();
  assert.equal(h.writes.alerts.length,0);
  assert.equal(h.writes.stages.length,2,'two future milestones created');
  assert(h.writes.stages.every(s=>s.status==='pending'));
  assert.deepEqual(Array.from(h.writes.moves.map(m=>m.milestone_id)),['current','new-stage-0','new-stage-1']);
  assert(h.writes.moves.every(m=>m.status==='pending'));
  assert.equal(h.writes.events.length,1);
  h=harness({sameStageOnly:true});await h.run();
  assert.equal(h.writes.stages.length,0,'matching active phase should not add artificial milestone');
  assert.equal(h.writes.moves.length,1);
  assert.equal(h.writes.moves[0].milestone_id,'current');
  h=harness({duplicateStage:true});await h.run();
  assert.equal(h.writes.stages.length,0,'existing milestone title should block duplicate plan');
  assert.equal(h.writes.alerts.length,1);
  h=harness({failActions:true});await h.run();
  assert.equal(h.writes.deleted.length,2,'staged milestones rolled back on action write failure');
  assert.equal(h.writes.alerts.length,1);
  console.log('PASS V15: Path/Circle source, future milestones, practice-phase reuse, duplicate rejection, rollback');
})().catch(e=>{console.error(e);process.exitCode=1});
