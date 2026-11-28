// Standalone clock: pure state, independent of goals, UI and devices.
export type Plan = { mode:'stopwatch'|'countdown'|'intervals'; stages:{label:string;seconds:number;kind?:string;purpose?:string;cue?:string}[]; program?:boolean };
export type Clock = { status:'ready'|'starter'|'running'|'paused'|'finished'; since:number; elapsed:number };
export const ready = ():Clock => ({status:'ready',since:0,elapsed:0});
export const totalMs = (p:Plan) => p.mode==='stopwatch'?Infinity:p.stages.reduce((n,s)=>n+s.seconds*1000,0);
export function elapsed(c:Clock,now:number,p:Plan){return Math.min(totalMs(p),c.elapsed+(c.status==='running'?Math.max(0,now-c.since):0));}
export function tick(c:Clock,now:number,p:Plan):Clock {
 if(c.status==='starter'&&now>=c.since+5000){return tick({...c,status:'running',since:c.since+5000},now,p);}
 if(c.status==='running'&&elapsed(c,now,p)>=totalMs(p))return {...c,status:'finished',elapsed:totalMs(p)};
 return c;
}
export function command(c:Clock,action:'start'|'pause'|'resume'|'finish'|'reset',now:number,p:Plan):Clock {
 c=tick(c,now,p);
 if(action==='reset')return ready();
 if(action==='start'&&c.status==='ready')return {...c,status:'starter',since:now};
 if(action==='pause'&&c.status==='running')return {...c,status:'paused',elapsed:elapsed(c,now,p)};
 if(action==='resume'&&c.status==='paused')return {...c,status:'running',since:now};
 if(action==='finish'&&(c.status==='running'||c.status==='paused'))return {...c,status:'finished',elapsed:elapsed(c,now,p)};
 return c;
}
export function stageAt(p:Plan,ms:number){let end=0;for(let i=0;i<p.stages.length;i++){end+=p.stages[i].seconds*1000;if(ms<end)return {index:i,label:p.stages[i].label,remaining:Math.ceil((end-ms)/1000),kind:p.stages[i].kind,purpose:p.stages[i].purpose,cue:p.stages[i].cue};}return null;}
export function makePlan(mode:Plan['mode'],duration:string,work:string,rest:string,rounds:string):Plan|null {
 const valid=(s:string,min:number,max:number)=>/^\d+$/.test(s.trim())&&Number(s)>=min&&Number(s)<=max;
 if(mode==='stopwatch')return {mode,stages:[]};
 if(mode==='countdown')return valid(duration,1,86400)?{mode,stages:[{label:'Workout',seconds:Number(duration)}]}:null;
 if(!valid(work,1,3600)||!valid(rest,1,3600)||!valid(rounds,1,100)||Number(rounds)*(Number(work)+Number(rest))>86400)return null;
 const stages:Plan['stages']=[];for(let i=0;i<Number(rounds);i++){stages.push({label:`Work ${i+1}/${rounds}`,seconds:Number(work)});if(i<Number(rounds)-1)stages.push({label:`Rest ${i+1}/${rounds}`,seconds:Number(rest)});}return {mode,stages};
}
export function relayTimer(c:Clock,now:number,p:Plan){const ms=elapsed(c,now,p),starter=c.status==='starter',running=c.status==='running';const stage=p.mode==='intervals'&&(running||c.status==='paused')?stageAt(p,ms):null;return {program:!!p.program,stageLabel:p.program?stage?.label??null:null,nextStageLabel:p.program&&stage?p.stages[stage.index+1]?.label??null:null,stageIndex:stage?.index??null,stageCount:stage?p.stages.length:null,stageRemainingSeconds:stage?.remaining??null,mode:starter?'starter':p.mode==='stopwatch'?'stopwatch':'countdown',running:starter||running,endAt:running&&p.mode!=='stopwatch'?now+totalMs(p)-ms:null,starterRemainingMs:starter?Math.max(0,5000-(now-c.since)):0,elapsedSeconds:Math.floor(ms/1000),remainingSeconds:p.mode==='stopwatch'||c.status==='ready'?0:Math.max(0,Math.ceil((totalMs(p)-ms)/1000)),paused:c.status==='paused',done:c.status==='finished'};}
