import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from './supabase';
import {advanceEarnedBaseline,parseBaseline,parseMomentum,type Momentum} from './earnedMomentum';
const pending=new Map<string,Promise<unknown>>();
export const earnedSoundKey=(owner:string)=>`goaldin-earned-sound-v49k:${owner}`;
// Same key as the old Circle receipt, serialized across TODAY and Circle.
export function claimEarnedMoment(owner:string,m:Momentum,isActive:()=>boolean=()=>true):Promise<'level'|'progress'|null>{
 const previous=pending.get(owner)||Promise.resolve();
 const task=previous.catch(()=>{}).then(async()=>{
  if(!owner||!parseMomentum(m)||!isActive())return null;
  const {data,error}=await supabase.auth.getUser();
  if(error||data.user?.id!==owner||!isActive())return null;
  const key=`goaldin-circle-earned-baseline-${owner}`;
  const prior=parseBaseline(await AsyncStorage.getItem(key));
  const {next,celebration}=advanceEarnedBaseline(prior,m);
  if(!isActive())return null;
  const auth=await supabase.auth.getUser();
  if(auth.error||auth.data.user?.id!==owner||!isActive())return null;
  await AsyncStorage.setItem(key,JSON.stringify(next));
  return isActive()?celebration:null;
 });
 pending.set(owner,task);
 void task.finally(()=>{if(pending.get(owner)===task)pending.delete(owner);}).catch(()=>{});
 return task;
}
