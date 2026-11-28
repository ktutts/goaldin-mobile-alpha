// V46 candidate, exact-anchor patch against installed V45. Preflight all changes.
const fs=require('node:fs'),path=require('node:path');
const ts=require('typescript');
const {guardSuggestedTimer}=require('./v46a-suggested-timer.cjs');
const MARK='GOALDIN_V46_STARTER_AND_RESET';
const files=['app/goal/milestone/[milestoneId].tsx','tv-preview/local-relay.mjs','tv-preview/index.html'];
const original=new Map();
function fail(m){throw Error('V46 STOP: '+m+'; no app files changed.');}
function once(s,b,a,label){const i=s.indexOf(b);if(i<0||s.indexOf(b,i+b.length)>=0)fail('unexpected '+label);return s.slice(0,i)+a+s.slice(i+b.length);}
for(const f of files){if(!fs.existsSync(f))fail('missing '+f);original.set(f,fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'));}
if(files.every(f=>original.get(f).includes(MARK))){console.log('V46 already installed');process.exit(0);}
for(const f of files){if(!original.get(f).includes('GOALDIN_V45_RUN_LAUNCH_TIMER')||original.get(f).includes(MARK)||fs.existsSync(f+'.before-v46.bak'))fail('expected clean installed V45: '+f);}
let app=original.get(files[0]);
app=once(app,'     const runningRun=d.stopwatchStartedAt!==null;',`     // ${MARK}: the pre-start is a separate phase, not recorded exercise.
     const starterRemainingMs=starterEndRef.current===null?null:Math.max(0,Math.min(5000,starterEndRef.current-Date.now()));
     const preparing=starterRemainingMs!==null;
     const runningRun=d.stopwatchStartedAt!==null;`,'sender starter phase');
app=once(app,`body:JSON.stringify({kind:'emulator_workspace',timer:{running:runningRun||runningCountdown,endAt:d.endAt,
           mode:runningRun||d.stopwatchFinishedSeconds!==null?'stopwatch':'countdown',
           elapsedSeconds:currentElapsed,remainingSeconds:currentRemaining,
           done:runningRun?false:d.stopwatchFinishedSeconds!==null?true:d.done},simulatedBpm:d.demoBpm}),`, `body:JSON.stringify({kind:'emulator_workspace',timer:{running:preparing||runningRun||runningCountdown,endAt:preparing?null:d.endAt,
           mode:preparing?'starter':runningRun||d.stopwatchFinishedSeconds!==null?'stopwatch':'countdown',
           starterRemainingMs,elapsedSeconds:preparing?0:currentElapsed,remainingSeconds:preparing?0:currentRemaining,
           done:preparing||runningRun?false:d.stopwatchFinishedSeconds!==null?true:d.done},simulatedBpm:d.demoBpm}),`,'sender payload');
app=once(app,'   const id=setInterval(()=>{void publish();},850);','   const id=setInterval(()=>{void publish();},250);','local publish cadence');
app=once(app,'    setFiveKLastElapsed(null);\n    setFiveKElapsed(0);','    setFiveKLastElapsed(null);\n    setFiveKElapsed(0);\n    setDidRunFull5K(false);setFinishTimeInput(\'\');setFinishNote(\'\');setFinishResultMessage(\'\');setShowFinishResult(false);','clear old unsaved form at actual new start');
app=once(app,'function finishFiveKStopwatch(){',`function resetStoppedRun(){
  if(fiveKStartedAt!==null||starterEndRef.current!==null||savingFinishResult)return;
  Alert.alert('Reset run display?','The recorded elapsed activity and any saved finish stay in your history. Only the current unsaved finish form is cleared.',[
    {text:'Keep',style:'cancel'},{text:'Reset',onPress:()=>{
      setFiveKElapsed(0);setFiveKLastElapsed(null);setDidRunFull5K(false);
      setFinishTimeInput('');setFinishNote('');setFinishResultMessage('');setShowFinishResult(false);
    }}]);
}
function finishFiveKStopwatch(){`,'explicit stopped-run reset');
app=once(app,`{formatFinishTime(fiveKStartedAt!==null?fiveKElapsed:fiveKLastElapsed??0)}`,`{starterSecondsLeft!==null?String(starterSecondsLeft):formatFinishTime(fiveKStartedAt!==null?fiveKElapsed:fiveKLastElapsed??0)}`,'primary countdown number');
app=once(app,`{fiveKStartedAt!==null?'RECORDING RUN':fiveKLastElapsed!==null?'RUN STOPPED':'READY TO START'}`,`{starterSecondsLeft!==null?'GET READY':fiveKStartedAt!==null?'RECORDING RUN':fiveKLastElapsed!==null?'RUN STOPPED':'READY TO START'}`,'primary countdown label');
app=once(app,`<Pressable accessibilityRole="button" disabled={starterSecondsLeft!==null}
                  onPress={()=>fiveKStartedAt!==null?finishFiveKStopwatch():launchFiveKRun()}`,`<Pressable accessibilityRole="button" disabled={savingFinishResult}
                  onPress={()=>starterSecondsLeft!==null?cancelStarter():fiveKStartedAt!==null?finishFiveKStopwatch():launchFiveKRun()}`,'cancel start');
app=once(app,`'STARTING · '+starterSecondsLeft`,`'CANCEL START · '+starterSecondsLeft`,'cancel label');
app=once(app,`opacity:starterSecondsLeft!==null?0.65:1`,`opacity:savingFinishResult?0.65:1`,'cancel control visible');
// Require a choice before replacing an unsaved stopped-run result.
app=once(app,`onPress={()=>starterSecondsLeft!==null?cancelStarter():fiveKStartedAt!==null?finishFiveKStopwatch():launchFiveKRun()}`,`onPress={()=>{
                    if(starterSecondsLeft!==null){cancelStarter();return;}
                    if(fiveKStartedAt!==null){finishFiveKStopwatch();return;}
                    if(fiveKLastElapsed!==null){Alert.alert('Start another run?','Your recorded activity stays in history. Any unsaved finish form will be replaced when the new run begins.',[{text:'Keep',style:'cancel'},{text:'Start new run',onPress:launchFiveKRun}]);return;}
                    launchFiveKRun();
                  }}`,'protect stopped result');
// One canonical finish form (the existing result form, including manual entry).
const start=app.indexOf('                {fiveKLastElapsed!==null && fiveKStartedAt===null && <View style={{gap:8,backgroundColor:');
const endMarker='                </View>}\n              </View>}';
const end=app.indexOf(endMarker,start);
if(start<0||end<0||!app.slice(start,end).includes('SAVE CONFIRMED 5K FINISH'))fail('inline run result block');
app=app.slice(0,start)+`                {fiveKLastElapsed!==null && fiveKStartedAt===null && starterSecondsLeft===null && <View style={{gap:8}}>
                  <Pressable accessibilityRole="button" onPress={()=>{setShowFinishResult(true);jumpToWorkspace('tools');}} style={{borderWidth:1,borderColor:'#DAB15B',padding:12,borderRadius:10}}>
                    <Text style={{color:G,textAlign:'center',fontWeight:'900'}}>REVIEW & SAVE 5K RESULT ↓</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={savingFinishResult} onPress={resetStoppedRun} style={{padding:9,alignItems:'center'}}>
                    <Text style={{color:G,fontWeight:'800'}}>RESET RUN TIMER</Text>
                  </Pressable>
                </View>}
`+app.slice(end+'                </View>}\n'.length);
// Avoid conflicting timers for a distance-based move, but preserve an existing active timer so it can be ended.
app=once(app,'          <View style={s.workoutLiveMetrics}>','          {!fiveKRunMove && <View style={s.workoutLiveMetrics}>','duplicate live metrics opening');
app=once(app,'          </View>\n          {/* Keep the actual sensor action at the top, not buried under advanced tools. */}','          </View>}\n          {/* Keep the actual sensor action at the top, not buried under advanced tools. */}','duplicate live metrics closing');
app=once(app,'{timingNeedsReview && <Text style={s.hrError}>Interval timing needs review.','{!fiveKRunMove && timingNeedsReview && <Text style={s.hrError}>Interval timing needs review.','irrelevant interval review');
app=once(app,'{timerMismatch && <Text style={s.hrError}>Your suggested timer','{!fiveKRunMove && timerMismatch && <Text style={s.hrError}>Your suggested timer','irrelevant estimated timer');
try {app=guardSuggestedTimer(app,ts);} catch(e){fail(e.message);}
app=once(app,'          {showTimerMenu && (\n            <View style={s.timerMenu}>','          {!fiveKRunMove && showTimerMenu && (\n            <View style={s.timerMenu}>','hide competing timer editor');
app=once(app,'          <View style={s.workoutLiveAudioActions}>',`          {(endAt!==null||secondsLeft>0||timerDone) && <Pressable accessibilityRole="button" onPress={()=>Alert.alert('Reset workout timer?','This ends any active timer and preserves recorded activity. You can start again from the workspace.',[{text:'Keep',style:'cancel'},{text:'Reset',onPress:dismissTimer}])} style={s.workoutLiveSecondaryButton}>
            <Text style={s.workoutLiveSecondaryText}>RESET WORKOUT TIMER</Text>
          </Pressable>}
          <View style={s.workoutLiveAudioActions}>`,'reset workout in place');
let relay=original.get(files[1]);
relay=once(relay,`const mode=t.mode==='stopwatch'?'stopwatch':'countdown'; // GOALDIN_V45_RUN_LAUNCH_TIMER`, `const mode=t.mode==='starter'?'starter':t.mode==='stopwatch'?'stopwatch':'countdown'; // GOALDIN_V45_RUN_LAUNCH_TIMER · ${MARK}
      const starterRemainingMs=Number.isFinite(t.starterRemainingMs)?Math.max(0,Math.min(5000,Math.round(t.starterRemainingMs))):0;`,'relay mode');
relay=once(relay,`running:!!t.running && (mode==='stopwatch'||endAt!==null),endAt,mode,elapsedSeconds,remainingSeconds,done:!!t.done`, `running:!!t.running && (mode==='starter'||mode==='stopwatch'||endAt!==null),endAt,mode,starterRemainingMs,elapsedSeconds,remainingSeconds,done:mode==='starter'?false:!!t.done`,'relay state');
let html=original.get(files[2]);
html=once(html,`  let state=null,connected=false,receivedAt=null; // GOALDIN_V44_LOCAL_CLOCK_BRAND · GOALDIN_V45_RUN_LAUNCH_TIMER`,`  let state=null,connected=false,receivedAt=null; // GOALDIN_V44_LOCAL_CLOCK_BRAND · GOALDIN_V45_RUN_LAUNCH_TIMER · ${MARK}`,'browser marker');
html=once(html,`    const seconds=t.mode==='stopwatch'`,`    const starter=t.mode==='starter';
    const seconds=starter?Math.max(0,Math.ceil((t.starterRemainingMs-ageMs)/1000)):t.mode==='stopwatch'`,'browser starter clock');
// Use the existing clock formatting for all modes, but replace the displayed value for the starter.
// This is inserted after normal clock rendering and before status assignment.
html=once(html,`    $('timerStatus').textContent=t.mode==='stopwatch'`,`    if(starter)$('clock').textContent=seconds>0?String(seconds):'READY';
    $('timerStatus').textContent=starter?'GET READY · STARTS ON PHONE':t.mode==='stopwatch'`,'browser starter display');
html=once(html,`    $('overall').textContent=t.mode==='stopwatch'`,`    $('overall').textContent=starter?'Five-second preparation · not recording yet':t.mode==='stopwatch'`,'browser starter detail');
const changes=new Map([[files[0],app],[files[1],relay],[files[2],html]]);
// Verify syntax before any writes. The app's installed TypeScript compiler is required.
const parsed=ts.createSourceFile(files[0],app,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
if(parsed.parseDiagnostics.length)fail('TSX syntax: '+parsed.parseDiagnostics.map(d=>d.messageText).join('; '));
const vm=require('node:vm');const script=html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i);if(!script)fail('browser script missing');new vm.Script(script[1]);
const backed=[];try{for(const f of files){fs.copyFileSync(f,f+'.before-v46.bak',fs.constants.COPYFILE_EXCL);backed.push(f);}for(const [f,s]of changes)fs.writeFileSync(f,s);console.log('V46A candidate applied; run tests and tsc, then restart Metro and relay.');}catch(e){for(const f of backed)fs.copyFileSync(f+'.before-v46.bak',f);throw e;}
