import {purposeInfo,starterTemplates,describeWorkout} from './workoutTemplates';
import type {Purpose,WorkoutTemplate} from './workoutTemplates';
export type TrainingZone=Exclude<Purpose,'custom'>;
export const trainingZones:readonly TrainingZone[]=['base','endurance','threshold','power'];
export type WorkoutModality='walk'|'resistance'|'mobility'|'row'|'cycle'|'run'|'mixed';
export type CatalogEntry={id:string;modality:WorkoutModality;outcomes:readonly string[];equipment:readonly string[];guidance:string;template:WorkoutTemplate};
const existing=(name:string):WorkoutTemplate=>{const item=starterTemplates.find(t=>t.name===name);if(!item)throw new Error('Missing starter: '+name);return item;};
const timed=(name:string,purpose:TrainingZone,duration:string):WorkoutTemplate=>({name,purpose,mode:'countdown',duration,work:'60',rest:'30',rounds:'6'});
export const workoutCatalog:readonly CatalogEntry[]=[
 {id:'base.walk.v1',modality:'walk',outcomes:['aerobic base','consistency'],equipment:['none'],guidance:'Adjust pace and terrain to your ability.',template:existing('Foundation walk')},
 {id:'base.circuit.v1',modality:'resistance',outcomes:['strength endurance','body composition'],equipment:['bodyweight or suitable resistance'],guidance:'Choose manageable resistance, controlled reps and enough recovery. Heart rate is optional.',template:existing('Controlled resistance circuit')},
 {id:'base.strength.v1',modality:'resistance',outcomes:['strength','muscle development','body composition'],equipment:['suitable resistance'],guidance:'Use suitable sets, reps, load and rest. Progress gradually; do not chase a BPM target.',template:existing('Foundation strength session')},
 {id:'base.mobility.v1',modality:'mobility',outcomes:['mobility','movement quality'],equipment:['none'],guidance:'Use comfortable ranges of movement, not forced stretches.',template:timed('Foundation mobility', 'base','600')},
 {id:'endurance.row.v1',modality:'row',outcomes:['aerobic endurance'],equipment:['rower'],guidance:'Use controlled technique and a sustainable pace.',template:existing('Steady endurance row')},
 {id:'endurance.cycle.v1',modality:'cycle',outcomes:['aerobic endurance'],equipment:['bike or stationary bike'],guidance:'Adjust resistance and pace to a sustainable effort.',template:timed('Steady cycling','endurance','1200')},
 {id:'endurance.run.v1',modality:'run',outcomes:['running endurance'],equipment:['suitable running route'],guidance:'For people already comfortable running; adapt duration or use walking breaks.',template:timed('Steady run','endurance','1200')},
 {id:'threshold.intervals.v1',modality:'mixed',outcomes:['threshold','performance'],equipment:['appropriate cardio modality'],guidance:'For prepared users; adapt effort and recovery to ability.',template:existing('Controlled intervals')},
 {id:'power.bursts.v1',modality:'mixed',outcomes:['power','short high-quality efforts'],equipment:['appropriate activity or equipment'],guidance:'For prepared users; recover between bursts. Heart rate lags short efforts.',template:existing('Short power efforts')},
];
export const catalogForZone=(zone:TrainingZone)=>workoutCatalog.filter(x=>x.template.purpose===zone);
export const catalogById=(id:string)=>workoutCatalog.find(x=>x.id===id);
/** Static public capabilities only; no user readings, target HR, activity history or account data. */
export function workoutCoachCatalog(){return {version:1,zones:trainingZones.map(id=>({id,label:purposeInfo[id].label,description:purposeInfo[id].cue})),workouts:workoutCatalog.map(x=>({id:x.id,name:x.template.name,purpose:x.template.purpose,modality:x.modality,outcomes:[...x.outcomes],equipment:[...x.equipment],timing:describeWorkout(x.template),guidance:x.guidance})),rules:['Use only for relevant fitness requests; four purposes are not difficulty ranks or measured heart-rate bands.','Match intent, experience, available equipment, time and constraints. Ask when necessary; offer editable examples, not automatic prescriptions.','Resistance progression, appropriate load and recovery support muscle development; fat loss depends on overall energy balance. Do not promise fat loss from a zone or prescribe BPM from a purpose.','Workout selection, health access and session start require user action. Never claim a connected device or completed workout without evidence.']};}
