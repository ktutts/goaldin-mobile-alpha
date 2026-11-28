// GOAL'D IN LIVE / Local Emulator Link V3: development-only loopback relay.
// Run: node tv-preview/local-relay.mjs
// Browser: http://localhost:8787   Emulator bridge: http://10.0.2.2:8787
// No authentication, multi-user joining, personal health data, or real BLE sharing.
// Never deploy this relay to a public server or expose it on a LAN.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
const host='127.0.0.1';
const port=8787;
let latest=null;
let receivedAt=0;
const html=await readFile(new URL('./index.html',import.meta.url));
const crown=await readFile(new URL('./goaldin-crown.png',import.meta.url)); // GOALDIN_V44_LOCAL_CLOCK_BRAND
function send(res,code,body,contentType='application/json; charset=utf-8'){
  res.writeHead(code,{'Content-Type':contentType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  res.end(body);
}
const server=http.createServer(async (req,res)=>{
  const path=(req.url??'').split('?')[0];
  if(req.method==='GET' && path==='/goaldin-crown.png'){return send(res,200,crown,'image/png');}
  if(req.method==='GET' && path==='/'){
    return send(res,200,html,'text/html; charset=utf-8');
  }
  if(req.method==='GET' && path==='/api/state'){
    const age=receivedAt?Date.now()-receivedAt:null;
    const connected=latest!==null&&age!==null&&age<3500;
    return send(res,200,JSON.stringify({connected,receivedAt:connected?receivedAt:null,
      state:connected?latest:null}));
  }
  if(req.method==='POST' && (path==='/api/state'||path==='/api/stop')){
    if(!(req.headers['content-type']??'').startsWith('application/json')) return send(res,415,'{"error":"JSON required"}');
    let raw='';
    try{
      for await (const chunk of req){raw+=chunk;if(raw.length>2048)throw Error('payload too large');}
      const body=JSON.parse(raw||'{}');
      if(path==='/api/stop'){latest=null;receivedAt=0;return send(res,200,'{"ok":true}');}
      if(body?.kind!=='emulator_workspace'||typeof body.timer!=='object') return send(res,400,'{"error":"bad payload"}');
      const t=body.timer;
      const endAt=Number.isFinite(t.endAt)?Math.trunc(t.endAt):null;
      const remainingSeconds=Number.isFinite(t.remainingSeconds)?Math.max(0,Math.min(86400,Math.round(t.remainingSeconds))):0;
      const mode=t.mode==='starter'?'starter':t.mode==='stopwatch'?'stopwatch':'countdown'; // GOALDIN_V46B_ACTIVITY_CLOCK
      const starterRemainingMs=Number.isFinite(t.starterRemainingMs)?Math.max(0,Math.min(5000,Math.round(t.starterRemainingMs))):0;
      const elapsedSeconds=Number.isFinite(t.elapsedSeconds)?Math.max(0,Math.min(86400,Math.floor(t.elapsedSeconds))):0;
      const simulatedBpm=Number.isFinite(body.simulatedBpm)&&body.simulatedBpm>=25&&body.simulatedBpm<=250 ? Math.round(body.simulatedBpm):null;
      // Only simulated classification, never real HR or target boundaries.
      const simulatedZone=simulatedBpm!==null&&['below','within','above','high'].includes(body.simulatedZone)?body.simulatedZone:'unavailable';
      const source=body.source==='standalone'?'standalone':'goal';
      const program=source==='standalone'&&t.program===true;
      const label=x=>typeof x==='string'&&x.length<=28&&!/[\x00-\x1f\x7f]/.test(x)?x:null;
      const hasStage=source==='standalone'&&mode==='countdown'&&Number.isInteger(t.stageCount)&&t.stageCount>=1&&t.stageCount<=199&&(program?t.stageCount<=48:t.stageCount%2===1)&&Number.isInteger(t.stageIndex)&&t.stageIndex>=0&&t.stageIndex<t.stageCount&&Number.isInteger(t.stageRemainingSeconds)&&t.stageRemainingSeconds>=0&&t.stageRemainingSeconds<=3600;
      latest={kind:'emulator_workspace',source,timer:{program:program&&hasStage,stageLabel:program&&hasStage?label(t.stageLabel):null,nextStageLabel:program&&hasStage?label(t.nextStageLabel):null,stageIndex:hasStage?t.stageIndex:null,stageCount:hasStage?t.stageCount:null,stageRemainingSeconds:hasStage?t.stageRemainingSeconds:null,running:!!t.running && (mode==='starter'||mode==='stopwatch'||endAt!==null),endAt,mode,starterRemainingMs,elapsedSeconds,remainingSeconds,paused:mode!=='starter'&&!t.running&&t.paused===true,done:mode==='starter'||(!t.running&&t.paused===true)?false:!!t.done},simulatedBpm,simulatedZone};
      receivedAt=Date.now();
      return send(res,200,'{"ok":true}');
    }catch{return send(res,400,'{"error":"invalid payload"}');}
  }
  return send(res,404,'{"error":"not found"}');
});
server.listen(port,host,()=>{
  console.log(`GOAL'D IN LOCAL TEST RELAY ready: http://localhost:${port}`);
  console.log('In the emulator: open Milestone > Heart-Rate/Connected Tools > SHARE TIMER TO LAPTOP.');
  console.log('Development only. Loopback only; no real BLE data, no public/group sharing.');
});
