// GOAL'D IN V45: Action-first 5K run, truthful stopwatch, local display timer fix.
// Requires installed V44. Existing workouts and completion confirmation are preserved.
const fs=require('node:fs'),path=require('node:path');
const MARK='GOALDIN_V45_RUN_LAUNCH_TIMER';
const files=['app/goal/milestone/[milestoneId].tsx','tv-preview/local-relay.mjs','tv-preview/index.html'];
const root=process.cwd();
function fail(why){throw Error('V45 STOP: '+why+'. No app files changed.');}
function once(s,b,a,label){const i=s.indexOf(b);if(i===-1||s.indexOf(b,i+b.length)!==-1)fail('unrecognized '+label);return s.slice(0,i)+a+s.slice(i+b.length);}
const original=new Map();
for(const f of files){const p=path.join(root,f);if(!fs.existsSync(p))fail('missing '+f);original.set(f,fs.readFileSync(p,'utf8'));}
if(files.every(f=>original.get(f).includes(MARK))){console.log('V45 already installed.');process.exit(0);}
if(files.some(f=>original.get(f).includes(MARK)))fail('partial V45 installation; inspect backups');
if(!original.get(files[0]).includes('GOALDIN_V44_LOCAL_CLOCK_BRAND')||
   !original.get(files[1]).includes('GOALDIN_V44_LOCAL_CLOCK_BRAND')||
   !original.get(files[2]).includes('GOALDIN_V44_LOCAL_CLOCK_BRAND'))fail('install and test V44 first');
for(const f of files)if(fs.existsSync(path.join(root,f+'.before-v45.bak')))fail('backup already exists for '+f);

let app=original.get(files[0]);
app=once(app,
 '  const [activitySession, setActivitySession] = useState<ActivitySession | null>(null);',
 `  // ${MARK}: independent, real elapsed-time 5K stopwatch (NOT a 5K distance claim).
  const [fiveKStartedAt,setFiveKStartedAt] = useState<number|null>(null);
  const [fiveKElapsed,setFiveKElapsed] = useState(0);
  const [fiveKLastElapsed,setFiveKLastElapsed] = useState<number|null>(null);
  useEffect(() => {
    if(!milestoneId)return;
    let alive=true;
    void AsyncStorage.getItem('goaldin-5k-stopwatch-'+milestoneId).then(v=>{
      const n=Number(v);
      if(alive && v && Number.isFinite(n) && n>0 && n<Date.now()+60000){
        setFiveKStartedAt(n);
      }
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[milestoneId]);
  useEffect(()=>{
    if(fiveKStartedAt===null)return;
    const tick=()=>setFiveKElapsed(Math.max(0,Math.floor((Date.now()-fiveKStartedAt)/1000)));
    tick();const id=setInterval(tick,500);
    const sub=AppState.addEventListener('change',state=>{if(state==='active')tick();});
    return()=>{clearInterval(id);sub.remove();};
  },[fiveKStartedAt]);
  const [activitySession, setActivitySession] = useState<ActivitySession | null>(null);`,
 'run stopwatch state');
app=once(app,
 ' const localDisplayDataRef = useRef<{endAt:number|null;secondsLeft:number;done:boolean;demoBpm:number|null}>({\n   endAt:null,secondsLeft:0,done:false,demoBpm:null\n });',
 ` const localDisplayDataRef = useRef<{endAt:number|null;secondsLeft:number;done:boolean;demoBpm:number|null;stopwatchStartedAt:number|null;stopwatchFinishedSeconds:number|null}>({
   endAt:null,secondsLeft:0,done:false,demoBpm:null,stopwatchStartedAt:null,stopwatchFinishedSeconds:null
 });`,
 'local display data type');
app=once(app,
 `   demoBpm: __DEV__ && demoHeartRateEnabled ? demoBpm : null,
 };`,
 `   demoBpm: __DEV__ && demoHeartRateEnabled ? demoBpm : null,
   stopwatchStartedAt:fiveKStartedAt,
   stopwatchFinishedSeconds:fiveKLastElapsed,
 };`,
 'local display sender snapshot');
