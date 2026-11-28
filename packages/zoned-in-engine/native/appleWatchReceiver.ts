import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { parseWatchHeartRate, type WatchHeartRatePacket } from '../core/watchHeartRate';
export type WatchReceiverStatus='waiting'|'live'|'paused'|'ended'|'lost'|'off';
type Bridge={enableReceiving():Promise<boolean>;snapshot():Promise<string>;disconnect():Promise<void>};
export function appleWatchReceiver():Bridge|null {
  const major=Number.parseInt(String(Platform.Version),10);
  if(Platform.OS!=='ios'||!Number.isFinite(major)||major<17)return null;
  try{return requireOptionalNativeModule<Bridge>('ZonedInWatchReceiver');}catch{return null;}
}
export function readWatchSnapshot(raw:unknown,now:number):{status:WatchReceiverStatus;packet:WatchHeartRatePacket|null}|null {
  if(typeof raw!=='string'||raw.length>1024)return null;
  try{const x=JSON.parse(raw);if(!x||!['waiting','live','paused','ended','lost','off'].includes(x.status))return null;
    const status=x.status as WatchReceiverStatus;
    const packet=status==='live'?parseWatchHeartRate(JSON.stringify(x.packet),now):null;
    return {status:status==='live'&&!packet?'waiting':status,packet};
  }catch{return null;}
}
