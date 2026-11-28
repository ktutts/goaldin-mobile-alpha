import {elapsed,stageAt,tick,totalMs} from './standaloneClock';
import type {Clock,Plan} from './standaloneClock';
export const stageKinds=['warmup','strength','cardio','recovery','cooldown'] as const;
export type StageKind=typeof stageKinds[number];
export const stagePurposes=['base','endurance','threshold','power','custom'] as const;
export type StagePurpose=typeof stagePurposes[number];
export type ProgramStage={kind:StageKind;purpose:StagePurpose;label:string;seconds:string;cue:string};
export const stageKindLabels:Record<StageKind,string>={warmup:'Warm-up',strength:'Resistance',cardio:'Cardio',recovery:'Recovery',cooldown:'Cooldown'};
export const maxProgramStages=8;
const text=(x:unknown,max:number,required:boolean)=>typeof x==='string'&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x)&&(!required||!!x.trim())?x.trim():null;
export function validateProgram(raw:unknown):ProgramStage[]|null {
 if(!Array.isArray(raw)||raw.length<1||raw.length>maxProgramStages)return null;
 const rows:ProgramStage[]=[];
 for(const item of raw){if(!item||typeof item!=='object')return null;const v=item as Record<string,unknown>;
 if(!stageKinds.includes(v.kind as StageKind)||!stagePurposes.includes(v.purpose as StagePurpose))return null;
 const label=text(v.label,28,true),cue=text(v.cue,40,false);
 if(label===null||cue===null||typeof v.seconds!=='string'||!/^\d{1,4}$/.test(v.seconds)||Number(v.seconds)<5||Number(v.seconds)>3600)return null;
 rows.push({kind:v.kind as StageKind,purpose:v.purpose as StagePurpose,label,seconds:String(Number(v.seconds)),cue});}
 return rows;
}
export function programPlan(raw:unknown):Plan|null {const stages=validateProgram(raw);return stages?{mode:'intervals',stages:stages.map(s=>({label:s.label,seconds:Number(s.seconds),kind:s.kind,purpose:s.purpose,cue:s.cue})),program:true}:null;}
export const exampleProgram:ProgramStage[]=[
 {kind:'warmup',purpose:'base',label:'Warm up',seconds:'180',cue:'Move gently and prepare.'},
 {kind:'strength',purpose:'base',label:'Goblet squat',seconds:'45',cue:'Controlled reps. Choose suitable load.'},
 {kind:'recovery',purpose:'base',label:'Recover',seconds:'75',cue:'Rest and prepare for the next set.'},
 {kind:'strength',purpose:'base',label:'Supported row',seconds:'45',cue:'Controlled reps with good form.'},
 {kind:'cooldown',purpose:'base',label:'Cool down',seconds:'120',cue:'Ease effort and breathe.'}
];
export type TrainerAction='skip'|'extend'|'repeat';
// A program clock measures position in the program, not actual work performed.
// Repeat inserts another stage after the current one; skip advances position.
export function adjustProgram(clock:Clock,plan:Plan,now:number,action:TrainerAction):{clock:Clock;plan:Plan}|null {
 if(!plan.program||(clock.status!=='running'&&clock.status!=='paused'))return null;
 const current=tick(clock,now,plan);if(current.status==='finished')return null;
 const used=elapsed(current,now,plan),stage=stageAt(plan,used);if(!stage)return null;
 const stages=plan.stages.map(s=>({...s}));const item=stages[stage.index];
 if(action==='extend'){if(item.seconds+30>3600)return null;item.seconds+=30;}
 else if(action==='repeat'){if(stages.length>=48)return null;stages.splice(stage.index+1,0,{...item});}
 else if(action==='skip'){const boundary=stages.slice(0,stage.index+1).reduce((sum,s)=>sum+s.seconds*1000,0);const next={...current,since:now,elapsed:boundary};return {plan,clock:boundary>=totalMs(plan)?{...next,status:'finished'}:next};}
 else return null;
 const next={...plan,stages};if(totalMs(next)>86400000)return null;return {clock:current,plan:next};
}