app=once(app,
 `     const d = localDisplayDataRef.current;
     try {
       const response = await fetch`,
 `     const d = localDisplayDataRef.current;
     // Calculate live from an absolute time when posting, even if React did not
     // re-render in the prior second. Never depend on the laptop's wall clock.
     const runningRun=d.stopwatchStartedAt!==null;
     const runningCountdown=d.endAt!==null;
     const currentRemaining=runningCountdown
       ? Math.max(0,Math.ceil((d.endAt!-Date.now())/1000)) : d.secondsLeft;
     const currentElapsed=runningRun
       ? Math.max(0,Math.floor((Date.now()-d.stopwatchStartedAt!)/1000))
       : d.stopwatchFinishedSeconds??0;
     try {
       const response = await fetch`,
 'publish fresh time');
app=once(app,
 `body:JSON.stringify({kind:'emulator_workspace',timer:{running:d.endAt!==null,endAt:d.endAt,
           remainingSeconds:d.secondsLeft,done:d.done},simulatedBpm:d.demoBpm}),`,
 `body:JSON.stringify({kind:'emulator_workspace',timer:{running:runningRun||runningCountdown,endAt:d.endAt,
           mode:runningRun||d.stopwatchFinishedSeconds!==null?'stopwatch':'countdown',
           elapsedSeconds:currentElapsed,remainingSeconds:currentRemaining,
           done:runningRun?false:d.stopwatchFinishedSeconds!==null?true:d.done},simulatedBpm:d.demoBpm}),`,
 'publish mode and state');
app=once(app,
 `localDisplayDataRef.current.secondsLeft=fullWorkoutSecondsLeft;`,
 `localDisplayDataRef.current.secondsLeft=fullWorkoutSecondsLeft;
localDisplayDataRef.current.stopwatchStartedAt=fiveKStartedAt;
localDisplayDataRef.current.stopwatchFinishedSeconds=fiveKLastElapsed;`,
 'always fresh stopwatch snapshot');
app=once(app,
 `  if (endAt!==null || secondsLeft>0 || starterEndRef.current !== null) {
    Alert.alert('Timer already active'`,
 `  if (endAt!==null || secondsLeft>0 || starterEndRef.current !== null || fiveKStartedAt!==null) {
    Alert.alert('Timer already active'`,
 'prevent overlapping countdown');
app=once(app,
 `  if (stages.length === 0 || starterEndRef.current !== null || endAt !== null || secondsLeft > 0) return;`,
 `  if (stages.length === 0 || starterEndRef.current !== null || endAt !== null || secondsLeft > 0 || fiveKStartedAt!==null) return;`,
 'prevent overlapping guided timer');
