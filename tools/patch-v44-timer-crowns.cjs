// GOAL'D IN V44 — fix local TV countdown and replace generic crowns with the
// existing branded crown. No real HR data is shared; localhost relay remains DEV-only.
const fs=require('node:fs'),path=require('node:path');
const MARK='GOALDIN_V44_LOCAL_CLOCK_BRAND';
const root=process.cwd();
const rels=[
 'tv-preview/local-relay.mjs','tv-preview/index.html',
 'app/goal/milestone/[milestoneId].tsx','app/live-preview.tsx',
 'components/CircleAvatar.tsx','components/CirclePeopleFeed.tsx',
 'components/legal/LegalAcceptanceGate.tsx',
 'app/you.tsx','app/plus-preview.tsx','components/plus/FreePlusComparison.tsx',
];
const created=['components/BrandCrown.tsx','tv-preview/goaldin-crown.png'];
function fatal(message){throw new Error('V44 STOP: '+message+'. No app sources changed.');}
function once(src,needle,replacement,name){
 const a=src.indexOf(needle);
 if(a<0 || src.indexOf(needle,a+needle.length)!==-1)fatal('Unrecognized '+name);
 return src.slice(0,a)+replacement+src.slice(a+needle.length);
}
function regexOnce(src,re,replacement,name){
 const m=[...src.matchAll(re)];
 if(m.length!==1)fatal('Unrecognized '+name+' (found '+m.length+')');
 return src.replace(re,replacement);
}
const original=new Map();
for(const rel of rels){const f=path.join(root,rel);if(!fs.existsSync(f))fatal('Missing '+rel);original.set(rel,fs.readFileSync(f,'utf8'));}
if(rels.some(rel=>original.get(rel).includes(MARK)))fatal('V44 appears installed or partially installed');
if(created.some(rel=>fs.existsSync(path.join(root,rel))))fatal('A V44 asset already exists');
if(!fs.existsSync('assets/images/goaldin-crown-transparent.png'))fatal('Official crown asset is missing');
const ASSETS=['tools/v44-assets/BrandCrown.tsx.txt','tools/v44-assets/tv-goaldin-crown.png'];
if(ASSETS.some(rel=>!fs.existsSync(path.join(root,rel))))fatal('Extract the complete V44 ZIP before installing');
if(rels.some(rel=>fs.existsSync(path.join(root,rel+'.before-v44.bak'))))fatal('Prior backup exists; inspect it before retrying');

const changes=new Map();
let relay=original.get('tv-preview/local-relay.mjs');
relay=once(relay,"const html=await readFile(new URL('./index.html',import.meta.url));",
  "const html=await readFile(new URL('./index.html',import.meta.url));\nconst crown=await readFile(new URL('./goaldin-crown.png',import.meta.url)); // "+MARK,'local relay asset');
relay=once(relay,"  if(req.method==='GET' && path==='/'){",
  "  if(req.method==='GET' && path==='/goaldin-crown.png'){return send(res,200,crown,'image/png');}\n  if(req.method==='GET' && path==='/'){",'local relay crown endpoint');
// Keep the server-side receivedAt timestamp. The TV uses it to interpolate
// the phone's reported seconds, avoiding emulator-vs-laptop clock skew.
if(!relay.includes('receivedAt=Date.now()')||!relay.includes('age<3500'))fatal('Local relay timer flow differs from expected code');
changes.set('tv-preview/local-relay.mjs',relay);

let html=original.get('tv-preview/index.html');
html=once(html,'.brand span{color:#e0f6f8}',
 '.brand span{color:#e0f6f8}.brand-row{display:flex;align-items:center;gap:clamp(8px,1vw,17px)}.brand-crown{width:clamp(32px,4vw,65px);height:clamp(32px,4vw,65px);object-fit:contain;flex-shrink:0}.overall-time{margin-top:7px;color:var(--muted);font-size:clamp(13px,1.15vw,18px);font-weight:800}',
 'TV brand CSS');
