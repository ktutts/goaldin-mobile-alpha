// Shared GOAL'D IN earned progress. Keep the existing Circle/server formula.
export type Momentum = { days_showed_up:number; completed_moves:number; completed_milestones:number; achieved_goals:number };
export type EarnedBaseline = {score:number;wins:number;level:number};
export const earnedScore=(m:Momentum)=>m.completed_moves+m.completed_milestones*4+m.achieved_goals*8;
export const earnedWins=(m:Momentum)=>m.completed_moves+m.completed_milestones+m.achieved_goals;
export const earnedLevel=(m:Momentum)=>Math.floor(earnedScore(m)/8)+1;
const whole=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=1000000000000;
export function parseMomentum(raw:unknown):Momentum|null {
 const r=Array.isArray(raw)?raw[0]:raw;
 if(!r||typeof r!=='object')return null;
 const v=r as Record<string,unknown>;
 const keys=['days_showed_up','completed_moves','completed_milestones','achieved_goals'] as const;
 const values=keys.map(k=>typeof v[k]==='string'&&/^\d+$/.test(v[k] as string)?Number(v[k]):v[k]);
 if(!values.every(whole))return null;
 const [days_showed_up,completed_moves,completed_milestones,achieved_goals]=values as number[];
 return {days_showed_up,completed_moves,completed_milestones,achieved_goals};
}
export function parseBaseline(raw:string|null):EarnedBaseline|null {
 try{const v=JSON.parse(raw||'null');if(!v||!whole(v.score)||!whole(v.wins)||!whole(v.level)||v.level!==Math.floor(v.score/8)+1)return null;return {score:v.score,wins:v.wins,level:v.level};}catch{return null;}
}
export function advanceEarnedBaseline(prior:EarnedBaseline|null,m:Momentum):{next:EarnedBaseline;celebration:'level'|'progress'|null} {
 const current={score:earnedScore(m),wins:earnedWins(m),level:earnedLevel(m)};
 if(!prior)return {next:current,celebration:null}; // First visit never replays historical wins.
 // Never lower the celebration watermark after deletions or reopened records.
 if(current.score<=prior.score)return {next:prior,celebration:null};
 return {next:current,celebration:current.level>prior.level?'level':'progress'};
}
