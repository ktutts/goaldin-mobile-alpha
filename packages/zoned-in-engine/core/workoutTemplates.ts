import {makePlan} from './standaloneClock';
import type {Plan} from './standaloneClock';
import {validateProgram,programPlan} from './program';
import type {ProgramStage} from './program';
export type Purpose = 'base'|'endurance'|'threshold'|'power'|'custom';
export type WorkoutTemplate = {name:string;purpose:Purpose;mode:Plan['mode'];duration:string;work:string;rest:string;rounds:string;program?:ProgramStage[]};
export const purposeInfo:Record<Purpose,{label:string;color:string;cue:string}> = {
 base:{label:'BLUE · BASE',color:'#59ACF3',cue:'Build aerobic capacity, strength and consistency. Controlled resistance work can support muscle and body composition; lower-intensity cardio can use fat as fuel. Fat loss depends on overall energy balance.'},
 endurance:{label:'GREEN · ENDURANCE',color:'#51CE9C',cue:'Steady, sustainable effort. Keep a pace you can maintain throughout.'},
 threshold:{label:'ORANGE · PERFORMANCE',color:'#F2A14B',cue:'Controlled challenging effort for trained users. Adjust the effort and recovery to your ability.'},
 power:{label:'RED · POWER',color:'#E8616A',cue:'Short quality efforts with recovery for prepared users. Do not chase a high heart rate during short bursts.'},
 custom:{label:'CUSTOM',color:'#E5BD65',cue:'Choose the timer and purpose that fit your session.'}
};
export const starterTemplates:WorkoutTemplate[] = [
 {name:'Foundation walk',purpose:'base',mode:'countdown',duration:'1200',work:'60',rest:'30',rounds:'6'},
 {name:'Steady endurance row',purpose:'endurance',mode:'countdown',duration:'900',work:'60',rest:'30',rounds:'6'},
 {name:'Controlled intervals',purpose:'threshold',mode:'intervals',duration:'600',work:'120',rest:'120',rounds:'4'},
 {name:'Short power efforts',purpose:'power',mode:'intervals',duration:'600',work:'15',rest:'90',rounds:'4'},
 {name:'Controlled resistance circuit',purpose:'base',mode:'intervals',duration:'600',work:'40',rest:'60',rounds:'6'},
 {name:'Foundation strength session',purpose:'base',mode:'stopwatch',duration:'1200',work:'40',rest:'60',rounds:'6'},
];
export function validateTemplate(v:unknown):WorkoutTemplate|null {
 if(!v||typeof v!=='object')return null;const t=v as Record<string,unknown>;
 if(typeof t.name!=='string'||!t.name.trim()||t.name.length>48||/[\r\n\x00-\x1f]/.test(t.name))return null;
 if(typeof t.purpose!=='string'||!Object.prototype.hasOwnProperty.call(purposeInfo,t.purpose))return null;
 if(t.mode!=='stopwatch'&&t.mode!=='countdown'&&t.mode!=='intervals')return null;
 if(t.program!==undefined){const program=validateProgram(t.program);if(!program||t.mode!=='intervals')return null;const result:WorkoutTemplate={name:t.name.trim(),purpose:t.purpose as Purpose,mode:'intervals',duration:'600',work:'60',rest:'30',rounds:'6',program};if(encodeProgram(result).length>850)return null;return result;}
 const number=(x:unknown)=>typeof x==='string'&&/^\d{1,5}$/.test(x)?x:null;
 const duration=number(t.duration),work=number(t.work),rest=number(t.rest),rounds=number(t.rounds);
 if(!duration||!work||!rest||!rounds||!makePlan(t.mode,duration,work,rest,rounds))return null;
 const base:WorkoutTemplate={name:t.name.trim(),purpose:t.purpose as Purpose,mode:t.mode,duration,work,rest,rounds};
 return base;
}
export function templatePlan(t:WorkoutTemplate):Plan|null {return t.program!==undefined?programPlan(t.program):makePlan(t.mode,t.duration,t.work,t.rest,t.rounds);}
function encodeProgram(t:WorkoutTemplate){return 'GD49:'+JSON.stringify([t.name,t.purpose,t.program?.map(s=>[s.kind,s.purpose,s.label,s.seconds,s.cue])]);}
// Only timing and an explicitly chosen template name/purpose. No target BPM, identity, history or goal metadata.
export function encodeWorkout(t:WorkoutTemplate):string {
 const v=validateTemplate(t);if(!v)throw Error('Invalid workout');
 if(v.program)return encodeProgram(v);
 return 'GD48:'+JSON.stringify([v.name,v.purpose,v.mode,v.duration,v.work,v.rest,v.rounds]);
}
export function decodeWorkout(text:unknown):WorkoutTemplate|null {
 if(typeof text!=='string'||text.length>2000)return null;
 const line=text.split(/\r?\n/).find(x=>x.startsWith('GD49:')||x.startsWith('GD48:'));if(!line)return null;
 if(line.startsWith('GD49:')){if(line.length>850)return null;try{const a=JSON.parse(line.slice(5));if(!Array.isArray(a)||a.length!==3||!Array.isArray(a[2])||a[2].some((r:unknown)=>!Array.isArray(r)||r.length!==5))return null;return validateTemplate({name:a[0],purpose:a[1],mode:'intervals',duration:'600',work:'60',rest:'30',rounds:'6',program:a[2].map((r:unknown[])=>({kind:r[0],purpose:r[1],label:r[2],seconds:r[3],cue:r[4]}))});}catch{return null;}}
 if(line.length>300)return null;
 try{const a=JSON.parse(line.slice(5));if(!Array.isArray(a)||a.length!==7)return null;
 return validateTemplate({name:a[0],purpose:a[1],mode:a[2],duration:a[3],work:a[4],rest:a[5],rounds:a[6]});}catch{return null;}
}
function readableSeconds(raw:string){const n=Number(raw),m=Math.floor(n/60),s=n%60;return m?`${m} min${s?` ${s} sec`:''}`:`${s} sec`;}
export function describeWorkout(t:WorkoutTemplate){return t.program?`${t.program.length} stages · ${readableSeconds(String(t.program.reduce((sum,s)=>sum+Number(s.seconds),0)))}`:t.mode==='stopwatch'?'Elapsed stopwatch':t.mode==='countdown'?readableSeconds(t.duration):`${t.rounds} rounds · ${readableSeconds(t.work)} work / ${readableSeconds(t.rest)} rest`;}
