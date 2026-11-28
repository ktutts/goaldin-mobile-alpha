const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm'),cp=require('node:child_process'),os=require('node:os'),path=require('node:path');
const ts=require('typescript');
const app=fs.readFileSync('app/goal/milestone/[milestoneId].tsx','utf8'),relay=fs.readFileSync('tv-preview/local-relay.mjs','utf8'),html=fs.readFileSync('tv-preview/index.html','utf8');
for(const s of [app,relay,html])assert(s.includes('GOALDIN_V46B_ACTIVITY_CLOCK'));
const parsed=ts.createSourceFile('milestone.tsx',app,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);assert.equal(parsed.parseDiagnostics.length,0,parsed.parseDiagnostics.map(x=>x.messageText).join('; '));
const transpiled=ts.transpileModule(app,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(transpiled.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
assert.equal(cp.spawnSync(process.execPath,['--check','tv-preview/local-relay.mjs']).status,0);
const script=html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i)[1];new vm.Script(script);
assert.equal((app.match(/SAVE CONFIRMED 5K TIME/g)||[]).length,1);assert(!app.includes('SAVE CONFIRMED 5K FINISH'));
assert(app.includes('!distanceRunMove && timingPolicy.offerTimer && showTimerMenu'));
assert(app.includes('RESET WORKOUT TIMER'));assert(app.includes('END & RESET TIMER'));assert(app.includes('CANCEL START ·'));
assert(relay.includes("const host='127.0.0.1'"));assert(app.includes('GOALDIN_V46C_RUN_PAUSE'));assert(app.includes('RESUME '+"'"+'+activityNoun'));assert(app.includes('PAUSE '+"'"+'+activityNoun'));assert(app.includes('FINISH '+"'"+'+activityNoun'));assert(!app.includes("},'Run');"));assert(!app.includes('simulatedBpm:heartBpm'));
// Execute the new classifier from the real screen, not a duplicate implementation.
assert(app.includes('GOALDIN_V47_PURPOSE_ROUTING'));
const route=vm.runInNewContext(ts.transpileModule(app.slice(app.indexOf('function runDistanceKind('),app.indexOf('// GOALDIN_V46E_ACTIVE_ZONE:'))+'\nclassifyWorkoutTitle',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
for(const [title,kind,clock,seconds] of [['Run one mile','run','distance',null],['Run a Timed 5K','run','distance',null],['Row 2000 meters','row','distance',null],['Row 2,000 meters','row','distance',null],['Walk 2 miles','walk','distance',null],['Cycle 10 km','cycle','distance',null],['Swim 500 meters','swim','distance',null],['Row for 20 minutes','row','duration',1200],['Run for 30 minutes','run','duration',1800],['Row 6 x 500 m','row','guided',null],['Run 6 x 400 m intervals','run','guided',null],['Row 20 minutes then run','row','review',null]]){const r=route(title);assert.equal(r.kind,kind,title);assert.equal(r.clock,clock,title);assert.equal(r.seconds,seconds,title)}
for(const title of ['Plan a 5K run','Choose my running shoes','Learn rowing technique','Buy a bike','Prepare a funeral','Row technique drills'])assert.equal(route(title),null,title);
assert(app.includes('ASK COACH FOR A DIFFERENT SESSION'));assert(app.includes('workoutProposal?.identity!==moveIdentityRef.current'));assert(app.includes('APPROVE CURRENT MOVE CHANGE'));assert(app.includes('explicitWorkoutSeconds!==null) startTimer(explicitWorkoutSeconds)'));assert(app.includes('actual distance (enter if known)'));assert(app.includes('runClockRef.current!==null || secondsLeft>0'));

// Execute actual sender's state calculation and body expression, with injected clock.
const sender=app.slice(app.indexOf('     const starterRemainingMs='),app.indexOf('     try {\n       const response = await fetch(`${LOCAL_DISPLAY_RELAY}/api/state`'));
const body=app.match(/body:JSON\.stringify\((\{kind:'emulator_workspace',timer:[\s\S]*?simulatedBpm:d\.demoBpm,simulatedZone:d\.demoZone\})\),/)[1];
function packet(d,starterEnd,now){return vm.runInNewContext(ts.transpileModule(sender+'\nJSON.stringify('+body+')',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{d,starterEndRef:{current:starterEnd},Date:{now:()=>now}});}
const idle={endAt:null,secondsLeft:0,done:false,demoBpm:null,demoZone:'unavailable',stopwatchStartedAt:null,stopwatchFinishedSeconds:null,stopwatchPaused:false};
const clockSource=app.slice(app.indexOf('type RunClock ='),app.indexOf('type ProgressEntryType ='));
const clockTest=vm.runInNewContext(ts.transpileModule(clockSource+'\n;({runElapsedMs,pauseRunClock,resumeRunClock,decodeRunClock})',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
const c={originalStartedAt:1000,runningSince:1000,accumulatedMs:0,actionId:'move',goalId:'goal'};
const p1=clockTest.pauseRunClock(c,8250);assert.equal(clockTest.runElapsedMs(p1,208250),7250);
const restored=clockTest.decodeRunClock(JSON.stringify(p1),208250);assert.equal(restored.runningSince,null);assert.equal(restored.actionId,'move');
const r1=clockTest.resumeRunClock(restored,208250);assert.equal(clockTest.runElapsedMs(r1,209000),8000);assert.equal(r1.originalStartedAt,1000);
const p2=clockTest.pauseRunClock(r1,209000);assert.equal(clockTest.runElapsedMs(p2,400000),8000);
const r2=clockTest.resumeRunClock(p2,400000);assert.equal(clockTest.runElapsedMs(r2,401500),9500);assert.equal(r2.originalStartedAt,1000);
assert.equal(clockTest.decodeRunClock('1000',5000).runningSince,1000);
assert.equal(clockTest.decodeRunClock('bad',5000),null);
assert(app.includes('GOALDIN_V46D_MOVE_CLOCK'));
assert(app.includes('recommendsConnected && !distanceRunMove && <View style={s.workoutLiveCard}'));
assert(app.includes('fiveKRunMove && runClock===null && starterSecondsLeft===null && renderFiveKResult()'));
assert(app.indexOf('onPress={() => void askCoachForCurrentTask()}') < app.indexOf('ELAPSED TIME</Text>',app.indexOf('onPress={() => void askCoachForCurrentTask()}')) || app.indexOf('onPress={() => void askCoachForCurrentTask()}') < app.indexOf("'GET READY':'ELAPSED TIME'"));
const classify=vm.runInNewContext(ts.transpileModule(app.slice(app.indexOf('function runDistanceKind('),app.indexOf('type ProgressEntryType ='))+'\nrunDistanceKind',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
for(const title of ['Run a Timed 5k','Run 5 km','Run 5000 m','5K time trial'])assert.equal(classify(title),'5k',title);
for(const title of ['Run one mile','Run 1 mile','Jog 2 km','Run 2 miles','Run a mile','Run a recovery mile','Run 10.5 km'])assert.equal(classify(title),'distance',title);
for(const title of ['Run 20 minutes','Run 5K intervals','Run 5K twice','Run 5K pace repeats','Run 6 x 400 m','Plan a 5K run','Run 1 mile warm-up','Walk/run 5K intervals','Choose my running shoes'])assert.equal(classify(title),null,title);
// Exercise real reset handler, with the actual finish handler represented by a spy.
const resetCode=app.slice(app.indexOf('function resetStoppedRun(){'),app.indexOf('function pauseFiveKStopwatch()'));
function resetScenario(clock,approve){let elapsed=32,last=32,finished=0,canceled=0;const ref={current:clock};const box={runClockRef:ref,finishSaveLock:{current:false},Alert:{alert(title,msg,buttons){assert(msg.includes(clock?'keep its elapsed activity':'Saved activity'));if(approve)buttons[1].onPress();}},cancelStarter(){canceled++},finishFiveKStopwatch(){finished++;ref.current=null},setFiveKElapsed(v){elapsed=v},setFiveKLastElapsed(v){last=v},setDidRunFull5K(){},setFinishTimeInput(){},setFinishNote(){},setFinishResultMessage(){},setShowFinishResult(){}};vm.runInNewContext(resetCode+'\nresetStoppedRun()',box);assert.equal(finished,clock&&approve?1:0);assert.equal(canceled,approve?1:0);assert.equal(elapsed,approve?0:32);assert.equal(last,approve?null:32);assert.equal(ref.current,approve?null:clock);}
resetScenario(null,true);resetScenario(c,true);resetScenario(p1,true);resetScenario(p1,false);

assert(app.includes('GOALDIN_V46E_ACTIVE_ZONE'));
const zones=vm.runInNewContext(ts.transpileModule(app.slice(app.indexOf('function activeWorkoutZoneVisual('),app.indexOf('type ProgressEntryType ='))+'\n;({activeWorkoutZoneVisual,workoutZoneSegment})',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{HR_ZONE_COLORS:{below:'#4488FF',within:'#44FF88',above:'#FFAA44',high:'#FF4444',unavailable:'#999999'}});
for(const zone of ['below','within','above','high']){
 const visual=zones.activeWorkoutZoneVisual(zone,125);assert(visual.active);assert.equal(visual.borderWidth,2);assert.notEqual(visual.backgroundColor,'#15140F');
 for(const segment of ['below','within','above','high']){const v=zones.workoutZoneSegment(segment,zone,true);assert.equal(v.selected,zone===segment);assert.equal(v.height,zone===segment?13:6);assert.equal(v.opacity,zone===segment?1:0.32);}
}
for(const [zone,bpm] of [['unavailable',125],['within',null],['within',NaN],['within',0]]){const v=zones.activeWorkoutZoneVisual(zone,bpm);assert(!v.active);assert.equal(v.backgroundColor,'#15140F');assert(!zones.workoutZoneSegment('within',zone,v.active).selected);}
assert.equal((app.match(/\{renderWorkoutZoneRail\(\)\}/g)||[]).length,2);assert.equal((app.match(/PREVIEW BPM DISPLAY \(DEMO\)/g)||[]).length,2);

assert(app.includes('GOALDIN_V46F_SINGLE_STARTER'));
const starterCode=app.slice(app.indexOf('const beginAfterFiveSecondStarter ='),app.indexOf('// LIVE sensor takes priority'));
assert(starterCode.includes('cueStarter.seekTo(0)'));assert(!starterCode.includes('playAudioClip(cue'));assert(!starterCode.includes('cueGo'));
assert.equal((app.match(/SAVE MY TARGET/g)||[]).length,1);assert(app.indexOf('SET WORKOUT HR TARGET (OPTIONAL)')<app.indexOf("'GET READY':'ELAPSED TIME'"));
const wav=fs.readFileSync('assets/sounds/goaldin-cues/starter-sequence.wav');const decoded=require('../tools/v46f-payload/make-starter.cjs').decodeWav(wav);assert.equal(decoded.frames,144000);assert.equal(decoded.rate,24000);
for(let i=0;i<6;i++){let peak=0;for(let j=i*24000;j<(i+1)*24000;j++)peak=Math.max(peak,Math.abs(decoded.sample(j)));assert(peak>.006,'silent voice slot '+i);}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'goaldin-v46b-'));
// Test actual relay isolated on ephemeral port (not the user's running 8787 relay).
fs.writeFileSync(path.join(temp,'local-relay.mjs'),relay.replace('const port=8787;','const port=0;').replace('http://localhost:${port}','http://localhost:${server.address().port}'));
fs.writeFileSync(path.join(temp,'index.html'),html);fs.writeFileSync(path.join(temp,'goaldin-crown.png'),Buffer.from('fixture'));
const child=cp.spawn(process.execPath,[path.join(temp,'local-relay.mjs')],{stdio:['ignore','pipe','pipe']});
(async()=>{try{
 const url=await new Promise((resolve,reject)=>{let buffer='';const timeout=setTimeout(()=>reject(Error('relay startup timeout')),5000);child.on('error',reject);child.on('exit',c=>reject(Error('relay exited '+c)));child.stdout.on('data',c=>{buffer+=c;const m=buffer.match(/ready: (http:\/\/localhost:\d+)/);if(m){clearTimeout(timeout);resolve(m[1].replace('localhost','127.0.0.1'));}});});
 const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',style:{},addEventListener(){},setAttribute(){}});return elements.get(id);};
 let clock=0, latest; const sandbox={document:{getElementById:el},window:{},Date:{now:()=>clock},setInterval(){},fetch:async()=>({ok:true,json:async()=>latest})};
 // Run actual browser script with deterministic state injection and without automatic fetch.
 vm.createContext(sandbox);vm.runInContext(script.replace('setInterval(poll,200);setInterval(render,100);void poll();','globalThis.testRender=(info)=>{connected=info.connected;state=info.state;receivedAt=info.receivedAt;render();};'),sandbox);
 async function verify(d,starter,now,age,display,status){const payload=packet(d,starter,now);let res=await fetch(url+'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});assert.equal(res.status,200);latest=await(await fetch(url+'/api/state')).json();assert(latest.connected);assert.equal(latest.state.simulatedBpm,null);clock=latest.receivedAt+age;sandbox.testRender(latest);assert.equal(el('clock').textContent,display);assert(el('timerStatus').textContent.includes(status));return latest.state.timer;}
 for(let i=0;i<5;i++){const t=await verify(idle,6000,1000,i*1000,String(5-i),'GET READY');assert.equal(t.mode,'starter');assert.equal(t.elapsedSeconds,0);assert.equal(t.done,false);}
 await verify(idle,6000,1000,5000,'READY','GET READY');
 await verify(idle,null,2000,0,'00:00','WORKSPACE READY'); // cancel
 await verify({...idle,stopwatchStartedAt:6000},null,6000,0,'00:00','RUNNING');
 await verify({...idle,stopwatchStartedAt:6000},null,13000,1000,'00:08','RUNNING');
 const paused=await verify({...idle,stopwatchPaused:true,stopwatchFinishedSeconds:7},null,13000,3000,'00:07','ACTIVITY PAUSED');assert.equal(paused.done,false);assert.equal(paused.running,false);
 await verify({...idle,stopwatchPaused:true,stopwatchFinishedSeconds:0},null,13000,3000,'00:00','ACTIVITY PAUSED');
 await verify({...idle,stopwatchStartedAt:23000},null,30000,1000,'00:08','RUNNING');
 await verify({...idle,stopwatchFinishedSeconds:8},null,31000,1000,'00:08','ACTIVITY STOPPED');
 await verify(idle,null,14000,0,'00:00','WORKSPACE READY'); // reset
 await verify({...idle,endAt:74000,secondsLeft:60,stopwatchFinishedSeconds:7},null,14000,2000,'00:58','TIMER RUNNING');
 await verify({...idle,secondsLeft:58,stopwatchFinishedSeconds:7},null,16000,2000,'00:58','TIMER PAUSED');
 await verify({...idle,done:true,stopwatchFinishedSeconds:7},null,16000,0,'00:00','FINISHED');
 for(const zone of ['below','within','above','high']){
  const payload=packet({...idle,demoBpm:141,demoZone:zone},null,14000);
  assert.equal((await fetch(url+'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:payload})).status,200);
  latest=await(await fetch(url+'/api/state')).json();assert.equal(latest.state.simulatedZone,zone);assert.equal(latest.state.simulatedBpm,141);clock=latest.receivedAt;sandbox.testRender(latest);
  assert.equal(el('host').className,'hero zone-'+zone);for(const key of ['below','within','above','high'])assert.equal(el('rail-'+key).className,key===zone?'active':'inactive');
 }
 const unsafe={...JSON.parse(packet({...idle,demoBpm:141,demoZone:'unknown'},null,14000)),heartBpm:150,hrTarget:{low:100,high:120}};
 await fetch(url+'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(unsafe)});latest=await(await fetch(url+'/api/state')).json();assert.equal(latest.state.simulatedZone,'unavailable');assert(!('heartBpm' in latest.state));assert(!('hrTarget' in latest.state));
 await fetch(url+'/api/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});latest=await(await fetch(url+'/api/state')).json();assert(!latest.connected);sandbox.testRender(latest);assert.equal(el('timerStatus').textContent,'NO SESSION CONNECTED');
 console.log('V47 PASS (V46F regressions): single WAV cue structure, high target picker, matched zone classification and display, privacy;  HR zone visual states and both workspace render paths; syntax, clock pause/resume/recovery, stable original start, sender + relay + browser countdown, pause, resume, finish, reset and disconnect; V46D routing and reset handler.');
 }finally{child.kill();fs.rmSync(temp,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
