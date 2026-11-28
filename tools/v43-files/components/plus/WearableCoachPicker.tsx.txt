// GOALDIN_V43_PLUS_WEARABLE: explicit per-metric approval, verified PLUS check.
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { getVerifiedPlusStatus } from '@/lib/plus/access';
import { stageWearableCoach, type WearableReading } from '@/lib/plus/wearableCoachBridge';
const GOLD='#E8C36A';
export default function WearableCoachPicker({ readings }: {readings: WearableReading[]}) {
  const [chosen,setChosen]=useState<Array<WearableReading['id']>>([]);
  const [busy,setBusy]=useState(false);
  const available=readings.filter(r=>!!r.value);
  const toggle=(id:WearableReading['id'])=>setChosen(items=>items.includes(id)?items.filter(x=>x!==id):[...items,id]);
  const next=async()=>{
    if(busy||!chosen.length)return;
    setBusy(true);
    try {
      const status=await getVerifiedPlusStatus();
      if(!status.active){
        Alert.alert('PLUS connection', 'Automatic, permissioned wearable context is a PLUS feature. FREE reporting and Coach are still available to everyone.',[
          {text:'Not now',style:'cancel'},
          {text:'See plans',onPress:()=>router.push('/plus-preview' as any)},
        ]);
        return;
      }
      stageWearableCoach(available.filter(r=>chosen.includes(r.id)));
      const hour=new Date().getHours();
      const checkin=hour<11?'morning':hour<17?'midday':'evening';
      router.push({pathname:'/today',params:{checkin}});
    }catch(e){Alert.alert('Could not prepare Coach context',e instanceof Error?e.message:'Please retry.');}
    finally{setBusy(false);}
  };
  if(!available.length)return null;
  return <View style={s.panel}>
    <Text style={s.header}>♛ PLUS · CONNECTED HEALTH + COACH</Text>
    <Text style={s.detail}>Choose available readings from Apple Health or Health Connect. Compatible devices and apps may supply these records. Nothing is shared by selecting a reading.</Text>
    {available.map(r=><Pressable key={r.id} accessibilityRole="checkbox"
      accessibilityState={{checked:chosen.includes(r.id),disabled:busy}}
      disabled={busy} onPress={()=>toggle(r.id)} style={s.option}>
      <Text style={s.check}>{chosen.includes(r.id)?'☑':'☐'}</Text>
      <View style={{flex:1}}><Text style={s.value}>{r.label}: {r.value}</Text>
        <Text style={s.detail}>Source: {r.source || 'not provided'} · {r.recordedAt || 'Recording time unknown'}</Text>
      </View>
    </Pressable>)}
    <Pressable accessibilityRole="button" disabled={busy||!chosen.length} onPress={()=>void next()}
      style={[s.button,(busy||!chosen.length)&&{opacity:0.45}]}>
      {busy?<ActivityIndicator color="#0B0B0D"/>:<Text style={s.buttonText}>REVIEW WITH COACH →</Text>}
    </Pressable>
    <Text style={s.detail}>Next: TODAY shows the selected information. Only tapping ASK COACH sends it to the coaching service. No background sharing, Circle sharing, automatic readiness score or automatic goal change. WHOOP Recovery scores require a separate direct WHOOP connection.</Text>
  </View>;
}
const s=StyleSheet.create({
 panel:{backgroundColor:'#1D1A13',borderColor:'#79602D',borderWidth:1,borderRadius:17,padding:15,gap:12},
 header:{fontSize:12,fontWeight:'900',color:GOLD,letterSpacing:0.8},
 detail:{fontSize:11,color:'#C1B7A2',lineHeight:17},
 option:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:7,borderTopWidth:1,borderTopColor:'#403722'},
 check:{fontSize:19,color:GOLD},value:{fontSize:13,fontWeight:'800',color:'#FFF0D8'},
 button:{backgroundColor:GOLD,borderRadius:10,padding:14,alignItems:'center',minHeight:49,justifyContent:'center'},
 buttonText:{fontWeight:'900',color:'#141006',fontSize:12,letterSpacing:0.3},
});