app=once(app,
 `function startGuidedTimer(stages: TimerStage[]) {`,
 `// START RUN uses an elapsed-time stopwatch. The user—not the timer—confirms
// the full 5K. It never grants a Path Stone or changes a future Move.
function launchFiveKRun(){
  if(fiveKStartedAt!==null || endAt!==null || secondsLeft>0 || starterEndRef.current!==null){
    Alert.alert('Workout already active','Finish your current timer before starting another.');return;
  }
  beginAfterFiveSecondStarter(()=>{
    const startedAt=Date.now();
    setFiveKLastElapsed(null);
    setFiveKElapsed(0);
    setFiveKStartedAt(startedAt);
    void AsyncStorage.setItem('goaldin-5k-stopwatch-'+milestoneId,String(startedAt)).catch(()=>{});
    if(nextMove&&milestone){
      const session:ActivitySession={id:nextMove.id+'-'+startedAt,goalId:milestone.goal_id,
        milestoneId:milestone.id,actionId:nextMove.id,status:'ready',metrics:{}};
      const started=startActivitySession(session,new Date(startedAt).toISOString());
      activitySessionRef.current=started;setActivitySession(started);
      void saveActivitySession(started).catch(err=>{console.warn('Run recording not saved:',err);Alert.alert('Activity not saved','Run started, but its activity record could not be saved.');});
    }
  },'Run');
}
function finishFiveKStopwatch(){
  if(fiveKStartedAt===null)return;
  const elapsed=Math.max(1,Math.floor((Date.now()-fiveKStartedAt)/1000));
  setFiveKStartedAt(null);setFiveKElapsed(elapsed);setFiveKLastElapsed(elapsed);
  void AsyncStorage.removeItem('goaldin-5k-stopwatch-'+milestoneId).catch(()=>{});
  // Record elapsed activity regardless of distance. 5K finish stays unconfirmed.
  const session=activitySessionRef.current ?? (nextMove&&milestone ? startActivitySession({
    id:nextMove.id+'-'+fiveKStartedAt,goalId:milestone.goal_id,milestoneId:milestone.id,
    actionId:nextMove.id,status:'ready',metrics:{}},new Date(fiveKStartedAt).toISOString()):null);
  if(session){
    const completed=stopActivitySession(session);
    const result={...completed,metrics:{...completed.metrics,duration_seconds:elapsed}};
    activitySessionRef.current=result;setActivitySession(result);
    void saveActivitySession(result).catch(err=>{console.warn('Run recording not saved:',err);Alert.alert('Activity not saved','Elapsed time is visible, but the activity record did not save. Try recording the result again.');});
  }
  setDidRunFull5K(false);
  setFinishTimeInput(formatFinishTime(elapsed));
  setShowFinishResult(true);
  setFinishResultMessage('Elapsed time measured: '+formatFinishTime(elapsed)+'. Confirm the full 5K distance before saving a 5K result.');
}
function startGuidedTimer(stages: TimerStage[]) {`,
 'run launch/finish');
app=once(app,
 `      setFinishNote('');
      // A result is evidence, not permission to mark a Move`,
 `      setFinishNote('');
      setFiveKLastElapsed(null);
      // A result is evidence, not permission to mark a Move`,
 'clear saved result');
app=once(app,
 `  const recommendsConnected = toolProfile.heartRate;`,
 `  const recommendsConnected = toolProfile.heartRate;
  // Only running a real 5K gets the distance-based stopwatch launcher.
  const fiveKRunMove=!!nextMove && !currentMoveIsPlanning && recommendsConnected &&
    /\\b5\\s?k\\b/i.test(parentGoalTitle+' '+String(milestone?.title??'')+' '+String(nextMove?.title??'')) &&
    /\\b(run|jog|race)\\b/i.test(String(nextMove?.title??''));`,
 'detect specific 5K action');
app=once(app,
 `  const [moveCardY, setMoveCardY] = useState<number | null>(null);`,
 `  const [moveCardY, setMoveCardY] = useState<number | null>(null);\n  const [liveWorkoutY,setLiveWorkoutY] = useState<number|null>(null);`,
 'workout link scroll anchor');
app=once(app,
 `        {recommendsConnected && <View style={s.workoutLiveCard}>`,
 `        {recommendsConnected && <View style={s.workoutLiveCard} onLayout={event=>setLiveWorkoutY(event.nativeEvent.layout.y)}>`,
 'workout link measurement');
app=once(app,
 `              {nextUnfinishedStep ? (
                <View`,
 `              {!fiveKRunMove && nextUnfinishedStep ? (
                <View`,
 'deemphasize run checklist step');
app=once(app,
 `              {recommendsDrawerLayout || recommendsTuner || recommendsRhythm || recommendsConnected ? (`,
 `              {!fiveKRunMove && (recommendsDrawerLayout || recommendsTuner || recommendsRhythm || recommendsConnected) ? (`,
 'hide run tool chatter');
