import {elapsed} from './standaloneClock';
import type {Clock,Plan} from './standaloneClock';
export type Cue={at:number;title:string;body:string};
// Only future stage boundaries, never replay elapsed stages after resume.
export function futureCues(c:Clock,p:Plan,now:number):Cue[]{
 if(c.status!=='running'||p.mode==='stopwatch')return [];
 const used=elapsed(c,now,p);let boundary=0;const cues:Cue[]=[];
 for(let i=0;i<p.stages.length;i++){
  boundary+=p.stages[i].seconds*1000;
  if(boundary<=used)continue;
  const next=p.stages[i+1];cues.push({at:now+boundary-used,title:next?next.label:'Workout complete',body:next?'Begin '+next.label.toLowerCase()+'.':'Your timer has finished.'});
 }
 return cues;
}
export const cueTag='goaldin-standalone-locked-v47d';
export type CueAdapter={list:()=>Promise<{id:string;owned:boolean}[]>;cancel:(id:string)=>Promise<void>;schedule:(cue:Cue)=>Promise<string>};
// Serialize re-arm/cancel so rapid pause/resume cannot leave a stale schedule.
export function cueQueue(a:CueAdapter,now=Date.now){
 let generation=0;let tail:Promise<unknown>=Promise.resolve();
 const replace=(cues:Cue[])=>{const mine=++generation;const task=tail.catch(()=>{}).then(async()=>{
  const all=await a.list();for(const item of all)if(item.owned)await a.cancel(item.id);
  if(mine!==generation)return 0;
  const pending=cues.filter(c=>c.at>now());
  // iOS has a finite pending notification budget; reserve room for other app reminders.
  if(pending.length>Math.min(48,Math.max(0,60-all.filter(x=>!x.owned).length)))throw Error('Too many stages for lock-screen alerts. Use fewer rounds or foreground voice.');
  const created:string[]=[];try{for(const cue of pending){if(mine!==generation||cue.at<=now())break;created.push(await a.schedule(cue));}
   if(mine!==generation||created.length!==pending.length){for(const id of created)await a.cancel(id);if(mine===generation)throw Error('A stage was too close to schedule. Use longer stages.');return 0;}return created.length;
  }catch(e){for(const id of created)await a.cancel(id).catch(()=>{});throw e;}
 });tail=task;return task;};return {replace};
}
