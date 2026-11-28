import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from './supabase';
export const effortChoices=['Too easy','Just right','Challenging','Too much'] as const;
export const recoveryChoices=['Recovered','Some soreness','Need more recovery'] as const;
export type QuickRecord={id:string;title:string;kind:'workout'|'action';savedAt:string;timerSeconds:number|null;effort:string;note:string;workDone?:string;outcome?:'Completed'|'Modified'|'Stopped early';recovery?:{choice:string;note:string;at:string}};
const prefix=(owner:string)=>`goaldin-quick-history-v49e:${owner}:`;
export async function requireQuickOwner(owner:string){const {data,error}=await supabase.auth.getUser();if(error||!owner||data.user?.id!==owner)throw Error('Sign in to the original account to save or review your activity.');}
export function cleanQuickRecord(v:unknown):QuickRecord|null {
 if(!v||typeof v!=='object')return null;const r=v as QuickRecord;
 if(typeof r.id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(r.id)||typeof r.title!=='string'||!r.title.trim()||!['workout','action'].includes(r.kind)||!Number.isFinite(Date.parse(r.savedAt)))return null;
 if(r.timerSeconds!==null&&(!Number.isInteger(r.timerSeconds)||r.timerSeconds<0||r.timerSeconds>86400))return null;
 const recovery=r.recovery&&recoveryChoices.some(x=>x===r.recovery?.choice)&&Number.isFinite(Date.parse(r.recovery.at))?{choice:r.recovery.choice,note:typeof r.recovery.note==='string'?r.recovery.note.slice(0,500):'',at:r.recovery.at}:undefined;
 return {id:r.id,title:r.title.trim().slice(0,180),kind:r.kind,savedAt:r.savedAt,timerSeconds:r.timerSeconds,effort:effortChoices.some(x=>x===r.effort)?r.effort:'',note:typeof r.note==='string'?r.note.slice(0,500):'',...(typeof r.workDone==='string'&&r.workDone.trim()?{workDone:r.workDone.trim().slice(0,240)}:{}),...(r.outcome&&['Completed','Modified','Stopped early'].includes(r.outcome)?{outcome:r.outcome}:{}),...(recovery?{recovery}:{})};
}
export async function saveQuickRecord(owner:string,record:QuickRecord){await requireQuickOwner(owner);const row=cleanQuickRecord(record);if(!row)throw Error('Invalid activity record');await AsyncStorage.setItem(prefix(owner)+row.id,JSON.stringify(row));}
export async function readQuickRecords(owner:string){await requireQuickOwner(owner);const keys=(await AsyncStorage.getAllKeys()).filter(k=>k.startsWith(prefix(owner)));const rows=await AsyncStorage.multiGet(keys);await requireQuickOwner(owner);return rows.flatMap(([k,v])=>{try{const row=cleanQuickRecord(JSON.parse(v||'null'));return row&&k===prefix(owner)+row.id?[row]:[];}catch{return [];}}).sort((a,b)=>b.savedAt.localeCompare(a.savedAt));}
export async function removeQuickRecord(owner:string,id:string){await requireQuickOwner(owner);if(!/^[a-z0-9-]{1,80}$/i.test(id))throw Error('Invalid record');await AsyncStorage.removeItem(prefix(owner)+id);}
export const quickRecordId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