app=once(app,
 `              <Pressable accessibilityRole="button" onPress={() => jumpToWorkspace('move')}
                style={{ backgroundColor: G, paddingVertical: 14, borderRadius: 11, alignItems: 'center' }}>
                <Text style={{ color: '#11100D', fontWeight: '900', fontSize: 14 }}>GO TO CHECKLIST ↓</Text>
              </Pressable>`,
 `              {fiveKRunMove && <View style={{gap:9,marginTop:4,marginBottom:3}}>
                <Text style={{color:'#E0D1B7',fontSize:12,lineHeight:18}}>Your run is today's action. Connect a monitor if you want, start the stopwatch, then record the real finish. The checklist is optional.</Text>
                <View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
                  <View style={{flex:1,borderWidth:1,borderColor:'#6D5632',borderRadius:11,padding:12}}>
                    <Text style={{color:'#BAA78B',fontSize:11,fontWeight:'900'}}>ELAPSED TIME</Text>
                    <Text style={{color:'#FDF3DF',fontSize:27,fontWeight:'900'}}>{formatFinishTime(fiveKStartedAt!==null?fiveKElapsed:fiveKLastElapsed??0)}</Text>
                    <Text style={{color:'#BEA97D',fontSize:11}}>{fiveKStartedAt!==null?'RECORDING RUN':fiveKLastElapsed!==null?'RUN STOPPED':'READY TO START'}</Text>
                  </View>
                  <View style={{flex:1,borderWidth:1,borderColor:'#6D5632',borderRadius:11,padding:12}}>
                    <Text style={{color:'#BAA78B',fontSize:11,fontWeight:'900'}}>HEART RATE</Text>
                    <Text style={{color:'#FDF3DF',fontSize:27,fontWeight:'900'}}>{hrStatus==='connected'&&heartBpm!==null?heartBpm:'—'} <Text style={{fontSize:12}}>BPM</Text></Text>
                    <Text style={{color:'#BEA97D',fontSize:11}}>{hrStatus==='connected'?'SENSOR CONNECTED':'OPTIONAL MONITOR'}</Text>
                  </View>
                </View>
                {hrStatus!=='connected' && <Pressable accessibilityRole="button" onPress={()=>{void handleFindBluetoothTools(); if(liveWorkoutY!==null)workspaceScrollRef.current?.scrollTo({y:Math.max(0,liveWorkoutY-20),animated:true});}}
                  style={{borderWidth:1,borderColor:'#DAB15B',padding:12,borderRadius:11}}>
                  <Text style={{color:G,textAlign:'center',fontWeight:'900',fontSize:13}}>CONNECT HEART-RATE MONITOR ↓</Text>
                </Pressable>}
                <Pressable accessibilityRole="button" disabled={starterSecondsLeft!==null}
                  onPress={()=>fiveKStartedAt!==null?finishFiveKStopwatch():launchFiveKRun()}
                  style={{backgroundColor:G,borderRadius:11,alignItems:'center',paddingVertical:16,opacity:starterSecondsLeft!==null?0.65:1}}>
                  <Text style={{color:'#11100D',fontWeight:'900',fontSize:16}}>{fiveKStartedAt!==null?'■ STOP & RECORD ELAPSED TIME':starterSecondsLeft!==null?'STARTING · '+starterSecondsLeft:'▶ START RUN · 5-SECOND COUNTDOWN'}</Text>
                </Pressable>
                {fiveKLastElapsed!==null && fiveKStartedAt===null && <View style={{gap:8,backgroundColor:'#252018',padding:12,borderRadius:10}}>
                  <Text style={{color:'#F1D7A0',fontWeight:'900'}}>RUN TIME: {formatFinishTime(fiveKLastElapsed)}</Text>
                  <Text style={{color:'#D8C6AB',fontSize:12}}>Did you finish the full 5K? Confirm before saving this as your 5K result.</Text>
                  <Pressable accessibilityRole="checkbox" accessibilityState={{checked:didRunFull5K}} onPress={()=>setDidRunFull5K(v=>!v)}
                    style={{paddingVertical:8}}><Text style={{color:'#F7E7C4'}}>{didRunFull5K?'☑':'☐'} I actually ran the complete 5K distance</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={()=>void saveConfirmed5KResult()} disabled={!didRunFull5K||savingFinishResult}
                    style={{backgroundColor:didRunFull5K?G:'#4B4232',padding:12,borderRadius:10,alignItems:'center'}}>
                    <Text style={{color:didRunFull5K?'#11100D':'#C6B695',fontWeight:'900'}}>{savingFinishResult?'SAVING…':'SAVE CONFIRMED 5K FINISH'}</Text>
                  </Pressable>
                  <Text style={{color:'#B6A88E',fontSize:11}}>Or leave it unconfirmed. Elapsed activity is still recorded. No Move is automatically completed.</Text>
                </View>}
              </View>}
              <Pressable accessibilityRole="button" onPress={() => jumpToWorkspace('move')}
                style={fiveKRunMove?{borderWidth:1,borderColor:'#705A32',paddingVertical:12,borderRadius:11,alignItems:'center'}:{ backgroundColor: G, paddingVertical: 14, borderRadius: 11, alignItems: 'center' }}>
                <Text style={{ color:fiveKRunMove?G:'#11100D', fontWeight: '900', fontSize:fiveKRunMove?12:14 }}>{fiveKRunMove?'CHECKLIST · OPTIONAL ↓':'GO TO CHECKLIST ↓'}</Text>
              </Pressable>`,
 'primary stopwatch and optional checklist');
