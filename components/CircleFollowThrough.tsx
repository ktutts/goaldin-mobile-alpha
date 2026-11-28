import {useCallback,useRef,useState} from 'react';
import {Alert,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {supabase} from '@/lib/supabase';
import {availablePlanActions,decodeCirclePlan,planStatusText,type CirclePlan,type PlanAction} from '@/lib/circleFollowThrough';

// One panel per expanded private thread. No plan is created simply by opening it.
export default function CircleFollowThrough({requestId,selfId}:{requestId:string;selfId:string}) {
  const [plan,setPlan]=useState<CirclePlan|null>(null);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [editing,setEditing]=useState<'propose'|'report'|null>(null);
  const [draft,setDraft]=useState('');
  const generation=useRef(0),locked=useRef(false);
  const reload=useCallback(async()=>{
    if(locked.current)return;
    locked.current=true;const seq=++generation.current;setBusy(true);setReady(false);setError('');setPlan(null);
    try{
      const user=await supabase.auth.getUser();if(user.data.user?.id!==selfId)throw Error('Sign in again.');
      const r=await supabase.rpc('goald_circle_plan_get',{p_request:requestId});if(r.error)throw r.error;
      const value=decodeCirclePlan(r.data);
      if(seq===generation.current){setPlan(value);setReady(true);setEditing(null);setDraft('');}
    }catch{if(seq===generation.current)setError('Plan status is unavailable. Private messaging still works. Refresh to retry.');}
    finally{if(seq===generation.current){locked.current=false;setBusy(false);}}
  },[requestId,selfId]);
  useFocusEffect(useCallback(()=>{void reload();return()=>{generation.current++;locked.current=false;};},[reload]));
  async function apply(action:PlanAction,body=''){
    if(locked.current||!ready||!availablePlanActions(plan,selfId).includes(action))return;
    locked.current=true;const seq=++generation.current;setBusy(true);setError('');
    try{
      const user=await supabase.auth.getUser();if(user.data.user?.id!==selfId)throw Error('Sign in again.');
      const r=await supabase.rpc('goald_circle_plan_change',{p_request:requestId,p_action:action,p_expected:plan?.version||0,p_text:body.trim()});
      if(r.error)throw r.error;
      const value=decodeCirclePlan(r.data);if(!value)throw Error('No confirmed result.');
      if(seq===generation.current){setPlan(value);setEditing(null);setDraft('');}
    }catch{if(seq===generation.current){setReady(false);setPlan(null);setEditing(null);setDraft('');setError('Could not confirm the change. Refresh before trying again.');}}
    finally{if(seq===generation.current){locked.current=false;setBusy(false);}}
  }
  const actions=ready?availablePlanActions(plan,selfId):[];
  const button=(title:string,onPress:()=>void,disabled=busy)=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&{opacity:.45}]}><Text style={s.buttonText}>{title}</Text></Pressable>;
  return <View style={s.card}>
    <View style={s.row}><Text style={[s.title,{flex:1}]}>MAKE IT HAPPEN</Text>{button(busy?'WAIT…':'REFRESH',()=>void reload())}</View>
    {!!error&&<Text style={s.muted}>{error}</Text>}
    {!ready&&!error&&<Text style={s.muted}>Checking your private plan…</Text>}
    {ready&&<>
      {plan?<><Text style={s.title}>{planStatusText(plan,selfId)}</Text><Text style={s.body}>{plan.plan}</Text>{!!plan.outcome&&<Text style={s.body}>Reported outcome: {plan.outcome}</Text>}</>:<Text style={s.muted}>Agree on a time, place or next step together. Optional — you can simply keep messaging.</Text>}
      {!editing&&<View style={s.actions}>
        {actions.includes('propose')&&button(plan?'SUGGEST A CHANGE':'PROPOSE A PLAN',()=>{setDraft(plan?.plan||'');setEditing('propose');})}
        {actions.includes('agree')&&button('AGREE TO PLAN',()=>Alert.alert('Agree to this plan?',plan?.plan,[{text:'Not yet',style:'cancel'},{text:'Agree',onPress:()=>void apply('agree')}]))}
        {actions.includes('report')&&button('REPORT WHAT HAPPENED',()=>{setDraft('');setEditing('report');})}
        {actions.includes('confirm')&&button('CONFIRM COMPLETION',()=>Alert.alert('Did this actually happen?',plan?.outcome||'Confirm only if the reported activity or help was delivered.',[{text:'Not yet',style:'cancel'},{text:'Confirm',onPress:()=>void apply('confirm')}]))}
        {actions.includes('cancel')&&button('CLOSE PLAN',()=>Alert.alert('Close this plan?','No completion will be recorded. Your private conversation remains.',[{text:'Keep',style:'cancel'},{text:'Close',style:'destructive',onPress:()=>void apply('cancel')}]))}
      </View>}
      {editing&&<>
        <TextInput accessibilityLabel={editing==='propose'?'Describe the plan':'Describe the outcome'} multiline maxLength={500} value={draft} onChangeText={setDraft} placeholder={editing==='propose'?'What, when, where, or first step?':'What did you actually do or complete?'} placeholderTextColor="#A39B89" style={s.input}/>
        <Text style={s.muted}>Shared only with this connection. Do not include information you do not want to share.</Text>
        <View style={s.actions}>{button(editing==='propose'?'SEND PLAN':'REPORT OUTCOME',()=>void apply(editing,draft),busy||!draft.trim())}{button('CANCEL',()=>{setEditing(null);setDraft('');})}</View>
      </>}
    </>}
  </View>;
}
const s=StyleSheet.create({card:{borderColor:'#66532D',borderWidth:1,borderRadius:12,padding:10,gap:8,backgroundColor:'#1B1811'},row:{flexDirection:'row',alignItems:'center',gap:8},title:{color:'#FFE08A',fontWeight:'800',fontSize:13},muted:{color:'#B8AFA0',fontSize:12,lineHeight:17},body:{color:'#F6F2E8',fontSize:14,lineHeight:20},actions:{flexDirection:'row',flexWrap:'wrap',gap:7},button:{borderColor:'#9B793C',borderWidth:1,borderRadius:9,paddingHorizontal:10,paddingVertical:11,justifyContent:'center',minHeight:44},buttonText:{color:'#FFE08A',fontWeight:'800',fontSize:11},input:{color:'#F6F2E8',borderWidth:1,borderColor:'#66532D',borderRadius:8,padding:10,minHeight:80,textAlignVertical:'top'}});
