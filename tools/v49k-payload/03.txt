import {useCallback,useState,useRef} from 'react';
import {Pressable,StyleSheet,Text,View,Switch} from 'react-native';
import {router,useFocusEffect} from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from '../lib/supabase';
import {earnedLevel,earnedScore,earnedWins,parseMomentum,type Momentum} from '../lib/earnedMomentum';
import {claimEarnedMoment,earnedSoundKey} from '../lib/earnedMomentumStore';
import BrandCrown from './BrandCrown';
import EarnedCelebration from './EarnedCelebration';
export default function EarnedMomentumCard(){
 const [snapshot,setSnapshot]=useState<{owner:string;value:Momentum}|null>(null);
 const [receipt,setReceipt]=useState<{owner:string;level:number;kind:'level'|'progress';score:number}|null>(null);
 const [sound,setSound]=useState(false),[expanded,setExpanded]=useState(false),[busy,setBusy]=useState(false);
 const ownerRef=useRef<string|null>(null);
 const prefRevision=useRef(0);
 useFocusEffect(useCallback(()=>{
  let alive=true,epoch=0;let timer:ReturnType<typeof setTimeout>|undefined;
  const refresh=(id:string|null)=>{
   const seq=++epoch;const active=()=>alive&&seq===epoch&&ownerRef.current===id;
   if(ownerRef.current!==id){ownerRef.current=id;prefRevision.current++;setSnapshot(null);setReceipt(null);setSound(false);setExpanded(false);setBusy(false);}
   if(timer)clearTimeout(timer);if(!id)return;
   timer=setTimeout(()=>{void (async()=>{
    try{
     const revision=prefRevision.current;
     const [response,soundValue]=await Promise.all([supabase.rpc('goald_circle_my_momentum_summary'),AsyncStorage.getItem(earnedSoundKey(id)).catch(()=>null)]);
     if(!active())return;
     if(revision===prefRevision.current)setSound(soundValue==='on');
     const value=response.error?null:parseMomentum(response.data);
     if(!value){setSnapshot(null);return;}
     setSnapshot({owner:id,value});
     const kind=await claimEarnedMoment(id,value,active).catch(()=>null);
     if(active()&&kind)setReceipt({owner:id,level:earnedLevel(value),score:earnedScore(value),kind});
    }catch{if(active())setSnapshot(null);}
   })();},0);
  };
  const sub=supabase.auth.onAuthStateChange((_event,session)=>refresh(session?.user.id??null));
  return()=>{alive=false;epoch++;if(timer)clearTimeout(timer);sub.data.subscription.unsubscribe();setReceipt(null);setSnapshot(null);};
 },[]));
 if(!snapshot)return null;
 const {owner,value}=snapshot;const level=earnedLevel(value),progress=earnedScore(value)%8;
 const changeSound=async(next:boolean)=>{if(busy)return;const rev=++prefRevision.current;setBusy(true);try{await AsyncStorage.setItem(earnedSoundKey(owner),next?'on':'off');if(ownerRef.current===owner&&rev===prefRevision.current)setSound(next);}catch{}finally{if(ownerRef.current===owner&&rev===prefRevision.current)setBusy(false);}};
 return <View style={s.container}>
  {receipt?.owner===owner&&<EarnedCelebration key={`${owner}:${receipt.score}`} owner={owner} title={receipt.kind==='level'?`LEVEL UP · ${receipt.level}`:'GOLD MOMENT'} detail={receipt.kind==='level'?'Earned through real progress.':'Your completed work moved you forward.'} levelUp={receipt.kind==='level'} onDismiss={()=>setReceipt(null)}/>}
  <Pressable accessibilityRole="button" accessibilityState={{expanded}} accessibilityLabel="My momentum, level and days showed up" style={s.row} onPress={()=>setExpanded(v=>!v)}>
   <View style={{flex:1}}><Text style={s.label}>🔥 MY STREAK</Text><Text style={s.value}>{value.days_showed_up}<Text style={s.small}> days showed up</Text></Text></View>
   <View style={s.divider}/><View style={{flex:1,gap:3}}><View style={{flexDirection:'row',alignItems:'center',gap:5}}><BrandCrown size={17}/><Text style={s.label}>MY LEVEL</Text></View><Text style={s.value}>{level} <Text style={s.small}>· {earnedWins(value)} wins</Text></Text><View accessibilityLabel={`${progress} of 8 earned points toward the next level`} style={s.track}><View style={[s.fill,{width:`${progress/8*100}%` as `${number}%`}]}/></View></View>
  </Pressable>
  {expanded&&<View style={s.detail}><Text style={s.small}>Your days never reset for a missed day. Levels reflect recorded Moves, milestones and achieved goals. Quick activities remain in your private history.</Text><Text style={s.small}>{value.completed_moves} Moves · {value.completed_milestones} milestones · {value.achieved_goals} goals</Text><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={s.label}>LEVEL-UP SOUND</Text><Switch accessibilityLabel="Level-up sound" value={sound} disabled={busy} onValueChange={v=>void changeSound(v)} trackColor={{true:'#B88D43',false:'#514A40'}}/></View><Pressable accessibilityRole="button" onPress={()=>router.push('/wins')}><Text style={s.label}>VIEW MY ACCOMPLISHMENTS →</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>router.push('/circle')}><Text style={s.label}>MARK TODAY / CIRCLE SHARING OPTIONS →</Text></Pressable></View>}
 </View>;
}
const s=StyleSheet.create({container:{marginHorizontal:18,marginBottom:10,gap:8},row:{flexDirection:'row',alignItems:'center',padding:12,gap:10,borderRadius:14,borderColor:'#806737',borderWidth:1,backgroundColor:'#19160F'},divider:{width:1,alignSelf:'stretch',backgroundColor:'#665331'},label:{color:'#F0D06A',fontWeight:'800',fontSize:11},value:{color:'#FFE5A5',fontWeight:'900',fontSize:20,marginTop:2},small:{color:'#C9BEA7',fontSize:11,lineHeight:16,fontWeight:'500'},track:{height:5,backgroundColor:'#3D3322',borderRadius:4,overflow:'hidden'},fill:{height:5,backgroundColor:'#F0D06A',borderRadius:4},detail:{padding:12,gap:10,borderWidth:1,borderColor:'#665331',borderRadius:14,backgroundColor:'#19160F'}});