html=once(html,'<div class="brand">♛ GOAL’D IN <span>LIVE</span></div>',
 '<div class="brand-row"><img class="brand-crown" src="goaldin-crown.png" alt=""><div class="brand">GOAL’D IN <span>LIVE</span></div></div>',
 'TV logo');
html=once(html,'<div id="timerStatus" class="status">NO SESSION CONNECTED</div>',
 '<div id="timerStatus" class="status">NO SESSION CONNECTED</div><div id="overall" class="overall-time">Phone timer sync · local development test</div>',
 'TV timer detail');
html=once(html,"  let state=null,connected=false,receivedAt=null;",
 "  let state=null,connected=false,receivedAt=null; // "+MARK,"TV clock anchor");
html=once(html,
 "    if(!connected||!state){$('badge').textContent='WAITING FOR EMULATOR';$('clock').textContent='00:00';$('timerStatus').textContent='NO SESSION CONNECTED';$('bpm').innerHTML='— <small>BPM</small>';updateZone('unavailable',false);return;}",
 "    if(!connected||!state){$('badge').textContent='WAITING FOR EMULATOR';$('clock').textContent='00:00';$('timerStatus').textContent='NO SESSION CONNECTED';$('overall').textContent='Phone timer sync · local development test';$('bpm').innerHTML='— <small>BPM</small>';updateZone('unavailable',false);return;}",
 'TV offline clock');
html=once(html,
 '    const seconds=t.running&&t.endAt?Math.max(0,Math.ceil((t.endAt-Date.now())/1000)):t.remainingSeconds;',
 `    // Use the phone's published remaining seconds, not its absolute Unix time.\n    // Android emulators and laptops may have different clocks. Interpolate\n    // against the relay's own receive time (same clock as this browser).\n    const ageMs=receivedAt===null?0:Math.max(0,Date.now()-receivedAt);\n    const seconds=t.running?Math.max(0,Math.ceil((t.remainingSeconds*1000-ageMs)/1000)):t.remainingSeconds;`,
 'TV countdown calculation');
html=once(html,
 "    $('timerStatus').textContent=t.running?'TIMER RUNNING IN GOAL’D IN':t.done?'WORKOUT TIMER FINISHED':seconds>0?'TIMER PAUSED':'WORKSPACE READY';",
 "    $('timerStatus').textContent=t.running?'TIMER RUNNING IN GOAL’D IN':t.done?'WORKOUT TIMER FINISHED':seconds>0?'TIMER PAUSED':'WORKSPACE READY';\n    $('overall').textContent=t.running?'Synced to phone · remaining workout time':t.done?'Completed in GOAL’D IN':seconds>0?'Paused on phone':'Start the timer in the emulator';",
 'TV timer status');
changes.set('tv-preview/index.html',html);

let goal=original.get('app/goal/milestone/[milestoneId].tsx');
if(!goal.includes('localDisplayDataRef.current.secondsLeft=fullWorkoutSecondsLeft')||
   !goal.includes('remainingSeconds:d.secondsLeft'))fatal('Workout sender differs from expected group relay');
// Keep existing full-workout display semantics. V44 only fixes browser skew.
goal=once(goal,"import DrawerLayoutHelper from '../../../components/DrawerLayoutHelper';",
 "import DrawerLayoutHelper from '../../../components/DrawerLayoutHelper';\nimport BrandCrown from '../../../components/BrandCrown'; // "+MARK,
 'Workout Live crown import');
goal=once(goal,'<Text style={s.workoutLiveHeading}>♛  WORKOUT LIVE</Text>',
 '<View style={{flexDirection:\'row\',alignItems:\'center\',gap:6}}><BrandCrown size={22}/><Text style={s.workoutLiveHeading}>WORKOUT LIVE</Text></View>',
 'Workout Live crown');
changes.set('app/goal/milestone/[milestoneId].tsx',goal);

let live=original.get('app/live-preview.tsx');
live=once(live,"import { router } from 'expo-router';",
 "import { router } from 'expo-router';\nimport BrandCrown from '@/components/BrandCrown'; // "+MARK,
 'group preview crown import');
