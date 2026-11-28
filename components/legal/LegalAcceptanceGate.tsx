import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/legalCopy';
import { LegalDocumentView, type DocumentKind } from './LegalDocumentView';
import BrandCrown from '../BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND
import { RevenueCatIdentityBridge } from '@/lib/plus/revenuecatClient';
const G='#E8BA58',C='#F0E3CC',M='#C0B5A6',BG='#0A0908';
type Status='checking'|'signedOut'|'accepted'|'needs'|'error';
const acceptedQuery=(userId:string)=>supabase.from('goaldin_legal_acceptances')
 .select('accepted_at').eq('user_id',userId).eq('terms_version',TERMS_VERSION)
 .eq('privacy_version',PRIVACY_VERSION).maybeSingle();
/** Full-screen signed-in agreement gate; no local-only fake acceptance. */
export function LegalAcceptanceGate(){
 const [status,setStatus]=useState<Status>('checking');
 const [userId,setUserId]=useState<string|null>(null);
 const [viewing,setViewing]=useState<DocumentKind|null>(null);
 const [terms,setTerms]=useState(false);
 const [privacy,setPrivacy]=useState(false);
 const [adult,setAdult]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const latest=useRef(0);
 const refresh=useCallback(async(id?:string)=>{
   const run=++latest.current;
   if(!id){setUserId(null);setStatus('signedOut');setError('');return;}
   setUserId(id);setStatus('checking');setError('');
   const {data,error:readError}=await acceptedQuery(id);
   if(run!==latest.current)return;
   if(readError){setError('Could not verify your agreement. Check the database migration and connection, then retry.');setStatus('error');}
   else setStatus(data?'accepted':'needs');
 },[]);
 useEffect(()=>{
   let active=true;
   void supabase.auth.getUser().then(({data})=>{if(active)void refresh(data.user?.id);})
     .catch(()=>{if(active){setStatus('error');setError('Could not check your account.');}});
   const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
     // Keep database reads out of the synchronous auth callback.
     setTimeout(()=>{if(active)void refresh(session?.user?.id);},0);
   });
   return ()=>{active=false;++latest.current;subscription.unsubscribe();};
 },[refresh]);
 async function retryVerification(){
   setStatus('checking');setError('');
   try{
     const {data,error}=await supabase.auth.getUser();
     if(error)throw error;
     await refresh(data.user?.id);
   }catch{
     setStatus('error');setError('Could not verify account or agreement. Please check your connection.');
   }
 }
 async function accept(){
   if(saving||!userId||!terms||!privacy||!adult)return;
   setSaving(true);setError('');
   try{
     const {error:saveError}=await supabase.rpc('accept_goaldin_legal',{
       p_terms_version:TERMS_VERSION,p_privacy_version:PRIVACY_VERSION,p_adult_confirmed:true,
     });
     if(saveError)throw saveError;
     const {data,error:verifyError}=await acceptedQuery(userId);
     if(verifyError||!data)throw verifyError||new Error('Acceptance could not be verified.');
     setStatus('accepted');
   }catch(e){setError(e instanceof Error?e.message:'Unable to record agreement. Try again.');}
   finally{setSaving(false);}
 }
 if(status==='accepted')return <RevenueCatIdentityBridge />;
 if(status==='signedOut')return null;
 return <SafeAreaView style={{position:'absolute',top:0,bottom:0,left:0,right:0,zIndex:10000,backgroundColor:BG}}>
  {viewing?<View style={{flex:1,paddingTop:15}}>
    <Pressable accessibilityRole="button" onPress={()=>setViewing(null)} style={{paddingHorizontal:20,paddingVertical:14}}>
      <Text style={{color:G,fontWeight:'900'}}>‹ BACK TO AGREEMENT</Text>
    </Pressable>
    <LegalDocumentView kind={viewing}/>
  </View>:<ScrollView contentContainerStyle={{padding:24,paddingTop:48,paddingBottom:50,gap:16}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:7}}><BrandCrown size={25}/><Text style={{color:G,fontWeight:'900',letterSpacing:2}}>GOAL'D IN</Text></View>
    <Text style={{color:C,fontSize:27,fontWeight:'900'}}>Your journey. Your choice.</Text>
    {status==='checking'?<><ActivityIndicator color={G}/><Text style={{color:M}}>Checking agreement…</Text></>:<>
     <Text style={{color:M,fontSize:13,lineHeight:20}}>Before using GOAL'D IN, review how it works and how your information is handled. This agreement does not sign you up for PLUS, share your goals, or authorize health-data access.</Text>
     <View style={{borderWidth:1,borderColor:'#58462C',borderRadius:13,padding:14,gap:8}}>
       <Text style={{color:C,fontWeight:'800'}}>Important to know</Text>
       <Text style={{color:M,lineHeight:19}}>• Coach suggestions can be wrong. Verify important information and use qualified professionals for health, safety, financial or legal concerns.</Text>
       <Text style={{color:M,lineHeight:19}}>• Participation and sharing are voluntary. External businesses and experts are independent of GOAL'D IN.</Text>
       <Text style={{color:M,lineHeight:19}}>• Exercise and real-world tasks can involve risk. Review each activity and decide what is safe for you.</Text>
     </View>
     <Pressable accessibilityRole="button" onPress={()=>setViewing('terms')} style={{borderWidth:1,borderColor:G,borderRadius:10,padding:14}}><Text style={{color:G,fontWeight:'900'}}>READ FULL TERMS OF SERVICE  ›</Text></Pressable>
     <Pressable accessibilityRole="button" onPress={()=>setViewing('privacy')} style={{borderWidth:1,borderColor:G,borderRadius:10,padding:14}}><Text style={{color:G,fontWeight:'900'}}>READ PRIVACY POLICY  ›</Text></Pressable>
     {([['terms','I have read and agree to the Terms of Service.',terms,setTerms],['privacy','I acknowledge the Privacy Policy.',privacy,setPrivacy],['adult','I confirm I am 18 or older.',adult,setAdult]] as const).map(([key,label,value,setValue])=><Pressable
       key={key} accessibilityRole="checkbox" accessibilityState={{checked:value}} onPress={()=>setValue(!value)}
       style={{flexDirection:'row',gap:10,alignItems:'center',paddingVertical:8}}>
       <View style={{width:24,height:24,borderRadius:5,borderWidth:1,borderColor:G,backgroundColor:value?G:'transparent',alignItems:'center',justifyContent:'center'}}>
         <Text style={{color:'#110F0B',fontWeight:'900'}}>{value?'✓':''}</Text>
       </View><Text style={{color:C,flex:1,fontSize:13,lineHeight:19}}>{label}</Text>
     </Pressable>)}
     {!!error&&<Text accessibilityRole="alert" style={{color:'#F4A2A2'}}>{error}</Text>}
     <Pressable accessibilityRole="button" disabled={saving||status==='error'||!terms||!privacy||!adult}
       onPress={()=>void accept()} style={{backgroundColor:G,borderRadius:13,padding:17,opacity:!terms||!privacy||!adult||status==='error'?0.5:1}}>
       <Text style={{color:'#15110A',fontWeight:'900',textAlign:'center'}}>{saving?'RECORDING AGREEMENT…':'I AGREE · CONTINUE'}</Text>
     </Pressable>
     {status==='error'&&<Pressable accessibilityRole="button" onPress={()=>void retryVerification()} style={{padding:12}}><Text style={{color:G,textAlign:'center'}}>RETRY CONNECTION</Text></Pressable>}
     <Pressable accessibilityRole="button" onPress={()=>void supabase.auth.signOut()} style={{padding:12}}><Text style={{color:M,textAlign:'center'}}>SIGN OUT INSTEAD</Text></Pressable>
     <Text style={{color:M,fontSize:10}}>Agreement versions: {TERMS_VERSION} / {PRIVACY_VERSION}. Consent is recorded on the server. Optional features ask separately for permission.</Text>
    </>}
  </ScrollView>}
 </SafeAreaView>;
}
