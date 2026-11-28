import {useEffect,useRef,useState} from 'react';
import {Alert,Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {supabase} from '@/lib/supabase';
import {KeyboardModalBody,DoneTyping} from '@/components/KeyboardModalBody';

type Experience = {
  title:string;
  body:string;
  detail:string;
};

type Person = {
  id:string;
  name:string;
};

type PathGroup = {
  id:string;
  name:string;
  members:string[];
};

function Button({title,onPress,disabled=false}:{
  title:string;
  onPress:()=>void;
  disabled?:boolean;
}){
  return <Pressable
    accessibilityRole="button"
    disabled={disabled}
    onPress={onPress}
    style={[s.button,disabled&&{opacity:.4}]}>
    <Text style={s.gold}>{title}</Text>
  </Pressable>;
}

export function ShareExperienceButton({experience}:{
  experience:Experience;
}){
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const [people,setPeople]=useState<Person[]>([]);
  const [groups,setGroups]=useState<PathGroup[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [draft,setDraft]=useState(experience);
  const owner=useRef('');
  const lock=useRef(false);
  const generation=useRef(0);

  useEffect(()=>{
    const {data:{subscription}}=
      supabase.auth.onAuthStateChange((_event,session)=>{
        if(owner.current && session?.user.id!==owner.current){
          generation.current++;
          owner.current='';
          setOpen(false);
          setSelected([]);
          setPeople([]);
          setGroups([]);
          setReady(false);
        }
      });
    return ()=>{
      generation.current++;
      subscription.unsubscribe();
    };
  },[]);

  async function begin(){
    if(lock.current)return;
    lock.current=true;
    const attempt=++generation.current;
    setBusy(true);
    setReady(false);
    setSelected([]);
    setPeople([]);
    setGroups([]);
    setDraft({...experience});
    setOpen(true);

    try{
      const auth=await supabase.auth.getUser();
      const user=auth.data.user;
      if(!user)throw Error('Sign in to share.');
      if(attempt!==generation.current)return;
      owner.current=user.id;

      const [inner,network,team]=await Promise.all([
        supabase.rpc('circle_members'),
        supabase.rpc('network_members'),
        supabase.rpc('my_goal_team')
      ]);

      if(inner.error||network.error)
        throw Error('Could not load your connections.');

      const map=new Map<string,Person>();

      for(const p of [
        ...(inner.data||[]),
        ...(network.data||[])
      ]){
        if(p.status==='accepted'&&p.member_id!==user.id){
          map.set(p.member_id,{
            id:p.member_id,
            name:p.display_name||'Connection'
          });
        }
      }

      const paths=new Map<string,PathGroup>();

      for(const t of team.data||[]){
        if(t.status!=='accepted'||t.incoming||
           !map.has(t.person_id))continue;

        const group: PathGroup=paths.get(t.goal_id)||{
          id:t.goal_id,
          name:t.goal_title,
          members:[]
        };

        if(!group.members.includes(t.person_id))
          group.members.push(t.person_id);

        paths.set(t.goal_id,group);
      }

      const current=await supabase.auth.getUser();

      if(attempt!==generation.current||
         current.data.user?.id!==user.id)return;

      setPeople(Array.from(map.values()));
      setGroups(Array.from(paths.values()));
      setReady(true);

    }catch(e){
      if(attempt===generation.current)
        Alert.alert('Could not share',
          e instanceof Error?e.message:'Try again.');
    }finally{
      lock.current=false;
      setBusy(false);
    }
  }

  function selectGroup(group:PathGroup){
    const next=Array.from(new Set([
      ...selected,...group.members
    ]));

    if(next.length>10){
      Alert.alert('Choose up to 10 people');
      return;
    }
    setSelected(next);
  }

  function toggle(id:string){
    if(selected.includes(id)){
      setSelected(selected.filter(x=>x!==id));
    }else if(selected.length<10){
      setSelected([...selected,id]);
    }else{
      Alert.alert('Choose up to 10 people');
    }
  }

  async function send(){
    if(lock.current||!ready||!selected.length)return;

    const payload={
      title:draft.title.trim(),
      body:draft.body.trim(),
      detail:draft.detail.trim()
    };

    if(!payload.title||payload.title.length>180||
       payload.body.length>2000||
       payload.detail.length>16000){
      Alert.alert('Review your experience',
        'Shorten the title or instructions before sharing.');
      return;
    }

    lock.current=true;
    setBusy(true);
    const attempt=generation.current;

    try{
      const auth=await supabase.auth.getUser();

      if(!auth.data.user||
         auth.data.user.id!==owner.current||
         attempt!==generation.current)
        throw Error('Account changed. Reopen sharing.');

      const {data,error}=await supabase.rpc(
        'share_circle_experience',{
          p_recipients:selected,
          p_title:payload.title,
          p_body:payload.body,
          p_detail:payload.detail
        });

      if(error)throw error;

      if(attempt===generation.current){
        setOpen(false);
        setSelected([]);
        Alert.alert('Experience shared',
          `Sent to ${data} connection(s).`);
      }
    }catch(e){
      if(attempt===generation.current)
        Alert.alert('Could not share',
          (e as {message?:string})?.message||'Try again.');
    }finally{
      lock.current=false;
      setBusy(false);
    }
  }

  return <>
    <Button title="SHARE WITH MY PEOPLE"
      disabled={busy}
      onPress={()=>void begin()}/>

    <Modal visible={open}
      animationType="fade"
      onRequestClose={()=>{if(!busy)setOpen(false);}}>

      <KeyboardModalBody>
        <View style={s.page}>
          <ScrollView keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.content}>

            <Text style={s.heading}>SHARE AN EXPERIENCE</Text>
            <Text style={s.copy}>
              Review these details. Remove anything personal
              before sharing with your people.
            </Text>

            <Text style={s.gold}>TITLE</Text>
            <TextInput style={s.input}
              value={draft.title}
              maxLength={180}
              onChangeText={title=>setDraft(d=>({...d,title}))}/>

            <Text style={s.gold}>DESCRIPTION</Text>
            <TextInput style={s.input}
              multiline
              maxLength={2000}
              value={draft.body}
              onChangeText={body=>setDraft(d=>({...d,body}))}/>

            <Text style={s.gold}>DETAILS AND INSTRUCTIONS</Text>
            <TextInput style={[s.input,{minHeight:100}]}
              multiline
              maxLength={16000}
              value={draft.detail}
              onChangeText={detail=>setDraft(d=>({...d,detail}))}/>

            <DoneTyping/>

            <Text style={s.heading}>YOUR PATH CIRCLES</Text>
            {groups.map(group=>
              <Button key={group.id}
                title={`${group.name} (${group.members.length})`}
                disabled={busy}
                onPress={()=>selectGroup(group)}/>
            )}

            <Text style={s.heading}>YOUR PEOPLE</Text>

            {!ready&&<Text style={s.copy}>
              {busy?'Loading connections...':'Connections unavailable.'}
            </Text>}

            {ready&&!people.length&&<Text style={s.copy}>
              Connect with someone in Circle first.
            </Text>}

            {people.map(person=>
              <Pressable key={person.id}
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked:selected.includes(person.id)
                }}
                disabled={busy}
                style={s.button}
                onPress={()=>toggle(person.id)}>
                <Text style={s.gold}>
                  {selected.includes(person.id)?'✓':'○'} {person.name}
                </Text>
              </Pressable>
            )}

            <Button title={busy?'PLEASE WAIT':
              `SHARE WITH ${selected.length} PEOPLE`}
              disabled={busy||!ready||!selected.length}
              onPress={()=>void send()}/>

            <Button title="CANCEL"
              disabled={busy}
              onPress={()=>setOpen(false)}/>

            <Text style={s.copy}>
              Each person receives a private conversation.
              No goal or participation is created automatically.
            </Text>

          </ScrollView>
        </View>
      </KeyboardModalBody>
    </Modal>
  </>;
}

