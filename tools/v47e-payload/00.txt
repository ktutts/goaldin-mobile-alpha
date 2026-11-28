import React, { useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import BrandCrown from '../components/BrandCrown';
const gold='#E5BD65';
const devices=[
 {id:'apple',name:'Apple Watch',detail:'Apple Health records',help:'On your paired iPhone, open Apple Health below and request read access. Live Apple Watch workout streaming requires a companion integration that is not yet available in GOAL’D IN.'},
 {id:'pixel',name:'Google Pixel Watch / Fitbit',detail:'Health Connect · compatible HR broadcast',help:'Enable Broadcast HR on a compatible watch, then open LIVE and find Bluetooth monitors. For recorded health measurements, enable Fitbit sharing to Health Connect and grant GOAL’D IN read access.'},
 {id:'samsung',name:'Samsung Galaxy Watch',detail:'Health Connect · model-dependent live HR',help:'Enable Samsung Health sharing to Health Connect for supported records. Live HR is available only if your watch or a supported app broadcasts the standard Bluetooth Heart Rate Service.'},
 {id:'oura',name:'Oura Ring / other smart ring',detail:'Recorded health data',help:'Enable Apple Health or Health Connect sharing inside your ring app for supported records. Direct live ring heart-rate streaming is not implemented. Availability depends on your ring and its app.'},
 {id:'garmin',name:'Garmin',detail:'Compatible HR broadcast · recorded data where shared',help:'Enable Bluetooth HR broadcast if your model supports it. ANT+-only broadcast does not work here. Garmin Connect data is available only where the source shares supported records to your phone’s health store; direct Garmin API import is not implemented.'},
 {id:'ble',name:'Bluetooth heart-rate monitor',detail:'Live workout HR',help:'Wear or wake your chest strap or arm sensor, enable Bluetooth and disconnect competing receivers if needed. Open LIVE to find monitors advertising the Heart Rate Service.'},
] as const;
export default function ConnectedDevices(){
 const [selected,setSelected]=useState<string|null>(null);
 const health=Platform.OS==='ios'?'APPLE HEALTH':Platform.OS==='android'?'HEALTH CONNECT':'HEALTH DATA';
 const settings=()=>void Linking.openSettings().catch(()=>Alert.alert('Open Settings','Open your phone settings and select GOAL’D IN.'));
 return <SafeAreaView style={s.page}><ScrollView contentContainerStyle={s.content}>
 <Pressable onPress={()=>router.back()} accessibilityRole="button"><Text style={s.link}>← BACK</Text></Pressable>
 <View style={s.row}><BrandCrown size={24}/><Text style={s.title}>MY CONNECTED DEVICES</Text></View>
 <Text style={s.copy}>Connect what you own. Choose live workout heart rate or recorded health information. These are separate connections.</Text>
 <View style={s.card}><Text style={s.heading}>LIVE WORKOUT</Text><Text style={s.copy}>Connect a compatible monitor inside LIVE. Your last-used monitor is remembered on this device; leaving the workout disconnects the live sensor.</Text><Pressable style={s.primary} onPress={()=>router.push('/workout-live' as any)} accessibilityRole="button"><Text style={s.primaryText}>OPEN LIVE · CONNECT MONITOR</Text></Pressable></View>
 <View style={s.card}><Text style={s.heading}>{health} · RECORDED DATA</Text><Text style={s.copy}>Choose your permissions, then read available records. Historical readings are never treated as live workout HR.</Text><Pressable style={s.button} onPress={()=>router.push('/health-data' as any)} accessibilityRole="button"><Text style={s.link}>CONNECT / REVIEW HEALTH ACCESS →</Text></Pressable></View>
 <Text style={s.heading}>CHOOSE YOUR DEVICE</Text>
 {devices.map(d=><View key={d.id} style={s.card}><Pressable accessibilityRole="button" accessibilityState={{expanded:selected===d.id}} onPress={()=>setSelected(selected===d.id?null:d.id)}><Text style={s.heading}>{d.name} {selected===d.id?'−':'+'}</Text><Text style={s.copy}>{d.detail}</Text></Pressable>{selected===d.id&&<><Text style={s.copy}>{d.help}</Text>{d.id!=='apple'&&d.id!=='oura'&&<Pressable style={s.button} onPress={()=>router.push('/workout-live' as any)}><Text style={s.link}>OPEN LIVE</Text></Pressable>}{d.id!=='ble'&&<Pressable style={s.button} onPress={()=>router.push('/health-data' as any)}><Text style={s.link}>OPEN {health}</Text></Pressable>}</>}</View>)}
 <Pressable style={s.button} onPress={settings}><Text style={s.link}>OPEN PHONE APP SETTINGS</Text></Pressable>
 <Text style={s.copy}>Private by default. No automatic health uploads, public displays or shared Coach data. Coach receives only readings you explicitly choose through the supported PLUS flow.</Text>
 </ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:'#101010'},content:{padding:18,gap:12,paddingBottom:28},row:{flexDirection:'row',alignItems:'center',gap:9},title:{color:gold,fontSize:20,fontWeight:'900',flex:1},heading:{color:gold,fontSize:14,fontWeight:'800'},copy:{color:'#C8C0B5',fontSize:14,lineHeight:21},card:{borderWidth:1,borderColor:'#685331',borderRadius:14,padding:14,gap:10,backgroundColor:'#181611'},button:{padding:12,borderWidth:1,borderColor:'#806737',borderRadius:10,alignItems:'center'},link:{color:gold,fontWeight:'800',fontSize:12},primary:{backgroundColor:gold,borderRadius:10,padding:14,alignItems:'center'},primaryText:{color:'#111',fontWeight:'900',fontSize:12}});