app=once(app,
 `              <Text style={s.workoutLiveMetricValue}>{starterSecondsLeft!==null?\`00:0\${starterSecondsLeft}\`:\`\${mm}:\${ss}\`}</Text>`,
 `              <Text style={s.workoutLiveMetricValue}>{fiveKStartedAt!==null?formatFinishTime(fiveKElapsed):starterSecondsLeft!==null?\`00:0\${starterSecondsLeft}\`:\`\${mm}:\${ss}\`}</Text>`,
 'workout live timer shows stopwatch');
app=once(app,
 `              <Text style={s.workoutLiveMetricSub}>{starterSecondsLeft!==null?'GET READY · NOT RECORDING':endAt?'RUNNING':secondsLeft>0?'PAUSED':'NOT STARTED'}</Text>`,
 `              <Text style={s.workoutLiveMetricSub}>{fiveKStartedAt!==null?'RUN · ELAPSED TIME':starterSecondsLeft!==null?'GET READY · NOT RECORDING':endAt?'RUNNING':secondsLeft>0?'PAUSED':'NOT STARTED'}</Text>`,
 'workout live timer status');
app=once(app,
 `       {timingPolicy.mayStartEstimatedTimer && nextMove && nextMove.estimated_minutes > 0`,
 `       {timingPolicy.mayStartEstimatedTimer && !fiveKRunMove && nextMove && nextMove.estimated_minutes > 0`,
 'hide duplicate start activity');
// The old guided-timer control is kept for other workouts.
app=once(app,
 `          {(starterSecondsLeft!==null || endAt!==null || secondsLeft>0 || (!!timerSuggestion?.timerStages?.length && timerSuggestion.timerStages.length>1 && !timingNeedsReview && !timerMismatch)) && (`,
 `          {!fiveKRunMove && (starterSecondsLeft!==null || endAt!==null || secondsLeft>0 || (!!timerSuggestion?.timerStages?.length && timerSuggestion.timerStages.length>1 && !timingNeedsReview && !timerMismatch)) && (`,
 'guard guided button on 5k');
app=once(app,
 `          <Text style={s.workoutLiveDescription}>Start or pause the Guided Timer below. Activity recording begins only when you start your workout. Real heart-rate data is never sent through the local demo link.</Text>`,
 `          <Text style={s.workoutLiveDescription}>{fiveKRunMove?'For a 5K, use START RUN in your Current Move above. The elapsed stopwatch and confirmed finish stay separate from checklist completion.':'Start or pause the Guided Timer below. Activity recording begins only when you start your workout.'} Real heart-rate data is never sent through the local demo link.</Text>`,
 'live instructions');
// Display link must not mean that a timer is already running.
app=once(app,
 `              {__DEV__ && localDisplayStatus==='sharing'?'DISPLAY LINKED':hrStatus==='connected'?'SENSOR CONNECTED':'READY'}`, 
 `              {__DEV__ && localDisplayStatus==='sharing'?'DISPLAY LINKED · '+(fiveKStartedAt!==null||endAt!==null?'LIVE':'READY'):hrStatus==='connected'?'SENSOR CONNECTED':'READY'}`,
 'connected not mistaken running');

