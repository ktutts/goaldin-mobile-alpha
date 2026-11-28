const fs=require('node:fs'),assert=require('node:assert/strict'),ts=require('typescript'),vm=require('node:vm'),cp=require('node:child_process');
const read=f=>fs.readFileSync(f,'utf8');const adapter='packages/zoned-in-engine/native/appleWatchReceiver.ts';
function compile(f){const r=ts.transpileModule(read(f),{fileName:f,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});assert.equal(r.diagnostics.filter(d=>d.category===1).length,0,f);return r.outputText;}
const core={exports:{}};new Function('exports','module',compile('packages/zoned-in-engine/core/watchHeartRate.ts'))(core.exports,core);
const bridge={enableReceiving:async()=>true,snapshot:async()=>'{"status":"waiting"}',disconnect:async()=>{}};let calls=0;
function load(os,version,native){const m={exports:{}};new Function('exports','module','require',compile(adapter))(m.exports,m,id=>id==='expo'?{requireOptionalNativeModule:()=>{calls++;return native;}}:id==='react-native'?{Platform:{OS:os,Version:version}}:core.exports);return m.exports;}
assert.equal(load('android',36,bridge).appleWatchReceiver(),null);assert.equal(load('ios','16.7',bridge).appleWatchReceiver(),null);assert.equal(load('ios','unknown',bridge).appleWatchReceiver(),null);assert.equal(calls,0);assert.equal(load('ios','17.0',null).appleWatchReceiver(),null);
const api=load('ios','26.6',bridge);assert.equal(api.appleWatchReceiver(),bridge);const now=1800000000000;const valid={v:1,kind:'heart_rate',bpm:121.5,at:now-1000};const snap=(status,packet)=>api.readWatchSnapshot(JSON.stringify({status,packet}),now);
assert.deepEqual(snap('live',valid),{status:'live',packet:valid});assert.deepEqual(snap('live',{...valid,at:now-10001}),{status:'waiting',packet:null});for(const status of ['waiting','paused','ended','lost','off'])assert.deepEqual(snap(status,valid),{status,packet:null});assert.equal(snap('fake',valid),null);assert.equal(api.readWatchSnapshot('bad',now),null);assert.equal(snap('live',{...valid,bpm:999}).packet,null);assert.equal(snap('live',{...valid,at:now+2001}).packet,null);
for(const f of ['app/workout-live.tsx','app/connected-devices.tsx'])compile(f);
const live=read('app/workout-live.tsx');for(const text of ['watchStop.current?.()','attempt.current!==id','if(busy.current||watchStop.current','setReading(snapshot.packet?','receiver.disconnect()','End the workout on your watch','simulatedBpm:d.simulated?d.bpm:null','const simulated=false'])assert(live.includes(text),text);
const kit='native-watch-pilot/build-kit/';const swift=read(kit+'module/ios/ZonedInWatchReceiverModule.swift');for(const text of ['workoutSessionMirroringStartHandler','didFinishLaunchingWithOptions','self.enabled','p.at > self.newestAt','workoutSession.state == .running','self.disconnect("lost")','WatchPacket.validated(encoded)'])assert(swift.includes(text),text);assert(!swift.includes('URLSession'));
const moduleConfig=JSON.parse(read(kit+'module/expo-module.config.json'));assert.deepEqual(moduleConfig.platforms,['apple']);assert(moduleConfig.apple.appDelegateSubscribers.includes('ZonedInWatchAppDelegateSubscriber'));
const config=require('../'+kit+'target/expo-target.config.js')({ios:{bundleIdentifier:'com.mygoaldin.app'}});assert.equal(config.type,'watch');assert.equal(config.deploymentTarget,'10.0');assert.equal(config.bundleIdentifier,'.watchkitapp');assert(config.entitlements['com.apple.developer.healthkit']);assert(read(kit+'target/Info.plist').includes('workout-processing'));
const app=JSON.parse(read('app.json'));assert.equal(app.expo.ios.bundleIdentifier,'com.mygoaldin.app');const enable=cp.spawnSync(process.execPath,['tools/enable-v49f2-watch-pilot.cjs'],{encoding:'utf8'});assert.notEqual(enable.status,0);assert(enable.stderr.includes('--separate-pilot'));const os=require('node:os'),path=require('node:path');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'gd-watch-setup-'));
try {
 fs.mkdirSync(path.join(tmp,'tools'),{recursive:true});fs.copyFileSync('tools/enable-v49f2-watch-pilot.cjs',path.join(tmp,'tools/enable-v49f2-watch-pilot.cjs'));
 fs.mkdirSync(path.join(tmp,'native-watch-pilot'),{recursive:true});fs.cpSync(kit,path.join(tmp,'native-watch-pilot/build-kit'),{recursive:true});
 fs.writeFileSync(path.join(tmp,'app.json'),JSON.stringify(app));fs.writeFileSync(path.join(tmp,'package.json'),JSON.stringify({dependencies:{'@bacons/apple-targets':'4.0.7'}}));
 const dep=path.join(tmp,'node_modules/@bacons/apple-targets');fs.mkdirSync(dep,{recursive:true});fs.writeFileSync(path.join(dep,'package.json'),JSON.stringify({name:'@bacons/apple-targets',version:'4.0.7'}));
 const script=path.join(tmp,'tools/enable-v49f2-watch-pilot.cjs');
 const currentBuild=Number(app.expo.ios.buildNumber);
 const buildFloor=Number.isFinite(currentBuild)?currentBuild:0;
 const next=String(buildFloor+1);
 assert.notEqual(cp.spawnSync(process.execPath,[script,'--separate-pilot','--build='+String(buildFloor)]).status,0);
 assert.equal(cp.spawnSync(process.execPath,[script,'--separate-pilot','--build='+next],{encoding:'utf8'}).status,0);
 const updated=JSON.parse(fs.readFileSync(path.join(tmp,'app.json'),'utf8'));assert.equal(updated.expo.ios.buildNumber,next);assert.deepEqual(updated.expo.android,app.expo.android);assert.equal(updated.expo.plugins.at(-1),'@bacons/apple-targets');assert(fs.existsSync(path.join(tmp,'targets/zoned-in-watch/Info.plist')));assert(fs.existsSync(path.join(tmp,'modules/zoned-in-watch-receiver/ios/ZonedInWatchReceiverModule.swift')));
 assert.notEqual(cp.spawnSync(process.execPath,[script,'--separate-pilot','--build='+String(Number(next)+1)]).status,0);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
console.log('V49F2 PASS: optional iOS module, real-sample freshness, pause/end/loss handling, mutual exclusion guards, target configuration, TS/TSX syntax. Apple SDK compile, plugin prebuild, signing and physical Watch test pending.');
