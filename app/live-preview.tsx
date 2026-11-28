import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import BrandCrown from '@/components/BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND

// PRIVATE LOCAL VISUAL PREVIEW ONLY. No BLE reader, personal health record,
// session sync, Bluetooth sharing, or casting is enabled on this screen.
// Future LIVE sessions require explicit invitations, authenticated participants,
// opt-in metric sharing, authorized receivers, revocation and expiration.
const GOLD = '#F4CD70';
const TARGETS = [
  { low: 110, high: 145 },
  { low: 120, high: 150 },
  { low: 104, high: 135 },
  { low: 125, high: 155 },
  { low: 112, high: 148 },
  { low: 108, high: 140 },
];
const SPOTS = ['YOU · DEMO', 'SPOT 2', 'SPOT 3', 'SPOT 4', 'SPOT 5', 'SPOT 6'];
const colors = { low: '#65A5F2', in: '#53C69B', high: '#EE9A4C', veryHigh: '#EB5D65' };
type Zone = 'low' | 'in' | 'high' | 'veryHigh';
function zoneFor(bpm: number, low: number, high: number): Zone {
  return bpm < low ? 'low' : bpm > high + 15 ? 'veryHigh' : bpm > high ? 'high' : 'in';
}
export default function LivePreview() {
  const [running, setRunning] = useState(false);
  const [participants, setParticipants] = useState(4);
  const [seconds, setSeconds] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => { setTick(n => n + 1); setSeconds(n => n + 1); }, 1000);
    return () => clearInterval(interval);
  }, [running]);
  const cards = useMemo(() => SPOTS.slice(0, participants).map((name, index) => {
    const { low, high } = TARGETS[index];
    const bpm = Math.round(112 + index * 6 + 21 * Math.sin(tick / 5.3 + index * 1.8));
    const zone = zoneFor(bpm,low,high);
    return { name,low,high,bpm,zone };
  }),[participants,tick]);
  const time = `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
  return <SafeAreaView style={s.page}>
    <StatusBar barStyle="light-content"/>
    <ScrollView contentContainerStyle={s.content}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={s.back}><Text style={s.backText}>‹ BACK TO MILESTONE</Text></Pressable>
      <View style={s.header}>
        <View style={{flex:1}}><View style={{flexDirection:'row',alignItems:'center',gap:7}}><BrandCrown size={29}/><Text style={s.brand}>GOAL’D IN <Text style={{color:'#FDF5D9'}}>LIVE</Text></Text></View><Text style={s.sub}>GROUP WORKOUT · TV LAYOUT PREVIEW</Text></View>
        <View style={s.pill}><Text style={s.pillText}>SIMULATED</Text></View>
      </View>
      <View style={s.hero}>
        <Text style={s.heroLabel}>SHARED SESSION TIMER</Text>
        <Text style={s.clock}>{time}</Text>
        <Text style={s.heroNote}>Everyone has an individual *example* heart-rate target. Colors and targets are only sample visuals, not training prescriptions.</Text>
      </View>
      <View style={s.grid}>
        {cards.map(item => <View key={item.name} style={[s.card,{borderColor: colors[item.zone]}]}>
          <View style={s.cardHead}><Text style={s.name} numberOfLines={1}>{item.name}</Text><View style={[s.dot,{backgroundColor:colors[item.zone]}]}/></View>
          <Text style={s.bpm}>{item.bpm}<Text style={s.unit}> BPM</Text></Text>
          <Text style={[s.zone,{color:colors[item.zone]}]}>{item.zone === 'in' ? 'IN EXAMPLE ZONE' : item.zone === 'low' ? 'BELOW EXAMPLE ZONE' : item.zone === 'high' ? 'ABOVE EXAMPLE ZONE' : 'FAR ABOVE EXAMPLE RANGE'}</Text>
          <Text style={s.range}>Example target {item.low}–{item.high}</Text>
          <View style={s.meter}><View style={[s.meterFill,{backgroundColor:colors[item.zone],width:`${Math.max(12,Math.min(100,item.bpm/190*100))}%`}]}/></View>
        </View>)}
      </View>
      <View style={s.controls}>
        <Pressable accessibilityRole="button" onPress={()=>setRunning(r=>!r)} style={s.actionPrimary}><Text style={s.actionPrimaryText}>{running?'PAUSE DEMO':'START DEMO'}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>{setRunning(false);setSeconds(0);setTick(0);}} style={s.actionSecondary}><Text style={s.actionSecondaryText}>RESET</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>setParticipants(n=>Math.max(1,n-1))} style={s.smallAction}><Text style={s.actionSecondaryText}>−</Text></Pressable>
        <Text style={s.count}>{participants} SPOTS</Text>
        <Pressable accessibilityRole="button" onPress={()=>setParticipants(n=>Math.min(6,n+1))} style={s.smallAction}><Text style={s.actionSecondaryText}>+</Text></Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={()=>Alert.alert('TV and other screens',
        'THIS IS A DISPLAY PREVIEW ONLY. To view the matching TV layout today, open the included tv-preview/index.html in a desktop or TV browser. On a computer you can use HDMI or Chrome Cast tab/screen mirroring where supported. A real GOAL’D IN Cast receiver and multi-person session synchronization require a separate native build and secure backend. No participant information is being broadcast.',[{text:'OK'}])} style={s.displayAction}>
        <Text style={s.displayActionText}>▣  TV / CAST / OTHER SCREEN OPTIONS  ›</Text>
      </Pressable>
      <Text style={s.foot}>PREVIEW ONLY · All participants, BPM values, and target ranges on this screen are simulated. No BLE readings, health data, invitations or sessions are transmitted or saved.</Text>
    </ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({
  page:{flex:1,backgroundColor:'#080808'},content:{padding:16,paddingBottom:50},
  back:{paddingVertical:12},backText:{color:GOLD,fontSize:12,fontWeight:'800'},
  header:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:15,marginTop:10},
  brand:{color:GOLD,fontSize:24,fontWeight:'900',letterSpacing:1},
  sub:{color:'#B5AC9D',fontSize:10,fontWeight:'800',marginTop:4,letterSpacing:.7},
  pill:{borderColor:'#906F33',borderWidth:1,borderRadius:25,paddingHorizontal:10,paddingVertical:7},
  pillText:{color:'#F4CE74',fontSize:9,fontWeight:'900'},
  hero:{backgroundColor:'#17140D',padding:19,borderWidth:1,borderColor:'#785B2A',borderRadius:18,alignItems:'center',marginBottom:16},
  heroLabel:{color:'#E5C77B',fontWeight:'900',fontSize:10,letterSpacing:1.2},
  clock:{fontSize:52,fontWeight:'900',color:'#FFFFFF',marginVertical:4,fontVariant:['tabular-nums']},
  heroNote:{color:'#BFB5A3',fontSize:11,lineHeight:17,textAlign:'center'},
  grid:{flexDirection:'row',flexWrap:'wrap',gap:10},
  card:{width:'48%',flexGrow:1,backgroundColor:'#14171A',borderWidth:1.4,borderRadius:16,padding:12,minWidth:142},
  cardHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:5},
  name:{fontWeight:'900',color:'#EBE5D5',fontSize:11,flex:1},dot:{width:8,height:8,borderRadius:10},
  bpm:{color:'#FFFFFF',fontSize:38,fontWeight:'900',marginTop:7,fontVariant:['tabular-nums']},
  unit:{color:'#E7E1D4',fontSize:11},zone:{fontSize:9,fontWeight:'900',marginTop:3,letterSpacing:.2},
  range:{color:'#ACAEB3',fontSize:10,marginTop:4},meter:{height:5,borderRadius:8,overflow:'hidden',backgroundColor:'#30353A',marginTop:11},meterFill:{height:5,borderRadius:8},
  controls:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center',justifyContent:'center',marginTop:19},
  actionPrimary:{backgroundColor:GOLD,paddingVertical:13,paddingHorizontal:17,borderRadius:10},
  actionPrimaryText:{color:'#12100A',fontWeight:'900',fontSize:12},
  actionSecondary:{borderColor:'#9D814B',borderWidth:1,padding:13,borderRadius:10},
  actionSecondaryText:{color:GOLD,fontWeight:'900',fontSize:15},
  smallAction:{borderColor:'#5A4A2C',borderWidth:1,paddingVertical:10,paddingHorizontal:14,borderRadius:9},
  count:{color:'#C4BCA8',fontSize:11,fontWeight:'800'},
  displayAction:{borderWidth:1,borderColor:'#8C6935',backgroundColor:'#17150F',padding:15,borderRadius:12,marginTop:16},
  displayActionText:{color:GOLD,fontWeight:'900',fontSize:12,textAlign:'center'},
  foot:{color:'#98928A',fontSize:11,lineHeight:18,marginTop:17,textAlign:'center'},
});