let relay=original.get(files[1]);
relay=once(relay,
 `      const remainingSeconds=Number.isFinite(t.remainingSeconds)?Math.max(0,Math.min(86400,Math.round(t.remainingSeconds))):0;`,
 `      const remainingSeconds=Number.isFinite(t.remainingSeconds)?Math.max(0,Math.min(86400,Math.round(t.remainingSeconds))):0;
      const mode=t.mode==='stopwatch'?'stopwatch':'countdown'; // ${MARK}
      const elapsedSeconds=Number.isFinite(t.elapsedSeconds)?Math.max(0,Math.min(86400,Math.floor(t.elapsedSeconds))):0;`,
 'relay mode parsing');
relay=once(relay,
 `      latest={kind:'emulator_workspace',timer:{running:!!t.running && endAt!==null,endAt,remainingSeconds,done:!!t.done},simulatedBpm};`,
 `      latest={kind:'emulator_workspace',timer:{running:!!t.running && (mode==='stopwatch'||endAt!==null),endAt,mode,elapsedSeconds,remainingSeconds,done:!!t.done},simulatedBpm};`,
 'relay clock shape');
let html=original.get(files[2]);
html=once(html,
 `  let state=null,connected=false,receivedAt=null; // GOALDIN_V44_LOCAL_CLOCK_BRAND`,
 `  let state=null,connected=false,receivedAt=null; // GOALDIN_V44_LOCAL_CLOCK_BRAND · ${MARK}`,
 'TV marker');
html=once(html,
 `    const seconds=t.running?Math.max(0,Math.ceil((t.remainingSeconds*1000-ageMs)/1000)):t.remainingSeconds;`,
 `    const seconds=t.mode==='stopwatch'
      ?t.running?Math.max(0,Math.floor(t.elapsedSeconds+ageMs/1000)):t.elapsedSeconds
      :t.running?Math.max(0,Math.ceil((t.remainingSeconds*1000-ageMs)/1000)):t.remainingSeconds;`,
 'live elapsed and countdown');
html=once(html,
 `    $('timerStatus').textContent=t.running?'TIMER RUNNING IN GOAL’D IN':t.done?'WORKOUT TIMER FINISHED':seconds>0?'TIMER PAUSED':'WORKSPACE READY';`,
 `    $('timerStatus').textContent=t.mode==='stopwatch'
      ?t.running?'RUNNING · ELAPSED TIME':t.done?'RUN STOPPED · VERIFY DISTANCE':'READY TO RUN'
      :t.running?'TIMER RUNNING IN GOAL’D IN':t.done?'WORKOUT TIMER FINISHED':seconds>0?'TIMER PAUSED':'WORKSPACE READY';`,
 'TV run status');
html=once(html,
 `    $('overall').textContent=t.running?'Synced to phone · remaining workout time':t.done?'Completed in GOAL’D IN':seconds>0?'Paused on phone':'Start the timer in the emulator';`,
 `    $('overall').textContent=t.mode==='stopwatch'
      ?t.running?'Elapsed seconds from phone · laptop follows live':'Elapsed time recorded · confirm the full 5K on phone'
      :t.running?'Syncing countdown from phone · remaining workout time':t.done?'Completed in GOAL’D IN':seconds>0?'Paused on phone':'Start the timer in the emulator';`,
 'TV countup status');
// Preflight complete before writing any files.
const changes=new Map([[files[0],app],[files[1],relay],[files[2],html]]);
for(const [f,s]of changes)if(s===original.get(f)||!s.includes(MARK))fail('no valid edit '+f);
const backed=[],written=[];
try{
  for(const f of files){const p=path.join(root,f);fs.copyFileSync(p,p+'.before-v45.bak',fs.constants.COPYFILE_EXCL);backed.push(p);}
  for(const [f,s]of changes){fs.writeFileSync(path.join(root,f),s);written.push(f);}
  console.log('V45 READY: action-first 5K run, true elapsed stopwatch and confirmation, live display sender clock, official crown preserved.');
  console.log('No actual BLE data sent to laptop. Future Coach metrics integration remains separate.');
}catch(e){for(const [f,s]of original)try{fs.writeFileSync(path.join(root,f),s);}catch{};console.error('V45 rolled back:',e.message);process.exitCode=1;}
