import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import CircleAvatar from '@/components/CircleAvatar';

const GOLD = '#E7BA55', TEXT = '#F6F2E8', DIM = '#B3ADA1';
type Person = { id: string; name: string };
type Gathering = { id: string; owner_id: string; title: string; description: string; starts_at: string | null; location_hint: string; status: string; my_status: string; owner_name: string; member_count: number };
const CATEGORIES = ['Run / Move', 'Build / Fix', 'Cook / Share', 'Garden / Outdoors', 'Serve Others', 'Learn / Create', 'Something Else'];
export default function CircleGatherings({ people }: { people: Person[] }) {
  const [items, setItems] = useState<Gathering[]>([]);
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(true);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [when, setWhen] = useState('');
  const [where, setWhere] = useState('');
  const [invitees, setInvitees] = useState<string[]>([]);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('circle_gatherings');
    if (error) { setAvailable(false); return; }
    setAvailable(true);
    setItems((data || []) as Gathering[]);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function act(fn: () => PromiseLike<{ error: any }>, success: string) {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await fn();
      if (result.error) throw result.error;
      await load();
      Alert.alert("GOAL'D IN", success);
      return true;
    }
    catch (e: any) {
      Alert.alert('Could not complete', e?.message || 'Try again.');
      return false;
    }
    finally { setBusy(false); }
  }
  async function create() {
    if (!title.trim() || invitees.length === 0) { Alert.alert('Choose a purpose and people', 'Add a title and invite at least one accepted connection.'); return; }
    let date: string | null = null;
    if (when.trim()) {
      const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(when.trim());
      if (!match) { Alert.alert('Check the date', 'Use YYYY-MM-DD HH:MM in your local time, or leave blank to decide together.'); return; }
      const local = new Date(+match[1], +match[2]-1, +match[3], +match[4], +match[5]);
      if (local.getFullYear() !== +match[1] || local.getMonth() !== +match[2]-1 || local.getDate() !== +match[3] || local.getHours() !== +match[4] || local.getMinutes() !== +match[5] || local.getTime() < Date.now()) {
        Alert.alert('Check the date', 'Choose a valid future local date and time.'); return;
      }
      date = local.toISOString();
    }
    const sent = await act(() => supabase.rpc('create_circle_gathering', {
      p_title: title.trim(), p_description: `${category}: ${description.trim()}`.slice(0, 600),
      p_starts_at: date, p_location_hint: where.trim(), p_invitees: invitees,
    }), 'Invitations sent. Everyone chooses whether to join.');
    if (!sent) return;
    setTitle(''); setDescription(''); setWhen(''); setWhere(''); setInvitees([]); setCreating(false);
  }
  return <View style={s.wrap}>
    <View style={s.heading}><View style={{ flex: 1 }}><Text style={s.kicker}>MAKE SOMETHING HAPPEN</Text><Text style={s.title}>Better in real life.</Text><Text style={s.muted}>Start something worth showing up for. Invite people you trust; everyone chooses whether to join.</Text></View><Ionicons name="heart-circle-outline" size={30} color={GOLD}/></View>
    {!available ? <Text style={s.muted}>Shared activities will appear here after the Circle of Strength SQL upgrade is installed. Your existing Circle still works.</Text> : <>
      {items.filter(x=>x.my_status==='invited').map(x=><View key={x.id} style={[s.card,{borderColor:GOLD}]}>
        <Text style={s.kicker}>YOU'RE INVITED · {x.owner_name}</Text><Text style={s.itemTitle}>{x.title}</Text>
        {!!x.description && <Text style={s.muted}>{x.description}</Text>}
        <Text style={s.detail}>{x.starts_at ? new Date(x.starts_at).toLocaleString() : 'Time to be decided together'}{x.location_hint ? ` · ${x.location_hint}` : ''}</Text>
        <View style={s.actions}><Pressable style={s.primary} disabled={busy} onPress={()=>void act(()=>supabase.rpc('respond_circle_gathering',{p_gathering:x.id,p_accept:true}),'You joined. Make a plan to show up!')}><Text style={s.primaryText}>I'M IN</Text></Pressable><Pressable style={s.secondary} disabled={busy} onPress={()=>void act(()=>supabase.rpc('respond_circle_gathering',{p_gathering:x.id,p_accept:false}),'Invitation declined.')}><Text style={s.secondaryText}>NOT THIS TIME</Text></Pressable></View>
      </View>)}
      {items.filter(x=>x.my_status!=='invited').map(x=><View key={x.id} style={s.card}>
        <Text style={s.kicker}>{x.my_status === 'owner' ? 'YOU STARTED THIS' : `WITH ${x.owner_name.toUpperCase()}`} · {x.member_count} JOINED</Text>
        <Text style={s.itemTitle}>{x.title}</Text>{!!x.description && <Text style={s.muted}>{x.description}</Text>}
        <Text style={s.detail}>{x.starts_at ? new Date(x.starts_at).toLocaleString() : 'Plan the time together'}{x.location_hint ? ` · ${x.location_hint}` : ''}</Text>
        <Text style={s.muted}>Only invited people can see this activity. Coordinate details directly with your group.</Text>
        {x.my_status==='owner' ? <Pressable onPress={()=>Alert.alert('Close this activity?', 'This will close the invitation for everyone.',[{text:'Keep',style:'cancel'},{text:'CLOSE',style:'destructive',onPress:()=>void act(()=>supabase.rpc('close_circle_gathering',{p_gathering:x.id}),'Activity closed.')}])}><Text style={s.link}>CLOSE ACTIVITY</Text></Pressable> : <Pressable onPress={()=>Alert.alert('Leave this activity?', 'You will no longer see it in your Circle.',[{text:'Stay',style:'cancel'},{text:'LEAVE',style:'destructive',onPress:()=>void act(()=>supabase.rpc('leave_circle_gathering',{p_gathering:x.id}),'You left the activity.')}])}><Text style={s.link}>LEAVE ACTIVITY</Text></Pressable>}
      </View>)}
      {items.length===0 && <View style={s.empty}><Ionicons name="sunny-outline" size={32} color={GOLD}/><Text style={s.itemTitle}>Something good can start with you.</Text><Text style={s.muted}>A walk, a workout, helping a neighbor, a garden day, or something entirely your own.</Text></View>}
      <Pressable style={s.primary} onPress={()=>setCreating(v=>!v)}><Ionicons name={creating?'close':'add-circle-outline'} size={19} color="#101010"/><Text style={s.primaryText}>{creating?'CLOSE':'START SOMETHING TOGETHER'}</Text></Pressable>
      {creating && <View style={s.card}>
        <Text style={s.kicker}>WHAT WOULD YOU LIKE TO DO?</Text><TextInput style={s.input} placeholder="e.g. Saturday morning trail run" placeholderTextColor="#81796C" maxLength={100} value={title} onChangeText={setTitle}/>
        <View style={s.chips}>{CATEGORIES.map(c=><Pressable key={c} onPress={()=>setCategory(c)} style={[s.chip,category===c&&s.chipOn]}><Text style={[s.chipText,category===c&&{color:'#090909'}]}>{c}</Text></Pressable>)}</View>
        <TextInput style={[s.input,{minHeight:65}]} multiline placeholder="What's the plan? What help would make a difference?" placeholderTextColor="#81796C" maxLength={480} value={description} onChangeText={setDescription}/>
        <Text style={s.kicker}>WHEN · OPTIONAL</Text><TextInput style={s.input} placeholder="YYYY-MM-DD HH:MM (local time)" placeholderTextColor="#81796C" value={when} onChangeText={setWhen}/>
        <Text style={s.kicker}>MEETING PLACE · OPTIONAL</Text><TextInput style={s.input} placeholder="General area or decide privately later" placeholderTextColor="#81796C" maxLength={120} value={where} onChangeText={setWhere}/>
        <Text style={s.kicker}>INVITE YOUR PEOPLE</Text><Text style={s.muted}>Select accepted connections. Nobody else sees this plan.</Text>
        {people.length===0 ? <Text style={s.muted}>Connect with someone in your Inner 5 or Network first.</Text> : people.map(p=><Pressable key={p.id} style={s.person} onPress={()=>setInvitees(ids=>ids.includes(p.id)?ids.filter(id=>id!==p.id):[...ids,p.id])}><CircleAvatar memberId={p.id} name={p.name} size={38}/><Text style={[s.itemTitle,{flex:1,fontSize:14}]}>{p.name}</Text><Ionicons name={invitees.includes(p.id)?'checkbox':'square-outline'} size={23} color={GOLD}/></Pressable>)}
        <Text style={s.muted}>Invitation only. No private goal, WHY, health, or reflection data is shared.</Text>
        <Pressable disabled={busy || !title.trim() || invitees.length===0} style={[s.primary,(busy||!title.trim()||invitees.length===0)&&{opacity:.4}]} onPress={()=>Alert.alert('Send invitations?',`${invitees.length} person(s) will be invited to “${title.trim()}”. They must accept.`,[{text:'Cancel',style:'cancel'},{text:'SEND',onPress:()=>void create()}])}><Text style={s.primaryText}>INVITE {invitees.length} PEOPLE</Text></Pressable>
      </View>}
    </>}
  </View>;
}
const s=StyleSheet.create({wrap:{marginTop:18,marginBottom:10},heading:{flexDirection:'row',gap:10,alignItems:'flex-start',marginBottom:12},kicker:{color:GOLD,fontSize:10,fontWeight:'900',letterSpacing:1.2,marginBottom:7},title:{color:TEXT,fontSize:24,fontWeight:'900'},muted:{color:DIM,fontSize:12,lineHeight:19,marginTop:6},card:{backgroundColor:'#17140F',borderColor:'#55442B',borderWidth:1,borderRadius:18,padding:16,marginVertical:7,gap:6},itemTitle:{color:TEXT,fontSize:19,fontWeight:'800'},detail:{color:'#E1C88C',fontSize:12,marginTop:8},actions:{flexDirection:'row',gap:9,marginTop:10},primary:{backgroundColor:GOLD,borderRadius:12,padding:13,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,marginTop:10,flex:1},primaryText:{color:'#101010',fontSize:12,fontWeight:'900'},secondary:{borderWidth:1,borderColor:GOLD,borderRadius:12,padding:13,alignItems:'center',justifyContent:'center',marginTop:10,flex:1},secondaryText:{color:GOLD,fontSize:12,fontWeight:'900'},empty:{borderWidth:1,borderColor:'#4B3C25',borderRadius:18,padding:18,gap:7,marginVertical:10},input:{borderBottomWidth:1,borderColor:'#80673D',color:TEXT,paddingVertical:12,fontSize:14},chips:{flexDirection:'row',flexWrap:'wrap',gap:7,marginVertical:8},chip:{borderWidth:1,borderColor:'#64512E',borderRadius:20,paddingHorizontal:10,paddingVertical:8},chipOn:{backgroundColor:GOLD},chipText:{color:'#E5D4AE',fontSize:11,fontWeight:'700'},person:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:9,borderBottomWidth:1,borderBottomColor:'#3C3224'},link:{color:GOLD,fontSize:11,fontWeight:'800',marginTop:14}});