live=once(live,
 '<View style={{flex:1}}><Text style={s.brand}>♕ GOAL’D IN <Text style={{color:\'#FDF5D9\'}}>LIVE</Text></Text><Text style={s.sub}>GROUP WORKOUT · TV LAYOUT PREVIEW</Text></View>',
 '<View style={{flex:1}}><View style={{flexDirection:\'row\',alignItems:\'center\',gap:7}}><BrandCrown size={29}/><Text style={s.brand}>GOAL’D IN <Text style={{color:\'#FDF5D9\'}}>LIVE</Text></Text></View><Text style={s.sub}>GROUP WORKOUT · TV LAYOUT PREVIEW</Text></View>',
 'group preview branded crown');
changes.set('app/live-preview.tsx',live);

let avatar=original.get('components/CircleAvatar.tsx');
avatar=once(avatar,"import Svg, { Path } from 'react-native-svg';",
 "import BrandCrown from './BrandCrown'; // "+MARK,
 'Circle crown import');
avatar=regexOnce(avatar,/: fallback === 'crown' \? <Svg[\s\S]*?<\/Svg> : <Text style=\{\[styles\.initials, \{ fontSize: size \* 0\.34 \}]}\>\{initials\}<\/Text>/g,
 ": fallback === 'crown' ? <BrandCrown size={size * 0.60}/> : <Text style={[styles.initials, { fontSize: size * 0.34 }]}>{initials}</Text>",
 'Circle fallback crown');
changes.set('components/CircleAvatar.tsx',avatar);

let feed=original.get('components/CirclePeopleFeed.tsx');
feed=once(feed,"import GoalDinEmojiText from '@/components/GoalDinEmojiText';",
 "import GoalDinEmojiText from '@/components/GoalDinEmojiText';\nimport BrandCrown from '@/components/BrandCrown'; // "+MARK,
 'Circle feed crown import');
feed=once(feed,'<Text style={styles.momentumCaption}>👑 MY LEVEL</Text>',
 '<View style={{flexDirection:\'row\',alignItems:\'center\',gap:5}}><BrandCrown size={17}/><Text style={styles.momentumCaption}>MY LEVEL</Text></View>',
 'Circle level crown');
// Social text composed on behalf of a person shouldn't automatically insert a
// platform-dependent emoji which is not the branded GOAL'D IN crown.
const crownInLevelText=(feed.match(/👑 Level/g)||[]).length;
if(crownInLevelText!==2)fatal('Unexpected Circle crown captions');
feed=feed.replace(/👑 Level/g,'GOAL’D IN Level');
feed=once(feed,
 "<Image source={require('../assets/images/goaldin-share-crown.png')} style={styles.shareCrown} resizeMode=\"contain\"/>",
 '<BrandCrown size={25}/>',
 'Circle sharing crown');
changes.set('components/CirclePeopleFeed.tsx',feed);

let legal=original.get('components/legal/LegalAcceptanceGate.tsx');
legal=once(legal,"import { LegalDocumentView, type DocumentKind } from './LegalDocumentView';",
 "import { LegalDocumentView, type DocumentKind } from './LegalDocumentView';\nimport BrandCrown from '../BrandCrown'; // "+MARK,
 'Legal crown import');
legal=once(legal,'<Text style={{color:G,fontWeight:\'900\',letterSpacing:2}}>♛ GOAL\'D IN</Text>',
 '<View style={{flexDirection:\'row\',alignItems:\'center\',gap:7}}><BrandCrown size={25}/><Text style={{color:G,fontWeight:\'900\',letterSpacing:2}}>GOAL\'D IN</Text></View>',
 'Legal crown');
changes.set('components/legal/LegalAcceptanceGate.tsx',legal);

