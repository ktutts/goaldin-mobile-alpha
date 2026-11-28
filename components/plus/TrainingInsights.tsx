import React,{useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {QuickRecord} from '../../lib/quickActivityHistory';
import {summarizeTraining} from '../../lib/plus/trainingInsights';
import BrandCrown from '../BrandCrown';
const gold='#E5BD65',muted='#C0B9AB';
export default function TrainingInsights({rows}:{rows:readonly QuickRecord[]}){
 const [days,setDays]=useState<7|30>(7);const m=summarizeTraining(rows,days);
 return <View style={{padding:13,borderWidth:1,borderColor:'#806737',backgroundColor:'#181611',borderRadius:14,gap:10}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:7}}><BrandCrown size={22}/><Text style={{color:gold,fontWeight:'900',fontSize:14,flex:1}}>MY TRAINING INSIGHTS · PLUS</Text></View>
  <View style={{flexDirection:'row',gap:8}}>{([7,30] as const).map(n=><Pressable key={n} accessibilityRole="button" accessibilityState={{selected:days===n}} onPress={()=>setDays(n)} style={{flex:1,padding:10,borderRadius:20,borderWidth:1,borderColor:gold,backgroundColor:days===n?gold:'transparent',alignItems:'center'}}><Text style={{color:days===n?'#111':gold,fontWeight:'800',fontSize:12}}>{n} DAYS</Text></Pressable>)}</View>
  {!m.workouts?<Text style={{color:muted,fontSize:13}}>No saved workouts in this period. Finish a workout and save your actual results to build your history.</Text>:<>
    <View style={{flexDirection:'row',gap:8}}>{[{label:'Saved workouts',value:String(m.workouts)},{label:'Active days',value:String(m.trainingDays)},{label:'Timer minutes',value:m.timedWorkouts?String(Math.floor(m.timerSeconds/60)):'—'}].map(x=><View key={x.label} style={{flex:1,backgroundColor:'#282117',padding:9,borderRadius:9}}><Text style={{color:gold,fontSize:22,fontWeight:'900'}}>{x.value}</Text><Text style={{color:muted,fontSize:11}}>{x.label}</Text></View>)}</View>
    <Text style={{color:'#FFF',fontSize:13}}>Reported outcomes: {m.completed} completed · {m.modified} modified · {m.stopped} stopped early</Text>
    <Text style={{color:'#FFF',fontSize:13}}>Effort: {m.effortReported} reported · {m.challenging} challenging · {m.tooMuch} too much</Text>
    <Text style={{color:'#FFF',fontSize:13}}>Recovery: {m.recoveryReported} reported · {m.recovered} recovered · {m.someSoreness} some soreness · {m.needRecovery} need more recovery</Text>
    <Text style={{color:muted,fontSize:12,lineHeight:17}}>Timer minutes cover {m.timedWorkouts} of {m.workouts} saved workouts. Unreported outcomes and recovery are not assumed. Use the history below to add or review your observations.</Text>
  </>}
  <Text style={{color:muted,fontSize:11,lineHeight:16}}>Private on this device. Counts reflect saved activity only, not a medical or wearable readiness assessment. No activity records are sent to verify membership.</Text>
 </View>;
}
