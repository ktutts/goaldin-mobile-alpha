import type {QuickRecord} from '../quickActivityHistory';
export type TrainingSummary = {workouts:number;trainingDays:number;timedWorkouts:number;timerSeconds:number;completed:number;modified:number;stopped:number;effortReported:number;challenging:number;tooMuch:number;recoveryReported:number;recovered:number;someSoreness:number;needRecovery:number};
/** Local, descriptive statistics on actual saved workouts only; no readiness score or medical inference. */
export function summarizeTraining(rows:readonly QuickRecord[], days:7|30, now=Date.now()): TrainingSummary {
 const summary:TrainingSummary={workouts:0,trainingDays:0,timedWorkouts:0,timerSeconds:0,completed:0,modified:0,stopped:0,effortReported:0,challenging:0,tooMuch:0,recoveryReported:0,recovered:0,someSoreness:0,needRecovery:0};
 const cutoff=now-days*86_400_000;const dates=new Set<string>(),ids=new Set<string>();
 for(const r of rows){const at=Date.parse(r.savedAt);if(r.kind!=='workout'||!Number.isFinite(at)||at<=cutoff||at>now||ids.has(r.id))continue;ids.add(r.id);summary.workouts++;dates.add(new Date(at).toDateString());
  if(typeof r.timerSeconds==='number'&&Number.isInteger(r.timerSeconds)&&r.timerSeconds>=0&&r.timerSeconds<=86400){summary.timedWorkouts++;summary.timerSeconds+=r.timerSeconds;}
  if(r.outcome==='Completed')summary.completed++;else if(r.outcome==='Modified')summary.modified++;else if(r.outcome==='Stopped early')summary.stopped++;
  if(['Too easy','Just right','Challenging','Too much'].includes(r.effort)){summary.effortReported++;if(r.effort==='Challenging')summary.challenging++;if(r.effort==='Too much')summary.tooMuch++;}
  if(r.recovery){const reported=Date.parse(r.recovery.at);if(!Number.isFinite(reported)||reported<at||reported>now)continue;
   if(r.recovery.choice==='Recovered')summary.recovered++;else if(r.recovery.choice==='Some soreness')summary.someSoreness++;else if(r.recovery.choice==='Need more recovery')summary.needRecovery++;else continue;summary.recoveryReported++;
  }
 }
 summary.trainingDays=dates.size;return summary;
}
