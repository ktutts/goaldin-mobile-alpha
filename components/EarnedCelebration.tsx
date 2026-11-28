import {useEffect,useRef} from 'react';
import {AccessibilityInfo,Animated,Pressable,StyleSheet,Text,View} from 'react-native';
import * as Haptics from 'expo-haptics';
import {createAudioPlayer,type AudioPlayer} from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BrandCrown from './BrandCrown';
import {earnedSoundKey} from '../lib/earnedMomentumStore';
export default function EarnedCelebration({owner,title,detail,levelUp=false,quiet=false,onDismiss}:{owner:string;title:string;detail:string;levelUp?:boolean;quiet?:boolean;onDismiss:()=>void}){
 const pulse=useRef(new Animated.Value(0)).current;
 const played=useRef(false);
 useEffect(()=>{
  let active=true;let animation:Animated.CompositeAnimation|undefined;let player:AudioPlayer|null=null;
  if(played.current||quiet)return;played.current=true;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
  void AccessibilityInfo.isReduceMotionEnabled().then(reduced=>{
   if(!active||reduced)return;
   animation=Animated.sequence([Animated.timing(pulse,{toValue:1,duration:420,useNativeDriver:true}),Animated.timing(pulse,{toValue:0,duration:850,useNativeDriver:true})]);animation.start();
  }).catch(()=>{});
  if(levelUp)void AsyncStorage.getItem(earnedSoundKey(owner)).then(value=>{if(!active||value!=='on')return;try{player=createAudioPlayer(require('../assets/sounds/goal-it-coin.wav'));player.play();}catch{}}).catch(()=>{});
  return()=>{active=false;animation?.stop();pulse.setValue(0);try{player?.remove();}catch{}};
 },[owner,levelUp,pulse,quiet]);
 return <View style={s.card} accessibilityLiveRegion="polite">
  <Animated.View pointerEvents="none" style={[s.glow,{opacity:pulse}]}/>
  <BrandCrown size={levelUp?48:30}/><View style={{flex:1}}><Text style={s.title}>{title}</Text><Text style={s.detail}>{detail}</Text></View>
  <Pressable accessibilityRole="button" accessibilityLabel="Dismiss celebration" onPress={onDismiss} hitSlop={10}><Text style={s.dismiss}>✓</Text></Pressable>
 </View>;
}
const s=StyleSheet.create({card:{overflow:'hidden',backgroundColor:'#21190E',borderColor:'#F0D06A',borderWidth:1.5,borderRadius:16,padding:12,flexDirection:'row',alignItems:'center',gap:10},glow:{...StyleSheet.absoluteFillObject,backgroundColor:'#503718'},title:{color:'#FFE4A0',fontWeight:'900',fontSize:18},detail:{color:'#F1E6D2',fontSize:12,marginTop:4},dismiss:{fontSize:21,color:'#F0D06A',fontWeight:'900'}});