export function SharedExperienceCard({requestId,ownerId}:{
  requestId:string;
  ownerId:string;
}){
  const [item,setItem]=useState<Experience|null>(null);
  const [busy,setBusy]=useState(false);
  const generation=useRef(0);
  const lock=useRef(false);

  useEffect(()=>{
    setItem(null);
    const {data:{subscription}}=
      supabase.auth.onAuthStateChange((_event,session)=>{
        if(session?.user.id!==ownerId){
          generation.current++;
          setItem(null);
        }
      });
    return ()=>{
      generation.current++;
      subscription.unsubscribe();
    };
  },[requestId,ownerId]);

  async function read(){
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    const attempt=generation.current;
    try{
      const auth=await supabase.auth.getUser();
      if(!ownerId||auth.data.user?.id!==ownerId)
        throw Error('Sign in again.');

      const {data,error}=await supabase.rpc(
        'read_circle_experience',{
          p_request:requestId
        });

      if(error)throw error;
      if(attempt!==generation.current)return;

      if(!data||typeof data.title!=='string'||
         typeof data.body!=='string'||
         typeof data.detail!=='string')
        throw Error('Experience unavailable.');

      setItem({
        title:data.title,
        body:data.body,
        detail:data.detail
      });
    }catch(e){
      if(attempt===generation.current)
        Alert.alert('Could not open',
          (e as {message?:string})?.message||'Try again.');
    }finally{
      lock.current=false;
      setBusy(false);
    }
  }

  return <View style={s.card}>
    <Text style={s.gold}>SHARED EXPERIENCE</Text>
    {item?<>
      <Text style={s.heading}>{item.title}</Text>
      <Text style={s.copy}>{item.body}</Text>
      <Text style={s.copy}>{item.detail}</Text>
      <Button title="CLOSE EXPERIENCE"
        onPress={()=>setItem(null)}/>
    </>:<Button title={busy?'OPENING...':'VIEW EXPERIENCE'}
      disabled={busy}
      onPress={()=>void read()}/>}
  </View>;
}

const s=StyleSheet.create({
  page:{flex:1,backgroundColor:'#080808',paddingTop:40},
  content:{padding:20,gap:12,paddingBottom:60},
  heading:{color:'#FFE08A',fontSize:18,fontWeight:'800'},
  gold:{color:'#E8B93A',fontWeight:'800',fontSize:13},
  copy:{color:'#DDD5C6',fontSize:14,lineHeight:21},
  input:{
    color:'#FFFFFF',borderWidth:1,borderColor:'#806735',
    borderRadius:10,padding:12,backgroundColor:'#211D15'
  },
  button:{
    borderWidth:1,borderColor:'#A58443',borderRadius:10,
    padding:12,minHeight:44,justifyContent:'center',
    marginVertical:3
  },
  card:{
    borderWidth:1,borderColor:'#806735',borderRadius:12,
    padding:12,backgroundColor:'#211D15',gap:9
  }
});