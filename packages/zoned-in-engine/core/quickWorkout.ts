import {validateTemplate} from './workoutTemplates';
import type {WorkoutTemplate} from './workoutTemplates';
import type {ProgramStage} from './program';
import {catalogById} from './workoutCatalog';
import type {Clock,Plan} from './standaloneClock';
import {elapsed,totalMs} from './standaloneClock';
export type QuickKind='dumbbell'|'walk'|'run'|'row'|'cycle'|'mobility';
// Conservative, deliberately narrow fast path. Ambiguous or complex requests go to review, never silently substitute a workout.
export function quickIntent(raw:string):{kind:QuickKind;minutes:number}|null {
 const s=raw.toLowerCase().trim().replace(/[–—-]/g,' ');
 if(!s||s.length>180||/\b(pain|injur\w*|hurt\w*|pregnan\w*|surgery|dizzy|chest|faint\w*|max|heavy|sprint\w*|hiit|intense|competition|race|marathon|boot camp|no\s|not\s|without|instead|avoid|except|only|upper|lower|arms|legs|back|shoulder|knee|rehab|push ups|pull ups)\b/.test(s))return null;
 const m=s.match(/\b(\d{1,3})\s*(?:minute(?:s)?|min(?:s)?)\b/);const minutes=m?Number(m[1]):20;
 if(minutes<5||minutes>60)return null;
 const matches:QuickKind[]=[];
 if(/\bdumbbells?\b/.test(s))matches.push('dumbbell');
 if(/\bwalk(?:ing)?\b/.test(s))matches.push('walk');
 if(/\b(?:run|running|jog|jogging)\b/.test(s))matches.push('run');
 if(/\b(?:row|rowing|rower)\b/.test(s))matches.push('row');
 if(/\b(?:cycle|cycling|bike|biking)\b/.test(s))matches.push('cycle');
 if(/\b(?:mobility|stretching|stretch)\b/.test(s))matches.push('mobility');
 // Allow only common workout vocabulary; no silent loss of constraints, negations, or unrelated tasks.
 const rest=s.replace(/\b\d{1,3}\s*(?:minutes?|mins?)\b/g,'').replace(/\b(?:give|me|i|want|to|do|a|an|the|my|some|of|for|now|today|please|workout|work|out|exercise|session|full|body|easy|steady|gentle|with|dumbbells?|walk|walking|run|running|jog|jogging|row|rowing|rower|cycle|cycling|bike|biking|mobility|stretching|stretch)\b/g,'').replace(/[\s.,!?]/g,'');
 return matches.length===1&&!rest?{kind:matches[0],minutes}:null;
}
export function buildQuickWorkout(kind:QuickKind,minutes:number):WorkoutTemplate|null {
 if(!Number.isInteger(minutes)||minutes<5||minutes>60)return null;
 const seconds=minutes*60;
 if(kind==='dumbbell'){
  const warm=minutes>=10?180:60,cool=minutes>=10?120:60;
  const remaining=seconds-warm-cool;const block=Math.floor(remaining/3);const stages:ProgramStage[]=[{kind:'warmup',purpose:'base',label:'Warm up',seconds:String(warm),cue:'Gentle movement and light practice.'}];
  ['Goblet squat','Supported dumbbell row','Dumbbell floor press'].forEach((label,i)=>stages.push({kind:'strength',purpose:'base',label,seconds:String(i===2?remaining-block*2:block),cue:'Easy sets; rest within this block.'}));
  stages.push({kind:'cooldown',purpose:'base',label:'Cool down',seconds:String(cool),cue:'Ease off and recover.'});
  return validateTemplate({name:'Full body dumbbells',purpose:'base',mode:'intervals',program:stages});
 }
 const ids={walk:'base.walk.v1',run:'endurance.run.v1',row:'endurance.row.v1',cycle:'endurance.cycle.v1',mobility:'base.mobility.v1'} as const;
 const t=catalogById(ids[kind])?.template;if(!t)return null;
 const warm=minutes>=10?120:60,cool=warm;const stages:ProgramStage[]=[{kind:'warmup',purpose:t.purpose,label:'Warm up',seconds:String(warm),cue:'Start gently.'},{kind:kind==='mobility'?'recovery':'cardio',purpose:t.purpose,label:t.name.slice(0,28),seconds:String(seconds-warm-cool),cue:'Comfortable effort; take breaks.'},{kind:'cooldown',purpose:t.purpose,label:'Cool down',seconds:String(cool),cue:'Ease off.'}];
 return validateTemplate({...t,mode:'intervals',program:stages});
}
// Accumulate real timer-running time independently of program position (skip/repeat do not count as exercise).
export function runningDelta(clock:Clock,plan:Plan,from:number,to:number):number {
 if(to<=from)return 0;
 if(clock.status==='starter'){
  const since=clock.since+5000;if(to<=since)return 0;
  return Math.min(to-Math.max(from,since),Math.max(0,totalMs(plan)-Math.max(0,from-since)));
 }
 if(clock.status!=='running')return 0;
 return Math.min(to-from,Math.max(0,totalMs(plan)-elapsed(clock,from,plan)));
}
