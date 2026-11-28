import {useEffect,useRef,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {supabase} from '@/lib/supabase';
type Allowance={enabled:true;remaining:number;limit:number;resetAt:string;appLimited:boolean;tier:'free'|'plus';membershipVerified:boolean};
export default function CoachAllowance(){
  const [value,setValue]=useState<Allowance|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const generation=useRef(0),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange(()=>{generation.current++;setValue(null);setStatus('');setBusy(false);});return()=>{mounted.current=false;generation.current++;subscription.unsubscribe();};},[]);
  const refresh=async()=>{const mine=++generation.current;setBusy(true);setValue(null);setStatus('');try{
    const {data:{user}}=await supabase.auth.getUser();if(!user)throw Error('Sign in');
    const {data,error}=await supabase.functions.invoke('goal-coach',{body:{mode:'coach-allowance'}});
    const after=await supabase.auth.getUser();if(!mounted.current||mine!==generation.current||after.data.user?.id!==user.id)return;
    if(error)throw Error('Unavailable');
    if(data?.enabled===false){setStatus('Coach request limits are not enabled for this beta.');return;}
    if(data?.enabled!==true||!Number.isInteger(data.limit)||!Number.isInteger(data.remaining)||data.remaining<0||data.remaining>data.limit||!['free','plus'].includes(data.tier)||!Number.isFinite(Date.parse(data.resetAt)))throw Error('Unavailable');
    setValue(data as Allowance);
  }catch{if(mounted.current&&mine===generation.current)setStatus('Could not check the Coach allowance. Try again.');}finally{if(mounted.current&&mine===generation.current)setBusy(false);}};
  return <View style={{borderWidth:1,borderColor:'#66502D',borderRadius:12,padding:12,gap:7}}>
    <Text style={{color:'#E8BA58',fontWeight:'900',fontSize:13}}>MY COACH ALLOWANCE</Text>
    {!!value&&<><Text style={{color:'#F1E2C9',fontSize:18,fontWeight:'900'}}>{value.remaining} / {value.limit} requests left · {value.tier.toUpperCase()}</Text><Text style={{color:'#C8BCA9',fontSize:11}}>Resets {new Date(value.resetAt).toLocaleString()}. Shared across Coach and goal planning.</Text>{value.appLimited&&<Text style={{color:'#E8BA58'}}>Shared beta allowance reached.</Text>}{!value.membershipVerified&&<Text style={{color:'#C8BCA9',fontSize:11}}>PLUS could not be verified; FREE allowance applies for now.</Text>}</>}
    {!!status&&<Text style={{color:'#C8BCA9',fontSize:12}}>{status}</Text>}
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void refresh()} style={{paddingVertical:10}}><Text style={{color:'#E8BA58',fontWeight:'800'}}>{busy?'CHECKING…':'CHECK MY ALLOWANCE'}</Text></Pressable>
    <Text style={{color:'#C8BCA9',fontSize:11}}>Saved goals, quick workout templates, timers and Circle remain available without Coach requests. Beta allowances may change.</Text>
  </View>;
}
