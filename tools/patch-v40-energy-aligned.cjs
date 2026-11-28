// GOAL'D IN V40 Energy Alignment: correct USER-FACING labels only.
// Keeps data values ('high'|'medium'|'low') and permissions unchanged.
const fs=require('fs');
const path=require('path');
const fileA='app/health-data.android.tsx';
const fileI='app/health-data.ios.tsx';
const marker='GOALDIN_V40_DISCOVERY_PACE';
const ready=['app/discover.tsx',fileA,fileI,'lib/capacity.ts'];
function replaceOnce(s, before, after, label){
  if(s.includes(after) && !s.includes(before)) return s;
  const first=s.indexOf(before);
  if(first<0||s.indexOf(before,first+before.length)>=0)
    throw new Error('V40 ENERGY STOP: expected one match for '+label+'; no energy files changed');
  return s.slice(0,first)+after+s.slice(first+before.length);
}
function changeAndroid(s){
  s=replaceOnce(s,"<Text style={styles.panelTitle}>YOUR PACE · COACH CAN USE THIS</Text>",
    "<Text style={styles.panelTitle}>YOUR ENERGY TODAY</Text>","Android heading");
  s=replaceOnce(s,"<Text style={styles.paceTitle}>How would you like to approach today?</Text>",
    "<Text style={styles.paceTitle}>How much energy do you have?</Text>","Android question");
  for(const [level,oldLabel,newLabel] of [
    ['high','PUSH','HIGH ENERGY'],['medium','STEADY','OKAY ENERGY'],['low','LIGHT','LOW ENERGY']]){
    s=replaceOnce(s,"level: '"+level+"' as const, title: '"+oldLabel+"'",
      "level: '"+level+"' as const, title: '"+newLabel+"'","Android "+level+" label");
  }
  s=replaceOnce(s,"Coach can use your manually chosen pace in supported TODAY check-ins.",
    "Coach can use your chosen energy level in supported TODAY check-ins.","Android text");
  return s;
}
function changeIOS(s){
  s=replaceOnce(s,'<Text style={styles.noticeTitle}>YOUR PACE · COACH CAN USE THIS</Text>',
    '<Text style={styles.noticeTitle}>YOUR ENERGY TODAY</Text>','iOS heading');
  s=replaceOnce(s,'How would you like to approach today? Optional, never a recovery score.',
    'How much energy do you have? Optional, never a recovery score.','iOS question');
  for(const [level,oldLabel,newLabel] of [
    ['high','PUSH','HIGH ENERGY'],['medium','STEADY','OKAY ENERGY'],['low','LIGHT','LOW ENERGY']]){
    s=replaceOnce(s,"level:'"+level+"' as const,title:'"+oldLabel+"'",
      "level:'"+level+"' as const,title:'"+newLabel+"'","iOS "+level+" label");
  }
  s=replaceOnce(s,"Coach can use your manually chosen pace in supported TODAY check-ins.",
    "Coach can use your chosen energy level in supported TODAY check-ins.","iOS text");
  return s;
}
try{
  const mark=ready.map(n=>fs.existsSync(n)&&fs.readFileSync(n,'utf8').includes(marker));
  if(mark.some(Boolean)&&!mark.every(Boolean))throw new Error('V40 ENERGY STOP: V40 only partly installed. No changes made.');
  if(!mark.some(Boolean)){
    console.log('Installing V40 Discovery + health compatibility first.');
    // This is only invoked when none of the four V40 files is already modified.
    require('./patch-v40-discovery-pace.cjs');
  }
  if(!ready.every(n=>fs.existsSync(n)&&fs.readFileSync(n,'utf8').includes(marker)))
    throw new Error('V40 ENERGY STOP: base installation not complete; energy labels not changed.');
  const priorA=fs.readFileSync(fileA,'utf8'),priorI=fs.readFileSync(fileI,'utf8');
  const newA=changeAndroid(priorA),newI=changeIOS(priorI);
  if(newA===priorA&&newI===priorI){console.log('V40 ENERGY READY: already aligned.');process.exit(0);}
  if(newA===priorA||newI===priorI)throw new Error('V40 ENERGY STOP: partial energy alignment. No files changed.');
  for(const n of [fileA,fileI])
    if(fs.existsSync(n+'.before-v40-energy.bak'))
      throw new Error('V40 ENERGY STOP: old energy backup exists for '+n);
  fs.writeFileSync(fileA+'.before-v40-energy.bak',priorA);
  fs.writeFileSync(fileI+'.before-v40-energy.bak',priorI);
  fs.writeFileSync(fileA,newA);fs.writeFileSync(fileI,newI);
  console.log('V40 ENERGY READY: HIGH / OKAY / LOW ENERGY on Android and iOS. Existing high/medium/low storage unchanged.');
} catch(e){console.error(String(e.message||e));process.exitCode=1;}
