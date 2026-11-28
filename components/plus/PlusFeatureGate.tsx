import React, {useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import {router,useFocusEffect} from 'expo-router';
import BrandCrown from '../BrandCrown';
import {supabase} from '../../lib/supabase';
import {getVerifiedPlusStatus} from '../../lib/plus/access';
import {hasLocalPlusGrant,localPlusGrant,type LocalPlusGrant} from '../../lib/plus/featureAccess';
const gold='#E5BD65', muted='#C0B9AB';

/** Checks existing server-verified RevenueCat entitlement on demand. No purchase, trial or local override. */
export default function PlusFeatureGate({title,description,children,fallback}:{title:string;description:string;children:React.ReactNode;fallback?:React.ReactNode}) {
  const [owner,setOwner]=useState(''),[grant,setGrant]=useState<LocalPlusGrant|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const current=useRef(''),generation=useRef(0),alive=useRef(false),checking=useRef(false);
  const reset=React.useCallback(()=>{generation.current++;checking.current=false;setGrant(null);setBusy(false);setMessage('');},[]);
  useEffect(()=>{
    alive.current=true;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const id=session?.user?.id||'';
      if(id===current.current)return;
      current.current=id;setOwner(id);reset();
    });
    const app=AppState.addEventListener('change',state=>{if(state!=='active')reset();});
    return()=>{alive.current=false;generation.current++;checking.current=false;subscription.unsubscribe();app.remove();};
  },[reset]);
  useFocusEffect(React.useCallback(()=>()=>{reset();},[reset]));
  useEffect(()=>{if(!grant)return;const timer=setTimeout(()=>{setGrant(null);setMessage('Recheck PLUS to continue editing or viewing insights.');},Math.max(0,grant.until-Date.now()));return()=>clearTimeout(timer);},[grant]);
  async function verify(){
    if(checking.current)return;
    checking.current=true;const mine=++generation.current;setBusy(true);setMessage('');setGrant(null);
    const valid=()=>alive.current&&mine===generation.current;
    try{
      const before=await supabase.auth.getUser();const id=before.data.user?.id||'';
      if(!valid())return;
      if(before.error||!id||id!==current.current){setMessage('Sign in to verify your membership.');return;}
      const status=await getVerifiedPlusStatus();
      const after=await supabase.auth.getUser();
      if(!valid()||current.current!==id||after.error||after.data.user?.id!==id)return;
      const next=localPlusGrant(id,status);
      if(next)setGrant(next);
      else setMessage(status.error||!status.configured?'Could not verify PLUS right now. Your free tools still work.':'This account has FREE access. Existing workouts and history are still available.');
    }catch{if(valid())setMessage('Could not verify PLUS right now. Try again.');}
    finally{if(valid()){checking.current=false;setBusy(false);}}
  }
  if(hasLocalPlusGrant(grant,owner))return <>{children}</>;
  return <View style={{borderWidth:1,borderColor:'#806737',borderRadius:12,backgroundColor:'#181611',padding:12,gap:9}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}><BrandCrown size={21}/><Text style={{color:gold,fontWeight:'900',fontSize:13,flex:1}}>{title} · PLUS</Text></View>
    <Text style={{color:muted,fontSize:12,lineHeight:17}}>{description}</Text>
    {fallback}
    {!!message&&<Text accessibilityRole="alert" style={{color:'#F1E2C9',fontSize:12,lineHeight:17}}>{message}</Text>}
    <Pressable accessibilityRole="button" disabled={busy||!owner} onPress={()=>void verify()} style={{backgroundColor:gold,opacity:busy||!owner?0.55:1,padding:11,borderRadius:22,alignItems:'center'}}><Text style={{color:'#17120A',fontWeight:'900',fontSize:12}}>{busy?'CHECKING…':'CHECK MY PLUS ACCESS'}</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={()=>router.push('/plus-preview')} style={{padding:8,alignItems:'center'}}><Text style={{color:gold,fontWeight:'700',fontSize:12}}>COMPARE FREE & PLUS</Text></Pressable>
  </View>;
}
