/** Wire format for the opt-in native watch pilot. No account, goal or health history in this packet. */
export type WatchHeartRatePacket={v:1;kind:'heart_rate';bpm:number;at:number};
export function parseWatchHeartRate(raw:unknown,now:number,maxAgeMs=10000):WatchHeartRatePacket|null {
  if(typeof raw!=='string'||raw.length>512||!Number.isFinite(now)||!Number.isFinite(maxAgeMs)||maxAgeMs<0)return null;
  try {const p=JSON.parse(raw);if(!p||typeof p!=='object'||Array.isArray(p)||p.v!==1||p.kind!=='heart_rate'||typeof p.bpm!=='number'||!Number.isFinite(p.bpm)||p.bpm<=0||p.bpm>300||typeof p.at!=='number'||!Number.isFinite(p.at)||p.at<=0||p.at>now+2000||now-p.at>maxAgeMs)return null;
    return {v:1,kind:'heart_rate',bpm:p.bpm,at:p.at};
  } catch{return null;}
}
