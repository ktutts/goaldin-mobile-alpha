// V55: small, explicit two-person coordination state machine. Server is authoritative.
export type PlanStatus = 'proposed'|'agreed'|'reported'|'completed'|'cancelled';
export type CirclePlan = { status:PlanStatus; plan:string; actor_id:string; version:number; outcome:string|null };
export type PlanAction = 'propose'|'agree'|'report'|'confirm'|'cancel';
export function isCoordinationThread(r:{kind:string;body:string}):boolean {
  return (r.kind==='help'||r.kind==='advice')&&!r.body.startsWith('Shared experience: ');
}
export function decodeCirclePlan(raw:unknown):CirclePlan|null {
  if(raw===null)return null;
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid plan response.');
  const p=raw as CirclePlan;
  if(!['proposed','agreed','reported','completed','cancelled'].includes(p.status)||typeof p.plan!=='string'||!p.plan.trim()||typeof p.actor_id!=='string'||!p.actor_id||!Number.isSafeInteger(p.version)||p.version<1||!(p.outcome===null||typeof p.outcome==='string'))throw Error('Invalid plan response.');
  return p;
}
export function availablePlanActions(p:CirclePlan|null,selfId:string):PlanAction[] {
  if(!selfId)return [];
  if(!p)return ['propose'];
  if(p.status==='proposed')return [...(p.actor_id===selfId?[]:['agree' as const]),'propose','cancel'];
  if(p.status==='agreed')return ['report','propose','cancel'];
  if(p.status==='reported')return [...(p.actor_id===selfId?[]:['confirm' as const]),'cancel'];
  return [];
}
export function planStatusText(p:CirclePlan,selfId:string):string {
  if(p.status==='proposed')return p.actor_id===selfId?'Waiting for their agreement':'A plan for you to review';
  if(p.status==='agreed')return 'You both agreed · ready when you are';
  if(p.status==='reported')return p.actor_id===selfId?'Outcome reported · waiting for confirmation':'They reported an outcome · review it';
  if(p.status==='completed')return 'Outcome confirmed by both of you';
  return 'Closed · no completion recorded';
}
export function prioritizeCirclePosts<T extends {mine:boolean;kind:string;created_at:string}>(rows:T[],now=Date.now()):T[] {
  const priority=(p:T)=>{const age=now-Date.parse(p.created_at);return !p.mine&&(p.kind==='help'||p.kind==='group')&&age>=0&&age<7*86400000?1:0;};
  return [...rows].sort((a,b)=>priority(b)-priority(a));
}
