import * as Notifications from 'expo-notifications';
import {Platform} from 'react-native';
import {cueQueue,cueTag} from '../core/lockedCues';
import type {Cue} from '../core/lockedCues';
const channel='goaldin-live-workout-alerts-v1';
export async function authorizeLockedCues(){
 if(Platform.OS==='web')return false;
 if(Platform.OS==='android')await Notifications.setNotificationChannelAsync(channel,{name:'LIVE workout alerts',importance:Notifications.AndroidImportance.HIGH,sound:'default'});
 let p=await Notifications.getPermissionsAsync();if(!p.granted)p=await Notifications.requestPermissionsAsync();return p.granted;
}
async function schedule(cue:Cue){return Notifications.scheduleNotificationAsync({content:{title:cue.title,body:cue.body,sound:'default',data:{kind:cueTag}},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:new Date(cue.at),...(Platform.OS==='android'?{channelId:channel}:{})}});}
export const lockedQueue=cueQueue({list:async()=>(await Notifications.getAllScheduledNotificationsAsync()).map(n=>({id:n.identifier,owned:n.content.data?.kind===cueTag})),cancel:id=>Notifications.cancelScheduledNotificationAsync(id),schedule});
