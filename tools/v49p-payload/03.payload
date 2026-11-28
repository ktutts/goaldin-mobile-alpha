import {useEffect,useRef,useState} from 'react';
import {Alert,Pressable,Share,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from '@/lib/supabase';
import {discoveryCollectionKey,discoveryId,invitationText,markExperienced,parseCollection,saveDiscovery,type DiscoverySnapshot,type SavedDiscovery} from '@/lib/discoveryCollection';
const gold='#E8B93A';
export default function DiscoveryTogether({idea}:{idea:DiscoverySnapshot|null}){
 const [owner,setOwner]=useState<string|null>(null),[rows,setRows]=useState<SavedDiscovery[]>([]),[ready,setReady]=useState(false),[open,setOpen]=useState(false),[experiencedOnly,setExperiencedOnly]=useState(false),[busy,setBusy]=useState(false),[issue,setIssue]=useState('');
 const lock=useRef(false),ownerRef=useRef<string|null>(null),generation=useRef(0);
 useEffect(()=>{
  let alive=true;
  function load(id:string|null){
   if(!alive)return; const token=++generation.current; ownerRef.current=id;setOwner(id);setRows([]);setReady(false);setIssue('');setOpen(false);
   if(!id)return;
   // Do not overwrite a failed/corrupt read with an empty collection.
   void AsyncStorage.getItem(discoveryCollectionKey(id)).then(parseCollection).then(value=>{if(alive&&generation.current===token){setRows(value);setReady(true);}}).catch(()=>{if(alive&&generation.current===token)setIssue('Could not load My Discoveries. Reopen this screen to retry.');});
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{const id=session?.user.id??null;if(id!==ownerRef.current||_event==='INITIAL_SESSION')load(id);});
  return()=>{alive=false;generation.current++;subscription.unsubscribe();ownerRef.current=null;};
 },[]);
 async function change(action:(old:SavedDiscovery[])=>SavedDiscovery[]){
  if(!owner||!ready||lock.current)return;
  lock.current=true;setBusy(true);const token=generation.current;
  try{const {data:{user}}=await supabase.auth.getUser();if(user?.id!==owner||ownerRef.current!==owner)throw Error('Sign in again.');
   const key=discoveryCollectionKey(owner);const next=action(parseCollection(await AsyncStorage.getItem(key)));
   if(ownerRef.current!==owner)throw Error('Account changed.');await AsyncStorage.setItem(key,JSON.stringify(next));if(generation.current===token)setRows(next);
  }catch(e){Alert.alert('Could not save',e instanceof Error?e.message:'Try again.');}finally{lock.current=false;setBusy(false);}
 }
 function complete(item:DiscoverySnapshot){Alert.alert('Did you experience this?','Only record an experience you actually tried. This saves a private memory, not a new Win or Level point.',[{text:'Not yet',style:'cancel'},{text:'I did it',onPress:()=>void change(old=>markExperienced(old,item,new Date().toISOString()))}]);}
 function remove(item:SavedDiscovery){Alert.alert('Remove from My Discoveries?',item.title,[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void change(old=>old.filter(r=>r.id!==item.id))}]);}
 function invite(item:DiscoverySnapshot){
  if(lock.current)return;
  Alert.alert('Invite someone',`Share this title: “${item.title}”. No private Coach notes, goals or health readings are attached.`,[{text:'Cancel',style:'cancel'},{text:'Share',onPress:()=>void send(item,false)},{text:'Share + Circle code',onPress:()=>void send(item,true)}]);
 }
 async function send(item:DiscoverySnapshot,withCode:boolean){
  if(lock.current)return;lock.current=true;setBusy(true);
  try{let code:string|undefined;
   if(withCode){const {data:{user}}=await supabase.auth.getUser();if(!user||user.id!==ownerRef.current)throw Error('Sign in to include your Circle code.');const {data,error}=await supabase.from('profiles').select('invite_code').eq('id',user.id).maybeSingle();if(error||!data?.invite_code)throw Error('Open Circle and refresh your invite code first, or share without a code.');if(ownerRef.current!==user.id)throw Error('Account changed.');code=String(data.invite_code);}
   await Share.share({message:invitationText(item.title,code)});
  }catch(e){Alert.alert('Could not share',e instanceof Error?e.message:'Try again.');}finally{lock.current=false;setBusy(false);}
 }
 const current=idea?rows.find(r=>r.id===discoveryId(idea)):undefined;
 const visible=experiencedOnly?rows.filter(r=>r.experiencedAt):rows;
 return <View style={s.wrap}>
  {!!idea&&<View style={s.row}>
   <Pressable accessibilityRole="button" disabled={busy} style={s.action} onPress={()=>invite(idea)}><Ionicons name="people-outline" size={18} color={gold}/><Text style={s.label}>INVITE SOMEONE</Text></Pressable>
   <Pressable accessibilityRole="button" disabled={!ready||busy||!!current} style={[s.action,(!ready||busy)&&s.dim]} onPress={()=>void change(old=>saveDiscovery(old,idea,new Date().toISOString()))}><Ionicons name={current?'bookmark':'bookmark-outline'} size={18} color={gold}/><Text style={s.label}>{current?'SAVED ✓':'SAVE FOR LATER'}</Text></Pressable>
  </View>}
  {!!idea&&!current?.experiencedAt&&<Pressable accessibilityRole="button" disabled={!ready||busy} onPress={()=>complete(idea)} style={s.small}><Text style={s.label}>I EXPERIENCED THIS →</Text></Pressable>}
  {!!current?.experiencedAt&&<Text style={s.copy}>Experience recorded in My Discoveries.</Text>}
  {!!issue&&<Text style={s.copy}>{issue}</Text>}
  <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(v=>!v)} style={s.collection}><Ionicons name="albums-outline" size={19} color={gold}/><Text style={[s.label,{flex:1}]}>MY DISCOVERIES{rows.length?` · ${rows.length}`:''}</Text><Ionicons name={open?'chevron-up':'chevron-down'} size={18} color={gold}/></Pressable>
  {open&&<View style={s.list}><Text style={s.copy}>Private on this device. Save ideas for later and record experiences you've actually tried.</Text>
   <View style={s.row}><Pressable style={[s.action,!experiencedOnly&&s.selected]} onPress={()=>setExperiencedOnly(false)}><Text style={s.label}>ALL</Text></Pressable><Pressable style={[s.action,experiencedOnly&&s.selected]} onPress={()=>setExperiencedOnly(true)}><Text style={s.label}>EXPERIENCED</Text></Pressable></View>
   {!owner?<Text style={s.copy}>Sign in to save your Discoveries.</Text>:!ready?<Text style={s.copy}>{issue||'Loading…'}</Text>:!visible.length?<Text style={s.copy}>Nothing here yet. Your next experience awaits.</Text>:visible.map(item=><View key={item.id} style={s.item}><Text style={s.title}>{item.title}</Text><Text style={s.copy}>{item.body}</Text><Text style={s.copy}>{item.detail}</Text><Text style={s.label}>{item.experiencedAt?'EXPERIENCED · '+new Date(item.experiencedAt).toLocaleDateString():'SAVED FOR LATER'}</Text><View style={s.row}><Pressable disabled={busy} style={s.action} onPress={()=>invite(item)}><Text style={s.label}>INVITE</Text></Pressable>{!item.experiencedAt&&<Pressable disabled={busy} style={s.action} onPress={()=>complete(item)}><Text style={s.label}>I DID IT</Text></Pressable>}<Pressable disabled={busy} style={s.action} onPress={()=>remove(item)}><Text style={s.label}>REMOVE</Text></Pressable></View></View>)}
  </View>}
 </View>;
}
const s=StyleSheet.create({wrap:{marginTop:14,gap:8},row:{flexDirection:'row',flexWrap:'wrap',gap:7},action:{flexGrow:1,flexDirection:'row',gap:5,alignItems:'center',justifyContent:'center',minHeight:44,paddingHorizontal:8,borderWidth:1,borderColor:'#806735',borderRadius:11},dim:{opacity:.5},label:{color:gold,fontWeight:'800',fontSize:11},small:{alignSelf:'flex-start',minHeight:44,justifyContent:'center'},collection:{flexDirection:'row',alignItems:'center',gap:8,minHeight:46,paddingHorizontal:10,borderWidth:1,borderColor:'#806735',borderRadius:12},list:{gap:10},item:{padding:12,gap:7,backgroundColor:'#1C1913',borderRadius:10},title:{color:'#F6F2E8',fontWeight:'800',fontSize:16},copy:{color:'#C9C1B4',fontSize:13,lineHeight:19},selected:{backgroundColor:'#302516'}});
