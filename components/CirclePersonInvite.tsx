import {useRef,useState} from 'react';
import {Animated,Modal,PanResponder,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import * as Haptics from 'expo-haptics';
import CircleAvatar from './CircleAvatar';

type Goal={id:string;title:string};
/** A bounded drag surface: no scroll responder competes with the moving portrait.
 * A tap can select any goal, including those beyond the first three drag targets. */
export default function CirclePersonInvite({person,goals,signature,onClose,onChoose}:{person:{id:string;name:string};goals:Goal[];signature:boolean;onClose:()=>void;onChoose:(id:string)=>void}){
 const [hint,setHint]=useState('Hold the portrait and drag onto a goal, or tap a goal.');
 const [moving,setMoving]=useState(false);
 const position=useRef(new Animated.ValueXY()).current;
 const targets=useRef<Record<string,View|null>>({});
 const latest=useRef({goals,onChoose,signature});latest.current={goals,onChoose,signature};
 const responder=useRef(PanResponder.create({
  onStartShouldSetPanResponder:()=>true,onMoveShouldSetPanResponder:()=>true,
  onPanResponderTerminationRequest:()=>false,
  onPanResponderGrant:()=>setMoving(true),
  onPanResponderMove:(_,g)=>position.setValue({x:g.dx,y:g.dy}),
  onPanResponderTerminate:()=>{position.setValue({x:0,y:0});setMoving(false);},
  onPanResponderRelease:(_,g)=>{
   position.setValue({x:0,y:0});setMoving(false);
   if(Math.hypot(g.dx,g.dy)<14)return;
   const x=g.moveX,y=g.moveY;
   const current=latest.current;let chosen=false;
   current.goals.slice(0,3).forEach(goal=>targets.current[goal.id]?.measureInWindow((left,top,w,h)=>{
     if(!chosen&&x>=left&&x<=left+w&&y>=top&&y<=top+h){chosen=true;if(current.signature)void Haptics.selectionAsync().catch(()=>{});current.onChoose(goal.id);}
   }));
   setHint('Drop directly onto a goal, or tap its card.');
  },
 })).current;
 return <Modal transparent visible animationType="fade" onRequestClose={onClose}>
  <View style={s.shade}><View style={s.sheet}>
   <Text style={s.title}>INVITE {person.name.toUpperCase()}</Text>
   <Text style={s.text}>{hint}</Text>
   <View style={s.dragArea}>
    <View style={{gap:8}}>{goals.slice(0,3).map(g=><View key={g.id} collapsable={false} ref={v=>{targets.current[g.id]=v;}}><Pressable accessibilityRole="button" onPress={()=>onChoose(g.id)} style={[s.goal,moving&&signature&&{borderColor:'#E9C36A',backgroundColor:'#332813'}]}><Text style={s.goalText}>{g.title}</Text><Text style={s.text}>Tap or drop to invite</Text></Pressable></View>)}</View>
    <Animated.View {...responder.panHandlers} style={[s.source,{transform:position.getTranslateTransform()}]}><CircleAvatar memberId={person.id} name={person.name} size={58}/><Text style={s.goalText}>{person.name}</Text></Animated.View>
   </View>
   {!goals.length&&<Text style={s.text}>Create an active goal before inviting a supporter.</Text>}
   {goals.length>3&&<ScrollView style={{maxHeight:130}}>{goals.slice(3).map(g=><Pressable key={g.id} accessibilityRole="button" onPress={()=>onChoose(g.id)} style={s.goal}><Text style={s.goalText}>{g.title}</Text></Pressable>)}</ScrollView>}
   <Text style={s.text}>You will review the role and sharing permissions before sending. Nothing is shared automatically.</Text>
   <Pressable accessibilityRole="button" onPress={onClose} style={s.goal}><Text style={s.goalText}>CANCEL</Text></Pressable>
  </View></View>
 </Modal>;
}
const s=StyleSheet.create({shade:{flex:1,backgroundColor:'#000B',justifyContent:'center',padding:20},sheet:{backgroundColor:'#161616',borderColor:'#A88845',borderWidth:1,borderRadius:18,padding:16,gap:12},title:{fontSize:17,fontWeight:'800',color:'#FFE08A'},text:{color:'#C5BDAE',fontSize:12},dragArea:{gap:16,overflow:'visible'},goal:{padding:12,minHeight:44,backgroundColor:'#202020',borderColor:'#655331',borderWidth:1,borderRadius:10,gap:3},goalText:{color:'#FFE08A',fontWeight:'700'},source:{alignItems:'center',alignSelf:'center',gap:5,zIndex:10,elevation:6,padding:6}});