let you=original.get('app/you.tsx');
if(!you.includes('♛ PLANS'))fatal('Install V38 PLANS badge first. Avoid labelling an unverified account PLUS');
you=once(you,"import { router, useFocusEffect } from 'expo-router';",
 "import { router, useFocusEffect } from 'expo-router';\nimport BrandCrown from '@/components/BrandCrown'; // "+MARK,
 'YOU crown import');
you=once(you,'<Text style={{color:G,fontWeight:\'900\',fontSize:10}}>♛ PLANS</Text>',
 '<View style={{flexDirection:\'row\',alignItems:\'center\',gap:4}}><BrandCrown size={14}/><Text style={{color:G,fontWeight:\'900\',fontSize:10}}>PLANS</Text></View>',
 'YOU plans button crown');
changes.set('app/you.tsx',you);

let plus=original.get('app/plus-preview.tsx');
plus=once(plus,"import { PlusMembershipStatus } from '@/components/plus/PlusMembershipStatus';",
 "import { PlusMembershipStatus } from '@/components/plus/PlusMembershipStatus';\nimport BrandCrown from '@/components/BrandCrown'; // "+MARK,
 'PLUS crown import');
plus=regexOnce(plus,/<Text style=\{\{color:GOLD,fontSize:(?:11|12),fontWeight:'900',letterSpacing:(?:1|1\.2)\}\}>♛ GOAL'D IN · MEMBERSHIPS<\/Text>/g,
 '<View style={{flexDirection:\'row\',alignItems:\'center\',gap:7}}><BrandCrown size={18}/><Text style={{color:GOLD,fontSize:11,fontWeight:\'900\',letterSpacing:1}}>GOAL\'D IN · MEMBERSHIPS</Text></View>',
 'PLUS title crown');
changes.set('app/plus-preview.tsx',plus);

let matrix=original.get('components/plus/FreePlusComparison.tsx');
matrix=once(matrix,"import { Pressable, Text, View } from 'react-native';",
 "import { Pressable, Text, View } from 'react-native';\nimport BrandCrown from '../BrandCrown'; // "+MARK,
 'Membership matrix crown import');
matrix=once(matrix,"<Text style={{ color: GOLD, fontWeight: '900', fontSize: 14 }}>♛ PLUS</Text>",
 "<View style={{flexDirection:'row',alignItems:'center',gap:5}}><BrandCrown size={18}/><Text style={{ color: GOLD, fontWeight: '900', fontSize: 14 }}>PLUS</Text></View>",
 'Membership matrix PLUS crown');
changes.set('components/plus/FreePlusComparison.tsx',matrix);

for(const [rel,s] of changes){if(!s.includes(MARK)&&!['tv-preview/index.html','components/CirclePeopleFeed.tsx'].includes(rel))fatal('Missing version marker '+rel);if(s===original.get(rel))fatal('No change produced for '+rel);}
// Preflight COMPLETE before any writes. Back up each existing file without replacing.
const backed=[],written=[];
try{
 for(const rel of rels){const filename=path.join(root,rel);fs.copyFileSync(filename,filename+'.before-v44.bak',fs.constants.COPYFILE_EXCL);backed.push(filename);}
 for(const [rel,content] of changes){const f=path.join(root,rel);const before=original.get(rel);fs.writeFileSync(f,before.includes('\r\n')?content.replace(/\n/g,'\r\n'):content);written.push(f);}
 fs.copyFileSync('tools/v44-assets/BrandCrown.tsx.txt',created[0],fs.constants.COPYFILE_EXCL);
 fs.copyFileSync('tools/v44-assets/tv-goaldin-crown.png',created[1],fs.constants.COPYFILE_EXCL);
 console.log('V44 READY: local laptop timer follows published remaining seconds, official GOAL’D IN crowns used in key screens.');
 console.log('Development-only relay; no real HR broadcast or multi-person joining.');
}catch(err){
 for(const [rel,content] of original){try{fs.writeFileSync(path.join(root,rel),content);}catch{}}
 for(const rel of created){try{fs.rmSync(path.join(root,rel),{force:true});}catch{}}
 console.error('V44 could not complete; attempted to restore source:',err.message);process.exitCode=1;
}
