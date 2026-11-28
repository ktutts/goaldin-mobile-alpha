// Private, device-local errand checklist. No location access, no AI, no server.
export type ErrandItem={id:string;label:string;done:boolean};
export type Errand={store:string;items:ErrandItem[];reminderId?:string;reminderAt?:number};
export const errandKey=(owner:string)=>`goaldin-quick-errand-v1:${owner}`;
export const emptyErrand=():Errand=>({store:'',items:[]});
export function parseErrand(raw:string|null):Errand {
 try {const x=JSON.parse(raw||'null');if(!x||!Array.isArray(x.items))return emptyErrand();return {store:typeof x.store==='string'?x.store.slice(0,80):'',items:x.items.filter((i:any)=>i&&typeof i.id==='string'&&typeof i.label==='string'&&typeof i.done==='boolean').slice(0,60).map((i:any)=>({id:i.id,label:i.label.slice(0,100),done:i.done})),...(typeof x.reminderId==='string'&&Number.isFinite(x.reminderAt)?{reminderId:x.reminderId,reminderAt:x.reminderAt}:{})};}catch{return emptyErrand();}
}
export function addErrandItems(list:ErrandItem[],text:string,id:()=>string):ErrandItem[]{
 const next=[...list];for(const line of text.split(/[,\n;]+/)){const label=line.trim().slice(0,100);if(!label||next.length>=60)continue;const found=next.find(i=>i.label.toLowerCase()===label.toLowerCase());if(found){if(found.done)next[next.indexOf(found)]={...found,done:false};continue;}next.push({id:id(),label,done:false});}return next;
}
export function errandSummary(errand:Errand):string {const remaining=errand.items.filter(x=>!x.done).map(x=>`• ${x.label}`);return remaining.length?[errand.store?`Shopping · ${errand.store}`:'Shopping list',...remaining].join('\n'):'';}
