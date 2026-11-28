import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import SpecificResources from '@/components/SpecificResources';
import {
  classifyTopic, directoryUrl, resourceOptions, validResourceUrl,
  type IntentKind, type ResourceKind,
} from '@/lib/resourceMatch';
import {
  addBookmark, changeQuickIntent, loadBookmarks, loadQuickIntents,
  removeBookmark, removeQuickIntent, saveQuickIntent,
  type ResourceBookmark, type QuickIntent,
} from '@/lib/resourceShelf';
const GOLD='#E8BA58', SOFT='#E2D6C3', MUTED='#B8A98E', EDGE='#5E4B2E';
const cap = (s:string, n=160) => s.trim().slice(0,n);
const KINDS: IntentKind[]=['todo','priority','idea'];
export default function WhatCanHelp({ subject='', contextKind='idea', goalId, allowQuickEntry=false, compact=false }: {
  subject?:string; contextKind?:IntentKind; goalId?:string; allowQuickEntry?:boolean; compact?:boolean;
}) {
  const [open,setOpen]=useState(false);
  const [input,setInput]=useState('');
  const [kind,setKind]=useState<IntentKind>(contextKind);
  const [userId,setUserId]=useState('');
  const [quick,setQuick]=useState<QuickIntent[]>([]);
  const [saved,setSaved]=useState<ResourceBookmark[]>([]);
  const [selected,setSelected]=useState<ResourceKind|null>(null);
  const [showMore,setShowMore]=useState(false);
  const [showBroad,setShowBroad]=useState(false);
  const [query,setQuery]=useState('');
  const [linkName,setLinkName]=useState('');
  const [linkUrl,setLinkUrl]=useState('');
  const [showLink,setShowLink]=useState(false);
  const [includeWording,setIncludeWording]=useState(false);
  const [busy,setBusy]=useState(false);
  const [coachBusy,setCoachBusy]=useState(false);
  const [coachReply,setCoachReply]=useState<{why:string;nextStep:string;verify:string}|null>(null);
  const [error,setError]=useState('');
  const activeSubject=allowQuickEntry?input.trim():subject.trim();
  const activeKind=allowQuickEntry?kind:contextKind;
  const topic=classifyTopic(activeSubject);
  const suggestions=useMemo(()=>resourceOptions(activeSubject,activeKind,showMore?7:3),[activeSubject,activeKind,showMore]);
  const selectedResource=suggestions.find(x=>x.id===selected)||null;
  useEffect(()=>{setSelected(null);setCoachReply(null);setError('');setIncludeWording(false);},[activeSubject,activeKind]);
  useEffect(()=>{
    if(!open)return;
    let mounted=true;
    void supabase.auth.getUser().then(async ({data:{user}})=>{
      if(!mounted)return;
      setUserId(user?.id||'');
      if(!user){setSaved([]);setQuick([]);return;}
      const [bookmarks,items]=await Promise.all([loadBookmarks(user.id),loadQuickIntents(user.id)]);
      if(mounted){setSaved(bookmarks);setQuick(items);}
    }).catch(()=>{if(mounted)setError('Could not load saved items.');});
    return()=>{mounted=false;};
  },[open]);
  async function openDirectory() {
    if(!selectedResource)return;
    const url=directoryUrl(selectedResource,query);
    try{await Linking.openURL(url);}catch{Alert.alert('Could not open search','Try again later.');}
  }
  async function saveSearch(){
    if(!selectedResource||busy)return;
    setBusy(true);setError('');
    try{
      const name=`${selectedResource.title} · ${topic}`;
      setSaved(await addBookmark(userId,{title:name,url:directoryUrl(selectedResource,query),kind:selectedResource.id,
        source:'directory-search',contextKind:activeKind,goalId:goalId||undefined}));
    }catch(e:any){setError(e?.message||'Could not save resource.');}finally{setBusy(false);}
  }
  async function saveActualLink(){
    if(busy)return;
    if(!validResourceUrl(linkUrl)){setError('Use a valid secure https:// link.');return;}
    setBusy(true);setError('');
    try{
      setSaved(await addBookmark(userId,{title:linkName,url:linkUrl,kind:selectedResource?.id||'knowledge',
        source:'user-link',contextKind:activeKind,goalId:goalId||undefined}));
      setLinkName('');setLinkUrl('');setShowLink(false);
    }catch(e:any){setError(e?.message||'Could not save link.');}finally{setBusy(false);}
  }
  async function saveItem(){
    if(busy||!input.trim())return;
    setBusy(true);setError('');
    try{
      setQuick(await saveQuickIntent(userId,kind==='priority'?'priority':'todo',input));
    }catch(e:any){setError(e?.message||'Could not save item.');}finally{setBusy(false);}
  }
  async function askCoach(){
    if(!selectedResource||coachBusy)return;
    setCoachBusy(true);setCoachReply(null);setError('');
    try{
      const {data,error:invokeError}=await supabase.functions.invoke('goal-coach',{body:{
        mode:'resource-fit',topic,contextKind:activeKind,resourceType:selectedResource.id,
        // Private goal/note wording is excluded unless explicitly checked.
        ...(includeWording&&activeSubject?{optInWording:cap(activeSubject,220)}:{}),
        ...(goalId?{goalId}:{}),
      }});
      if(invokeError||data?.error||!data?.reply?.why)throw new Error(data?.error||invokeError?.message||'Coach is unavailable.');
      setCoachReply({why:cap(data.reply.why,750),nextStep:cap(data.reply.nextStep||'',220),verify:cap(data.reply.verify||'',220)});
    }catch(e:any){setError(e?.message||'Coach is unavailable. Your resources are unchanged.');}
    finally{setCoachBusy(false);}
  }
  function askCircle(){
    if(!goalId)return;
    Alert.alert('Review a private help request','Circle is private. Choose the recipient and review exactly what will be shared before sending. Nothing is sent by opening Circle.',[
      {text:'Not now',style:'cancel'},
      {text:'Review in Circle',onPress:()=>router.push({pathname:'/circle',params:{shareGoalId:goalId,shareKind:'help'}})},
    ]);
  }
  const box={backgroundColor:'#15120E',borderColor:EDGE,borderWidth:1,borderRadius:13,padding:12} as const;
  const action={borderColor:'#9A7940',borderWidth:1,borderRadius:10,paddingVertical:11,paddingHorizontal:12} as const;
  const inputStyle={borderColor:EDGE,borderWidth:1,borderRadius:10,color:'#FFF2DF',padding:11,marginTop:7,fontSize:13} as const;
  return <View style={{marginTop:13,borderWidth:1,borderColor:EDGE,backgroundColor:'#100F0D',borderRadius:17,overflow:'hidden'}}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(v=>!v)}
      style={{paddingHorizontal:compact&&!open?11:15,paddingVertical:compact&&!open?8:15,minHeight:compact&&!open?44:undefined,flexDirection:'row',alignItems:'center',gap:9}}>
      <Ionicons name="compass-outline" color={GOLD} size={23}/>
      <View style={{flex:1,gap:compact&&!open?1:4}}>
        <Text style={{fontSize:12,fontWeight:'900',color:GOLD}}>WHAT CAN HELP?</Text>
        <Text numberOfLines={compact&&!open?1:undefined} style={{fontSize:compact&&!open?10:12,color:SOFT}}>{allowQuickEntry?'A priority, a to-do, or a useful connection':'People, places, knowledge, and opportunities for this Current Move'}</Text>
      </View>
      <Ionicons name={open?'chevron-up':'chevron-down'} color={GOLD} size={19}/>
    </Pressable>
    {open&&<View style={{paddingHorizontal:14,paddingBottom:17,gap:11}}>
      {allowQuickEntry&&<View style={box}>
        <Text style={{color:SOFT,fontWeight:'800',fontSize:13}}>What do you need or want to do?</Text>
        <TextInput value={input} onChangeText={setInput} style={inputStyle}
          placeholder="e.g., Find someone to learn guitar with" placeholderTextColor="#938673" maxLength={220}
          accessibilityLabel="A priority, to-do, or idea" multiline/>
        <View style={{flexDirection:'row',gap:7,marginTop:9,flexWrap:'wrap'}}>
          {KINDS.map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:kind===v}} onPress={()=>setKind(v)}
            style={{borderRadius:18,paddingHorizontal:11,paddingVertical:8,borderWidth:1,borderColor:kind===v?GOLD:EDGE,backgroundColor:kind===v?'#3A2B12':'transparent'}}>
            <Text style={{color:kind===v?'#F7D17D':MUTED,fontWeight:'800',fontSize:11}}>{v==='todo'?'TO-DO':v==='priority'?'PRIORITY':'JUST EXPLORING'}</Text>
          </Pressable>)}
        </View>
        {!!input.trim()&&kind!=='idea'&&<Pressable onPress={()=>void saveItem()} accessibilityRole="button" disabled={busy} style={{...action,marginTop:11}}>
          <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>SAVE THIS {kind==='priority'?'PRIORITY':'TO-DO'} · ON THIS DEVICE</Text>
        </Pressable>}
        {quick.filter(item=>!item.done).slice(0,5).map(item=><View key={item.id} style={{flexDirection:'row',alignItems:'center',gap:8,marginTop:11}}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Mark as done: ${item.text}`} onPress={()=>void changeQuickIntent(userId,item.id,true).then(setQuick).catch(()=>setError('Could not mark the item.'))}>
            <Ionicons name="square-outline" size={21} color={GOLD}/>
          </Pressable>
          <Pressable style={{flex:1}} onPress={()=>{setInput(item.text);setKind(item.kind)}} accessibilityRole="button">
            <Text style={{color:SOFT,fontSize:12}} numberOfLines={2}>{item.text}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove saved item" onPress={()=>void removeQuickIntent(userId,item.id).then(setQuick).catch(()=>setError('Could not remove item.'))}>
            <Ionicons name="close" size={16} color={MUTED}/>
          </Pressable>
        </View>)}
        <Text style={{color:MUTED,fontSize:10,marginTop:9}}>Quick items are saved only on this device, not synced or shared. Local device storage is not encrypted; avoid entering confidential information here. Marking one done does not earn progress or complete a goal.</Text>
      </View>}
      {(!allowQuickEntry||!!input.trim())&&<>
        <SpecificResources subject={activeSubject} contextKind={activeKind} goalId={goalId} userId={userId} onSaved={setSaved}/>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:showBroad}} onPress={()=>setShowBroad(v=>!v)} style={action}>
          <Text style={{color:GOLD,fontWeight:'900',fontSize:11,textAlign:'center'}}>{showBroad?'HIDE OTHER HELP TYPES':'EXPLORE OTHER WAYS TO GET HELP'}</Text>
        </Pressable>
        {showBroad&&<>
        <Text style={{color:GOLD,fontWeight:'900',fontSize:11,letterSpacing:1}}>RELEVANT WAYS TO GET HELP</Text>
        <Text style={{color:MUTED,fontSize:11,lineHeight:17}}>These are suggestions, not verified listings or available people. Choose what matters; explore more if needed.</Text>
        {suggestions.map((option,index)=><View key={option.id} style={{...box,borderColor:selected===option.id?GOLD:EDGE}}>
          <Pressable accessibilityRole="button" accessibilityState={{selected:selected===option.id}}
            onPress={()=>{setSelected(x=>x===option.id?null:option.id);setQuery('');setCoachReply(null);setIncludeWording(false)}}>
            <Text style={{color:'#F5D487',fontWeight:'900',fontSize:14}}>{index+1}. {option.title} {selected===option.id?'✓':''}</Text>
            <Text style={{color:SOFT,fontSize:12,lineHeight:19,marginTop:5}}>{option.why}</Text>
            <Text style={{color:MUTED,fontSize:11,lineHeight:16,marginTop:6}}>Check: {option.verify}</Text>
          </Pressable>
          {selected===option.id&&<View style={{marginTop:12,borderTopColor:EDGE,borderTopWidth:1,paddingTop:9,gap:10}}>
            <Text style={{color:MUTED,fontSize:11}}>Suggested search (editable). Sent to the search provider only if you tap Open.</Text>
            <TextInput value={query} onChangeText={setQuery} style={inputStyle} placeholder={option.query} placeholderTextColor="#A69A87" maxLength={180}
              accessibilityLabel="Edit external search terms" />
            <Pressable accessibilityRole="button" onPress={()=>void openDirectory()} style={{backgroundColor:GOLD,borderRadius:10,padding:12}}>
              <Text style={{fontSize:11,fontWeight:'900',color:'#17110A',textAlign:'center'}}>{option.channel==='justserve'?'OPEN JUSTSERVE DIRECTORY ↗':'SEARCH EXTERNALLY ↗'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={()=>void saveSearch()} disabled={!userId||busy} style={action}>
              <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>SAVE THIS RESOURCE SEARCH</Text>
            </Pressable>
            <Pressable accessibilityRole="checkbox" accessibilityState={{checked:includeWording}} onPress={()=>setIncludeWording(v=>!v)}
              style={{flexDirection:'row',alignItems:'center',gap:7}}>
              <Ionicons name={includeWording?'checkbox':'square-outline'} color={GOLD} size={20}/>
              <Text style={{color:MUTED,fontSize:11,flex:1}}>Include my exact task wording in this Coach request (optional)</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={()=>void askCoach()} disabled={coachBusy||!userId} style={action}>
              <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>{coachBusy?'COACH IS COMPARING...':'ASK COACH WHY THIS MAY FIT'}</Text>
            </Pressable>
            {coachBusy&&<ActivityIndicator color={GOLD}/>}
            {coachReply&&<View style={{backgroundColor:'#242016',borderRadius:10,padding:11,gap:5}}>
              <Text style={{color:GOLD,fontWeight:'900',fontSize:11}}>COACH · CONSIDER THIS</Text>
              <Text style={{color:SOFT,fontSize:13,lineHeight:19}}>{coachReply.why}</Text>
              {!!coachReply.nextStep&&<Text style={{color:SOFT,fontSize:12}}>Possible step: {coachReply.nextStep}</Text>}
              {!!coachReply.verify&&<Text style={{color:MUTED,fontSize:11}}>Before choosing: {coachReply.verify}</Text>}
            </View>}
            {!!goalId&&<Pressable accessibilityRole="button" onPress={askCircle} style={action}>
              <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>ASK MY CIRCLE · REVIEW FIRST</Text>
            </Pressable>}
          </View>}
        </View>)}
        <Pressable accessibilityRole="button" onPress={()=>setShowMore(v=>!v)} style={{padding:9,alignItems:'center'}}>
          <Text style={{color:GOLD,fontSize:11,fontWeight:'900'}}>{showMore?'SHOW FEWER OPTIONS':'SEE ALL TYPES OF HELP'}</Text>
        </Pressable>
        </>}
      </>}
      <Pressable accessibilityRole="button" accessibilityState={{expanded:showLink}} onPress={()=>setShowLink(v=>!v)} style={action}>
        <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>+ SAVE A RESOURCE OR CONTACT LINK</Text>
      </Pressable>
      {showLink&&<View style={box}>
        <Text style={{color:SOFT,fontSize:12,fontWeight:'800'}}>Save a resource you've found</Text>
        <TextInput style={inputStyle} value={linkName} onChangeText={setLinkName} placeholder="Name of organization, guide, or person" placeholderTextColor={MUTED} maxLength={100}/>
        <TextInput style={inputStyle} value={linkUrl} onChangeText={setLinkUrl} placeholder="https://..." placeholderTextColor={MUTED} autoCapitalize="none" autoCorrect={false} maxLength={1600}/>
        <Pressable accessibilityRole="button" onPress={()=>void saveActualLink()} disabled={busy||!userId} style={{...action,marginTop:10}}><Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>SAVE LINK</Text></Pressable>
        <Text style={{color:MUTED,fontSize:10,marginTop:8}}>Saving a link does not confirm its accuracy, ownership, credentials or availability.</Text>
      </View>}
      {saved.length>0&&<View style={box}>
        <Text style={{color:GOLD,fontSize:11,fontWeight:'900'}}>SAVED RESOURCES · {saved.length}</Text>
        {saved.slice(0,12).map(entry=><View key={entry.id} style={{flexDirection:'row',alignItems:'center',gap:9,borderTopWidth:1,borderTopColor:EDGE,marginTop:9,paddingTop:9}}>
          <Pressable accessibilityRole="link" style={{flex:1}} onPress={()=>void Linking.openURL(entry.url).catch(()=>Alert.alert('Cannot open resource','Please check the saved link.'))}>
            <Text style={{color:SOFT,fontSize:12,fontWeight:'700'}} numberOfLines={2}>{entry.title} ↗</Text>
            <Text style={{color:MUTED,fontSize:10}}>{entry.source==='directory-search'?'Saved directory search':entry.source==='curated'?'Saved reference link':entry.source==='web-result'?'Saved web result · verify details':'User-saved link'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${entry.title}`} onPress={()=>void removeBookmark(userId,entry.id).then(setSaved).catch(()=>setError('Could not remove resource.'))}>
            <Ionicons name="close-circle-outline" size={19} color={MUTED}/>
          </Pressable>
        </View>)}
        <Text style={{color:MUTED,fontSize:10,marginTop:9}}>Saved only to this account on this device; not cloud-synced or visible to Circle. Nothing is contacted or booked.</Text>
      </View>}
      {!!error&&<Text style={{color:'#FFC0AC',fontSize:12}}>{error}</Text>}
      <Text style={{color:MUTED,fontSize:10,lineHeight:16}}>Coach explains options, but cannot verify live listings. External searches open only when you choose. Experts and peer groups are search ideas—not verified GOAL’D IN members.</Text>
      {allowQuickEntry&&<Pressable accessibilityRole="button" onPress={()=>router.push('/plus-preview' as any)} style={{paddingVertical:8}}><Text style={{color:GOLD,fontSize:11,textAlign:'center'}}>FREE & PLUS · WHAT COULD COME NEXT ↗</Text></Pressable>}
    </View>}
  </View>;
}
