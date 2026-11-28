import CoachAllowance from '@/components/plus/CoachAllowance';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';
import { PlusMembershipStatus } from '@/components/plus/PlusMembershipStatus';
import BrandCrown from '@/components/BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND
import FreePlusComparison from '@/components/plus/FreePlusComparison';
import { BENEFITS, validChoices, type PlusBenefit, type PriceInterest } from '@/lib/legal/feedbackPolicy';
const GOLD='#E8BA58',CREAM='#F1E2C9',MUTED='#B8A98E',EDGE='#5E4B2E',BG='#0E0C09';
const PRICE:ReadonlyArray<{id:PriceInterest;text:string}>=[
 {id:'yes',text:'Yes'}, {id:'maybe',text:'Maybe'}, {id:'no',text:'Not right now'}, {id:'skip',text:'Not sure'},
];
export default function PlusPreview(){
  const [selected,setSelected]=useState<PlusBenefit[]>([]);
  const [feedbackOpen,setFeedbackOpen]=useState(false); // GOALDIN_V38_COMPACT_MEMBERSHIP
  const [price,setPrice]=useState<PriceInterest>('skip');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [saved,setSaved]=useState(false);
  const [status,setStatus]=useState('');
  useEffect(()=>{
    let alive=true;
    void (async()=>{
      const {data:{user},error}=await supabase.auth.getUser();
      if(!alive)return;
      if(error||!user){setStatus('Sign in to save feedback. Nothing is sent automatically.');setLoading(false);return;}
      const {data,error:readError}=await supabase.from('goaldin_plus_interest')
        .select('benefit_ids,price_interest').eq('user_id',user.id).maybeSingle();
      if(!alive)return;
      if(readError){setStatus('Could not load your choices. Check the V27 database update.');}
      else if(data){
        const ids=Array.isArray(data.benefit_ids)?data.benefit_ids:[];
        if(validChoices(ids))setSelected([...ids]);
        if(PRICE.some(x=>x.id===data.price_interest))setPrice(data.price_interest as PriceInterest);
        setSaved(true);
      }
      setLoading(false);
    })().catch(()=>{if(alive){setLoading(false);setStatus('Could not load feedback. Try again.');}});
    return ()=>{alive=false;};
  },[]);
  function toggle(id:PlusBenefit){
    setSaved(false);setStatus('');
    void Haptics.selectionAsync().catch(()=>{});
    setSelected(old=>old.includes(id)?old.filter(x=>x!==id):old.length<2?[...old,id]:old);
    if(selected.length===2&&!selected.includes(id))Alert.alert('Your top two are selected','Unselect one to change your choices.');
  }
  async function sendFeedback(){
    if(busy||!validChoices(selected)){Alert.alert('Choose what matters','Pick one or two benefits first.');return;}
    setBusy(true);setStatus('');
    try{
      const {data:{user},error:userError}=await supabase.auth.getUser();
      if(userError||!user)throw new Error('Sign in before submitting feedback.');
      const {error}=await supabase.from('goaldin_plus_interest').upsert({
        user_id:user.id, benefit_ids:selected, price_interest:price,
      },{onConflict:'user_id'});
      if(error)throw error;
      setSaved(true);setStatus('Thank you. Your preferences were saved privately.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
    }catch(e){setSaved(false);setStatus(e instanceof Error?`Not submitted: ${e.message}`:'Feedback not submitted. Try again.');}
    finally{setBusy(false);}
  }
  async function removeFeedback(){
    if(busy)return;
    setBusy(true);setStatus('');
    try{
      const {data:{user},error:userError}=await supabase.auth.getUser();
      if(userError||!user)throw new Error('Sign in before changing feedback.');
      const {error}=await supabase.from('goaldin_plus_interest').delete().eq('user_id',user.id);
      if(error)throw error;
      setSelected([]);setPrice('skip');setSaved(false);
      setStatus('Your PLUS feedback was removed. Nothing was submitted.');
    }catch(e){setStatus(e instanceof Error?`Could not remove feedback: ${e.message}`:'Could not remove feedback.');}
    finally{setBusy(false);}
  }
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:BG}}>
    {/* GOALDIN_V38_COMPACT_MEMBERSHIP: persistent, safe-area-aware navigation. */}
    <View style={{paddingHorizontal:16,paddingTop:2,paddingBottom:2,minHeight:52,justifyContent:'center'}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Return to YOU" onPress={()=>router.replace('/you')} hitSlop={10}
        style={{alignSelf:'flex-start',minWidth:92,minHeight:48,justifyContent:'center',paddingHorizontal:4}}><Text style={{color:GOLD,fontSize:13,fontWeight:'900'}}>‹ YOU</Text></Pressable>
    </View>
    <ScrollView style={{flex:1}} showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:16,paddingTop:5,paddingBottom:35,gap:12}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:7}}><BrandCrown size={18}/><Text style={{color:GOLD,fontSize:11,fontWeight:'900',letterSpacing:1}}>GOAL'D IN · MEMBERSHIPS</Text></View>
    <Text style={{color:CREAM,fontWeight:'900',fontSize:21,lineHeight:27}}>FREE gets you started. PLUS helps you go further.</Text>
    <PlusMembershipStatus />
    {/* V32: SIDE-BY-SIDE FREE AND PLUS */}
    <FreePlusComparison />
    <CoachAllowance />
    <Pressable accessibilityRole="button" accessibilityLabel={feedbackOpen?'Hide optional PLUS feedback survey':'Open optional PLUS feedback survey'}
      onPress={()=>setFeedbackOpen(v=>!v)}
      style={{borderWidth:1,borderColor:EDGE,borderRadius:12,padding:13,minHeight:54,flexDirection:'row',alignItems:'center',gap:10}}>
      <View style={{flex:1,gap:3}}>
        <Text style={{color:GOLD,fontSize:13,fontWeight:'900'}}>HELP SHAPE PLUS · OPTIONAL</Text>
        <Text style={{color:MUTED,fontSize:11}}>Which future features would be worth paying for?</Text>
      </View>
      <Text style={{color:GOLD,fontSize:17}}>{feedbackOpen?'▲':'▼'}</Text>
    </Pressable>
    {feedbackOpen && <View style={{gap:12}}>
    <View style={{gap:7}}>
      <Text style={{color:CREAM,fontSize:17,fontWeight:'900'}}>What would make PLUS worth it?</Text>
      <Text style={{color:MUTED,fontSize:12}}>Tap your top two. Nothing is submitted until you choose Save My Feedback.</Text>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        {[0,1].map(i=><View key={i} style={{height:6,flex:1,borderRadius:4,backgroundColor:i<selected.length?GOLD:'#453824'}}/>)}
        <Text style={{color:GOLD,fontWeight:'900',fontSize:12}}>{selected.length}/2</Text>
      </View>
    </View>
    {BENEFITS.map(x=>{
      const on=selected.includes(x.id);
      return <Pressable key={x.id} accessibilityRole="checkbox" accessibilityLabel={x.title}
        accessibilityState={{checked:on}} onPress={()=>toggle(x.id)}
        style={{flexDirection:'row',alignItems:'center',gap:11,borderWidth:on?1.5:1,borderColor:on?GOLD:EDGE,backgroundColor:on?'#251E10':'#15120F',borderRadius:13,padding:12}}>
        <View style={{width:28,height:28,borderRadius:14,alignItems:'center',justifyContent:'center',borderColor:on?GOLD:'#665436',borderWidth:1,backgroundColor:on?GOLD:'transparent'}}>
          <Text style={{color:on?'#110D09':GOLD,fontWeight:'900',fontSize:15}}>{on?'✓':x.icon}</Text>
        </View>
        <View style={{flex:1,gap:3}}>
          <Text style={{color:on?GOLD:CREAM,fontSize:13,fontWeight:'800'}}>{x.title}</Text>
          <Text style={{color:MUTED,fontSize:11,lineHeight:15}}>{x.description}</Text>
        </View>
      </Pressable>;
    })}
    <Text style={{color:CREAM,fontWeight:'900',fontSize:14}}>Would you consider $7.99/month for your choices?</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>
      {PRICE.map(x=><Pressable accessibilityRole="radio" accessibilityState={{checked:price===x.id}} key={x.id}
        onPress={()=>{setPrice(x.id);setSaved(false);void Haptics.selectionAsync().catch(()=>{});}}
        style={{borderWidth:1,borderColor:price===x.id?GOLD:EDGE,backgroundColor:price===x.id?'#3A2910':'transparent',paddingHorizontal:12,paddingVertical:9,borderRadius:18}}>
        <Text style={{color:price===x.id?GOLD:CREAM,fontSize:12,fontWeight:'700'}}>{x.text}</Text>
      </Pressable>)}
    </View>
    <Pressable accessibilityRole="button" disabled={busy||loading||!validChoices(selected)} onPress={()=>void sendFeedback()}
      style={{backgroundColor:GOLD,padding:16,borderRadius:12,opacity:busy||loading||!validChoices(selected)?0.45:1}}>
      {busy?<ActivityIndicator color="#15100A"/>:<Text style={{color:'#17120A',fontWeight:'900',textAlign:'center'}}>{saved?'UPDATE MY FEEDBACK':'SAVE MY FEEDBACK (OPTIONAL)'}</Text>}
    </Pressable>
    {saved&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>void removeFeedback()} style={{padding:12}}>
      <Text style={{color:MUTED,fontSize:12,textAlign:'center'}}>REMOVE MY SAVED FEEDBACK</Text>
    </Pressable>}
    {!!status&&<Text accessibilityRole="alert" style={{color:status.startsWith('Thank')?GOLD:'#F0AA96',fontSize:12,lineHeight:18}}>{status}</Text>}
    </View>}
    <Text style={{color:MUTED,fontSize:11,lineHeight:17}}>Only your account ID, selected categories, optional price-interest response and submission time are saved. No goals, personal notes, health readings or Circle details are sent with this feedback. You may update or remove your feedback later.</Text>
    <View style={{flexDirection:'row',gap:18}}>
      <Pressable accessibilityRole="button" onPress={()=>router.push('/legal/terms' as any)}><Text style={{color:GOLD,fontSize:12}}>Terms</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={()=>router.push('/legal/privacy' as any)}><Text style={{color:GOLD,fontSize:12}}>Privacy</Text></Pressable>
    </View>
  </ScrollView></SafeAreaView>;
}
