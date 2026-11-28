// Source/behavior smoke tests; run after installing V44, then npx.cmd tsc --noEmit.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {spawn}=require('node:child_process');
const path=require('node:path');
let ts;
try {ts=require('typescript');}catch{ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript');}
const rels=[
 'app/goal/milestone/[milestoneId].tsx','app/live-preview.tsx',
 'components/CircleAvatar.tsx','components/CirclePeopleFeed.tsx',
 'components/legal/LegalAcceptanceGate.tsx', 'app/you.tsx',
 'app/plus-preview.tsx','components/plus/FreePlusComparison.tsx',
 'components/BrandCrown.tsx',
];
for(const name of rels){
 const source=fs.readFileSync(name,'utf8');
 const result=ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 assert.equal(result.parseDiagnostics.length,0,`${name}: ${result.parseDiagnostics.map(x=>x.messageText).join('; ')}`);
 assert(!/[♛♕👑]/u.test(source),`unbranded crown left in ${name}`);
}
const branded=fs.readFileSync('components/BrandCrown.tsx','utf8');
assert(branded.includes('goaldin-crown-transparent.png'));
const goal=fs.readFileSync('app/goal/milestone/[milestoneId].tsx','utf8');
assert(goal.includes('remainingSeconds:d.secondsLeft'));
assert(goal.includes('localDisplayDataRef.current.secondsLeft=fullWorkoutSecondsLeft'));
assert(!goal.includes('simulatedBpm:heartBpm'));
const relay=fs.readFileSync('tv-preview/local-relay.mjs','utf8');
assert(relay.includes("const host='127.0.0.1'"),'Relay MUST remain loopback-only');
assert(relay.includes('age<3500'),'Relay should mark stale data disconnected');
assert(!relay.includes("'0.0.0.0'"));
const html=fs.readFileSync('tv-preview/index.html','utf8');
assert(html.includes('goaldin-crown.png'));
assert(html.includes('t.remainingSeconds*1000-ageMs'),'Clock must use published remaining time');
assert(!html.includes('(t.endAt-Date.now())'),'Do not mix host and emulator absolute clock');
const embedded=html.match(/<script>([\s\S]*?)<\/script>/);
assert(embedded,'TV script missing');
new vm.Script(embedded[1],{filename:'tv-preview/index.html inline script'});
const bytes=fs.readFileSync('tv-preview/goaldin-crown.png');
assert(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
const demo=(remainingSeconds,receivedAt,now,running)=>running
 ? Math.max(0,Math.ceil((remainingSeconds*1000-Math.max(0,now-receivedAt))/1000)) : remainingSeconds;
assert.equal(demo(60,10000,10000,true),60);
assert.equal(demo(60,10000,11000,true),59);
assert.equal(demo(60,10000,15000,true),55);
assert.equal(demo(60,10000,15000,false),60);
async function main(){
 // Run relay on its original localhost endpoint; do not reach external networks.
 const child=spawn(process.execPath,['tv-preview/local-relay.mjs'],{stdio:'pipe'});
 let started=false,details='';
 child.stdout.on('data',b=>{details+=b.toString();});
 child.stderr.on('data',b=>{details+=b.toString();});
 try{
  for(let i=0;i<28;i++){
   if(child.exitCode!==null)throw Error('Relay terminated: '+details);
   try{const response=await fetch('http://127.0.0.1:8787/api/state');if(response.ok){started=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,100));
  }
  assert(started,'Relay did not start');
  const png=await fetch('http://127.0.0.1:8787/goaldin-crown.png');
  assert.equal(png.status,200);
  assert.equal(png.headers.get('content-type'),'image/png');
  assert.equal((await png.arrayBuffer()).byteLength,bytes.length);
  let response=await fetch('http://127.0.0.1:8787/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'emulator_workspace',timer:{running:true,endAt:Date.now()+95000,remainingSeconds:95,done:false},simulatedBpm:null})});
  assert.equal(response.status,200,'Relay did not accept permitted demo timer');
  response=await fetch('http://127.0.0.1:8787/api/state');
  const state=await response.json();
  assert.equal(state.connected,true);
  assert.equal(state.state.timer.remainingSeconds,95);
  assert(typeof state.receivedAt==='number');
  assert.equal(state.state.simulatedBpm,null);
  response=await fetch('http://127.0.0.1:8787/api/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(response.status,200);
  console.log('V44 PASS: TSX syntax, official crowns, host-clock countdown, local relay timer + PNG, privacy checks.');
 }finally{child.kill();}
}
main().catch(e=>{console.error('V44 TEST FAIL:',e.message);process.exitCode=1;});
