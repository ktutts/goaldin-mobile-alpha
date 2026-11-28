import React, { useRef, useState } from 'react';
import { Alert, Animated, Modal, PanResponder, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import CircleAvatar from '@/components/CircleAvatar';
import Svg, { Defs, LinearGradient, Stop, Circle as SvgCircle } from 'react-native-svg';

const GOLD = '#FFE08A';
const SOFT = '#F7C64F';
type Person = { id: string; name: string; kind: 'Inner 5' | 'Network' };
type Goal = { id: string; title: string; updated_at?: string };
type Update = { id: string; person: string; goal: string; incoming: boolean; status: string; personId?: string };
type Thread = { id: string; personId: string; kind: string; body: string; createdAt: string; replies: { id: string; body: string; fromMe: boolean }[] }; 
function MetalRing({ size, stroke = 3, soft = false }: { size: number; stroke?: number; soft?: boolean }) {
  return <Svg pointerEvents="none" width={size} height={size} style={{position:'absolute'}} viewBox={`0 0 ${size} ${size}`}>
    <Defs><LinearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0" stopColor="#7B4B16"/><Stop offset="0.17" stopColor="#F2BC51"/>
      <Stop offset="0.33" stopColor="#FFF5C7"/><Stop offset="0.46" stopColor="#D99C2C"/>
      <Stop offset="0.65" stopColor="#FFF0A5"/><Stop offset="0.83" stopColor="#A46B20"/>
      <Stop offset="1" stopColor="#FFD87A"/>
    </LinearGradient></Defs>
    <SvgCircle cx={size/2} cy={size/2} r={(size-stroke)/2} fill="none" stroke="url(#metal)" strokeWidth={stroke} opacity={soft?.82:1}/>
  </Svg>;
}
type Props = {
  inner: Person[]; network: Person[]; goals: Goal[]; updates?: Update[];
  onInvite: (personId: string, goalId?: string) => void;
  discovery?: { id: string; title: string }[];
  onDiscoveryShare?: (personId: string, title: string) => void;
  onNetwork: () => void; onInner: () => void; onGathering: () => void;
  onAction?: (personId: string, kind: 'Ask' | 'Inspire' | 'Offer Help') => void; selfId?: string;
  onEditPhoto?: () => void; avatarBusy?: boolean; avatarRefreshKey?: number;
  threads?: Thread[]; onReply?: (requestId: string, body: string) => Promise<boolean>; onRefresh?: () => void;
};
/** The main Circle scrolls. Opening a focused, non-scrolling drag surface avoids
 * ScrollView stealing gestures and keeps both the item and recipients visible. */
type DragIntent = { kind: 'goal'; goal: Goal } | { kind: 'discovery'; title: string };
function DraggableCard({ title, icon, selected, onTap, onOpenDrag }: {
  title: string;
  icon: 'flag-outline' | 'trail-sign-outline' | 'sparkles-outline';
  selected: boolean;
  onTap: () => void;
  onOpenDrag: () => void;
}) {
  return <View style={[s.opportunityCard, s.draggableCard, selected && s.opportunitySelected]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Select ${title} to share`}
      accessibilityState={{ selected }} onPress={onTap} style={s.dragTapArea}>
      <Ionicons name={icon} size={19} color={GOLD}/>
      <Text style={s.opportunityText} numberOfLines={2}>{title}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open drag and drop for ${title}`}
      onPress={onOpenDrag} style={s.dragGrip}>
      <Ionicons name="hand-left-outline" size={19} color={GOLD}/>
      <Text style={s.dragGripText}>DRAG</Text>
    </Pressable>
  </View>;
}
function DragShareSheet({ item, people, onChoose, onClose }: {
  item: DragIntent;
  people: Person[];
  onChoose: (person: Person) => void;
  onClose: () => void;
}) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const size = Math.max(226, Math.min(screenWidth - 78, screenHeight * .38, 310));
  const mid = size / 2;
  const radius = size * .35;
  const positions = Array.from({length: 5}, (_, i) => {
    const a = (-90 + i * 72) * Math.PI / 180;
    return { x: mid + radius * Math.cos(a), y: mid + radius * Math.sin(a) };
  });
  const orbitRef = useRef<View>(null);
  const onChooseRef = useRef(onChoose);
  onChooseRef.current = onChoose;
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const peopleRef = useRef(people);
  peopleRef.current = people;
  const motion = useRef(new Animated.ValueXY()).current;
  const [tip, setTip] = useState('Hold the card and drag it onto a person, or tap their picture.');
  const [moving, setMoving] = useState(false);
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => setMoving(true),
    onPanResponderMove: (_, gesture) => {
      motion.setValue({ x: gesture.dx, y: gesture.dy });
    },
    onPanResponderRelease: (_, gesture) => {
      motion.setValue({ x: 0, y: 0 });
      setMoving(false);
      if (Math.hypot(gesture.dx, gesture.dy) < 14) {
        setTip('Drag upward onto a photo or tap the person directly.');
        return;
      }
      const x = gesture.moveX;
      const y = gesture.moveY;
      orbitRef.current?.measureInWindow((left, top) => {
        const distances = positionsRef.current.map(p => Math.hypot(x - left - p.x, y - top - p.y));
        const nearest = Math.min(...distances);
        const index = distances.indexOf(nearest);
        const person = peopleRef.current[index];
        if (nearest < 52 && person) {
          onChooseRef.current(person);
        } else {
          setTip('Release directly on a person’s circle. Or tap their picture.');
        }
      });
    },
    onPanResponderTerminate: () => {
      motion.setValue({ x: 0, y: 0 });
      setMoving(false);
    },
  })).current;
  const label = item.kind === 'goal' ? item.goal.title : item.title;
  return <Modal transparent animationType="fade" visible onRequestClose={onClose} statusBarTranslucent>
    <View style={s.dragBackdrop}>
      <View style={s.dragSheet}>
        <View style={s.dragSheetHeader}>
          <Text style={s.dragSheetTitle}>DRAG TO YOUR CIRCLE</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close drag and drop">
            <Ionicons name="close-circle-outline" color={GOLD} size={28}/>
          </Pressable>
        </View>
        <View ref={orbitRef} collapsable={false} style={[s.dragOrbit, {width:size, height:size}]}>
          <View pointerEvents="none" style={{position:'absolute',left:mid-radius-15,top:mid-radius-15}}>
            <MetalRing size={(radius+15)*2} stroke={2}/>
          </View>
          {positions.map((pos,i) => {
            const person = people[i];
            return <Pressable key={person?.id || `blank-${i}`} disabled={!person}
              accessibilityRole="button"
              accessibilityLabel={person ? `Share with ${person.name}` : 'Empty Inner 5 position'}
              style={[s.dragRecipient,{left:pos.x-32,top:pos.y-29}]}
              onPress={()=>person && onChoose(person)}>
              {person ? <CircleAvatar memberId={person.id} name={person.name} size={52}/>
                : <View style={s.dragEmpty}><Ionicons name="add" color="#997947" size={23}/></View>}
              <Text style={s.dragPersonName} numberOfLines={1}>{person?.name?.split(/[. ]/)[0] || 'Add'}</Text>
            </Pressable>;
          })}
          <View pointerEvents="none" style={[s.dragCenter,{left:mid-32,top:mid-32}]}>
            <Ionicons name="people" color={GOLD} size={26}/>
            <Text style={s.dragCenterText}>INNER 5</Text>
          </View>
        </View>
        <Text style={s.dragTip}>{tip}</Text>
        <Animated.View {...responder.panHandlers} style={[s.dragSource,moving&&s.dragSourceActive,
          {transform:motion.getTranslateTransform(),zIndex:20}]}>
          <Ionicons name={item.kind==='goal'?'flag-outline':'sparkles-outline'} color="#171006" size={21}/>
          <Text style={s.dragSourceText} numberOfLines={2}>{label}</Text>
          <Ionicons name="hand-left-outline" color="#171006" size={20}/>
        </Animated.View>
        <Text style={s.dragPrivacy}>You'll review the invitation or private message before sending. Nothing shares automatically.</Text>
        <Pressable onPress={onClose} style={s.dragCancel}><Text style={s.dragCancelText}>CANCEL</Text></Pressable>
      </View>
    </View>
  </Modal>;
}
export default function CircleOfStrengthHome({ inner, network, goals, onInvite, onNetwork, onInner, onGathering, onAction, updates = [], selfId = '', threads = [], onReply, onRefresh, discovery = [], onDiscoveryShare, onEditPhoto, avatarBusy = false, avatarRefreshKey = 0 }: Props) {
  const [discoveryDraft, setDiscoveryDraft] = useState('');
  const [discoveryToShare, setDiscoveryToShare] = useState('');
  const [dragTarget, setDragTarget] = useState<DragIntent | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [shareItem, setShareItem] = useState<Goal | null>(null);
  const [pathsOpen, setPathsOpen] = useState(false);
  const [selected, setSelected] = useState<Person | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string,string>>({});
  const [replyBusy, setReplyBusy] = useState(false);
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.max(230, Math.min(screenWidth - 86, 310));
  const center = width / 2;
  const radius = width * .355;
  const orbit = Array.from({length:5}, (_, i) => {
    const a = (-90 + i * 72) * Math.PI / 180;
    return {x: center + radius * Math.cos(a), y: center + radius * Math.sin(a)};
  });
  function chooseDiscovery(p: Person) {
    if (!onDiscoveryShare) return;
    onDiscoveryShare(p.id, discoveryToShare);
    setDiscoveryToShare('');
  }
  function completeDrag(person: Person) {
    const item = dragTarget;
    setDragTarget(null);
    setSelected(person);
    setPathsOpen(false);
    if (item?.kind === 'goal') {
      setShareItem(null);
      onInvite(person.id, item.goal.id);
    } else if (item?.kind === 'discovery') {
      setDiscoveryToShare('');
      if (onDiscoveryShare) onDiscoveryShare(person.id, item.title);
      else Alert.alert('Private sharing unavailable', 'Your private message service is not ready. Nothing was sent.');
    }
  }
  function select(p: Person) {
    setSelected(p); setPathsOpen(false);
    if (shareItem) { onInvite(p.id, shareItem.id); setShareItem(null); }
    else if (discoveryToShare) chooseDiscovery(p);

  }
  async function reply(id: string) {
    const body = (replyDrafts[id] || '').trim();
    if (!body || !onReply || replyBusy) return;
    setReplyBusy(true);
    try { if (await onReply(id, body)) setReplyDrafts(d => ({...d, [id]: ''})); }
    finally { setReplyBusy(false); }
  }
  function personAction(kind: 'Ask' | 'Inspire' | 'Offer Help') {
    if (!selected) return;
    if (onAction) {
      onAction(selected.id, kind);
      return;
    }
    Alert.alert('Choose a Path', 'Open a Path invitation to request advice, encouragement or collaboration. No message has been sent.');
    setPathsOpen(true);
  }
  return <View style={s.wrap}>
    {dragTarget && <DragShareSheet item={dragTarget} people={inner} onClose={()=>setDragTarget(null)} onChoose={completeDrag}/>}
    <View style={s.head}><Ionicons name="sparkles" size={16} color={GOLD}/><Text style={s.eyebrow}>CIRCLE OF STRENGTH</Text></View>
    <View style={[s.orbit, {width, height:width}]}>
      <View style={[s.ring, {left:center-radius-24,top:center-radius-24,width:(radius+24)*2,height:(radius+24)*2,borderRadius:radius+24}]}/>
<View pointerEvents="none" style={{ position: 'absolute', left: center - radius - 24, top: center - radius - 24 }}>
  <MetalRing size={(radius + 24) * 2} stroke={2} soft />
</View>     
 {orbit.map((pos,i) => {
        const person = inner[i];
        return <Pressable key={person?.id || `empty-${i}`} accessibilityRole="button"
          accessibilityLabel={person ? `Select ${person.name}` : 'Open Add to Inner 5'}
          onPress={() => person ? select(person) : onInner()}
          style={[s.orbitPerson,{left:pos.x-36,top:pos.y-35}]}>
          {person ? <View style={{width:61,height:61,alignItems:'center',justifyContent:'center'}}><MetalRing size={61} stroke={3}/><CircleAvatar memberId={person.id} name={person.name} size={53}/></View>
            : <View style={s.emptyAvatar}><Ionicons name="add" size={23} color={GOLD}/></View>}
          <Text style={s.personName} numberOfLines={2}>{person?.name || 'Add'}</Text>
        </Pressable>;
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change your Circle profile photo"
        accessibilityHint="Choose a photo or take a new picture"
        disabled={!selfId || !onEditPhoto || avatarBusy}
        onPress={onEditPhoto}
        style={[s.center,{left:center-53,top:center-53}]}>
        <MetalRing size={106} stroke={4}/>
        {selfId ? <CircleAvatar memberId={selfId} name="YOU" size={91} fallback="crown" refreshKey={avatarRefreshKey}/> : <Ionicons name="ribbon" size={26} color={GOLD}/>}
        <View pointerEvents="none" style={s.youLabel}><Text style={s.youSmall}>YOU</Text></View>
        {!!onEditPhoto && <View pointerEvents="none" style={s.editPhotoBadge}><Ionicons name={avatarBusy ? 'hourglass-outline' : 'camera-outline'} size={15} color="#231708"/></View>}
      </Pressable>
    </View>
    <Text style={s.helper}>{shareItem ? `Choose who to invite to “${shareItem.title}”` : discoveryToShare ? 'Tap a person to share this idea privately' : 'Your people. Your Paths. Your choice.'}</Text>
    {selected && <View style={s.personActions}>
      <View style={s.selected}>
        <CircleAvatar memberId={selected.id} name={selected.name} size={58}/>
        <View style={{flex:1}}><Text style={s.connectionLabel}>YOUR CONNECTION · {selected.kind.toUpperCase()}</Text><Text style={s.connectionName}>{selected.name}</Text><Text style={s.note}>Message privately or share a specific Path.</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close connection" onPress={()=>setSelected(null)}><Ionicons name="close-circle-outline" size={28} color={GOLD}/></Pressable>
      </View>
      <Pressable style={s.messagePrimary} onPress={()=>personAction('Ask')} accessibilityRole="button"><Ionicons name="chatbubbles-outline" size={20} color="#211608"/><Text style={s.messagePrimaryText}>MESSAGE {selected.name.split(/[. ]/)[0].toUpperCase()}</Text></Pressable>
      <View style={s.connectionSection}>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>OUR CONVERSATIONS</Text>{onRefresh && <Pressable onPress={onRefresh} accessibilityRole="button" accessibilityLabel="Refresh conversations"><Ionicons name="refresh-outline" size={20} color={GOLD}/></Pressable>}</View>
        {threads.filter(t=>t.personId===selected.id).length === 0 ? <Text style={s.note}>No private messages yet. Start a conversation whenever you like.</Text> :
          threads.filter(t=>t.personId===selected.id).slice(0,5).map(t=><View key={t.id} style={s.thread}>
            <Text style={s.threadType}>{t.kind.toUpperCase()}</Text><Text style={s.threadBody}>{t.body}</Text>
            {t.replies.map(r=><View key={r.id} style={s.reply}><Text style={s.threadType}>{r.fromMe?'YOU':selected.name}</Text><Text style={s.threadBody}>{r.body}</Text></View>)}
            {onReply && <View style={{marginTop:9}}><TextInput value={replyDrafts[t.id]||''} onChangeText={v=>setReplyDrafts(d=>({...d,[t.id]:v}))} placeholder="Write a private reply…" placeholderTextColor="#9E937B" multiline maxLength={1000} style={s.replyInput}/><Pressable disabled={replyBusy || !(replyDrafts[t.id]||'').trim()} onPress={()=>void reply(t.id)} style={s.replyButton}><Text style={s.replyButtonText}>SEND REPLY</Text></Pressable></View>}
          </View>)}
      </View>
      <View style={s.connectionSection}><Text style={s.sectionTitle}>OUR SHARED PATHS</Text>
        {updates.filter(u=>u.personId===selected.id).length ? updates.filter(u=>u.personId===selected.id).map(u=><View key={u.id} style={s.sharedItem}><Ionicons name="flag-outline" size={18} color={GOLD}/><View style={{flex:1}}><Text style={s.threadBody}>{u.goal}</Text><Text style={s.note}>{u.status==='pending'?'Invitation awaiting response':'Shared Path accepted'}</Text></View></View>) : <Text style={s.note}>No shared Path invitations shown here yet.</Text>}
        <Pressable style={s.smallOutline} onPress={()=>setPathsOpen(true)}><Ionicons name="add-circle-outline" size={18} color={GOLD}/><Text style={s.outlineText}>SHARE A PATH WITH {selected.name.split(/[. ]/)[0].toUpperCase()}</Text></Pressable>
      </View>
      <Text style={s.sectionTitle}>REACH OUT</Text>
      <View style={s.actionGrid}>
        <Pressable style={s.miniAction} onPress={()=>personAction('Ask')}><Ionicons name="chatbubble-ellipses-outline" color={GOLD} size={19}/><Text style={s.miniText}>ASK ADVICE</Text></Pressable>
        <Pressable style={s.miniAction} onPress={()=>personAction('Inspire')}><Ionicons name="sparkles-outline" color={GOLD} size={19}/><Text style={s.miniText}>ENCOURAGE</Text></Pressable>
        <Pressable style={s.miniAction} onPress={()=>personAction('Offer Help')}><Ionicons name="hand-left-outline" color={GOLD} size={19}/><Text style={s.miniText}>OFFER HELP</Text></Pressable>
        <Pressable style={s.miniAction} onPress={onGathering}><Ionicons name="people-outline" color={GOLD} size={19}/><Text style={s.miniText}>DO SOMETHING</Text></Pressable>
      </View>
      <Text style={s.note}>Messages stay private. Paths are shared only through a separate invitation and acceptance.</Text>
    </View>}
    
         <View style={s.opportunitySection}>
       <View style={s.opportunityHead}><Ionicons name="sunny-outline" color={GOLD} size={19}/><Text style={s.opportunityTitle}>PATHS TO SHARE</Text><Text style={s.sectionMeta}>TAP OR OPEN DRAG</Text></View>
       {goals.slice(0,2).map(g=><DraggableCard key={g.id} title={g.title} icon="flag-outline" selected={shareItem?.id===g.id} onTap={()=>setShareItem(g)} onOpenDrag={()=>setDragTarget({kind:'goal',goal:g})}/>) }
       {!goals.length && <Text style={s.note}>Your active Paths will appear here.</Text>}
       <View style={s.opportunityHead}><Ionicons name="compass-outline" color={GOLD} size={19}/><Text style={s.opportunityTitle}>DISCOVERY</Text></View>
       {discovery.length ? discovery.slice(0,1).map(d=><DraggableCard key={d.id} title={d.title} icon="sparkles-outline" selected={discoveryToShare===d.title} onTap={()=>setDiscoveryToShare(d.title)} onOpenDrag={()=>setDragTarget({kind:'discovery',title:d.title})}/>) : <Text style={s.emptyLine}>Have an idea worth trying together? Share it privately.</Text>}
       <View style={s.discoveryComposer}>
         <TextInput value={discoveryDraft} onChangeText={setDiscoveryDraft} placeholder="An idea or opportunity to explore…" placeholderTextColor="#A7997B" style={s.discoveryInput} maxLength={250} multiline/>
         <Pressable disabled={!discoveryDraft.trim()} onPress={()=>{setDiscoveryToShare(discoveryDraft.trim());setDiscoveryDraft('');}} style={s.smallOutline}><Ionicons name="share-social-outline" color={GOLD} size={18}/><Text style={s.outlineText}>CHOOSE SOMEONE</Text></Pressable>
       </View>
       {!!discoveryToShare && <View style={s.sharePanel}>
         <Text style={s.sharePrompt}>Share this idea</Text>
         <DraggableCard title={discoveryToShare} icon="sparkles-outline" selected onTap={()=>{}} onOpenDrag={()=>setDragTarget({kind:'discovery',title:discoveryToShare})}/>
         <Text style={s.note}>Tap DRAG, then drag the idea onto a person, or tap their picture. You'll review your private message before sending.</Text>
         <Pressable onPress={()=>setDiscoveryToShare('')}><Text style={s.outlineText}>CANCEL</Text></Pressable>
       </View>}
       {goals.length>2 && <><View style={s.opportunityHead}><Ionicons name="refresh-circle-outline" color={GOLD} size={19}/><Text style={s.opportunityTitle}>AN EARLIER PATH</Text></View><DraggableCard title={goals[goals.length-1].title} icon="trail-sign-outline" selected={shareItem?.id===goals[goals.length-1].id} onTap={()=>setShareItem(goals[goals.length-1])} onOpenDrag={()=>setDragTarget({kind:'goal',goal:goals[goals.length-1]})}/></>}
       {shareItem && <View style={s.sharePanel}>
         <Text style={s.sharePrompt} numberOfLines={3}>Invite someone to “{shareItem.title}”</Text>
         <Text style={s.emptyLine}>Choose one person in your Circle or Network. Review their access before sending an invitation.</Text>
         <View style={s.shareControls}>
           <Pressable accessibilityRole="button" style={s.smallOutline} onPress={()=>setExpanded(true)}><Ionicons name="people-outline" size={17} color={GOLD}/><Text style={s.outlineText}>NETWORK</Text></Pressable>
           <Pressable accessibilityRole="button" style={s.smallOutline} onPress={()=>{setShareItem(null);}}><Ionicons name="close" size={17} color={GOLD}/><Text style={s.outlineText}>CANCEL</Text></Pressable>
         </View>
       </View>}
       <Text style={s.privacyLine}><Ionicons name="shield-checkmark-outline" size={13} color={GOLD}/>  Private by default · Invitations require approval</Text>
     </View>
<View style={s.feed}><View style={s.feedHead}><Ionicons name="heart-circle-outline" color={GOLD} size={20}/><Text style={s.feedTitle}>SHARED PATH ACTIVITY</Text></View>
      {updates.length ? updates.slice(0,4).map(u=><View key={u.id} style={s.feedRow}><View style={s.feedDot}/><View style={{flex:1}}><Text style={s.feedName}>{u.person}</Text><Text style={s.feedBody}>{u.incoming ? 'Invited you into a Path' : 'Your Path invitation'} · {u.goal}</Text><Text style={s.feedStatus}>{u.status === 'pending' ? 'Awaiting a response' : 'Connected on this Path'}</Text></View></View>) : <Text style={s.note}>When your people share a Path with you or accept an invitation, you'll see it here. No activity is shown unless it's real and shared with you.</Text>}
    </View>
    <Pressable style={s.expand} onPress={()=>setExpanded(v=>!v)} accessibilityRole="button">
      <View style={{flex:1}}><Text style={s.expandTitle}>Your Network</Text><Text style={s.expandSub}>{network.length} accepted connections beyond your Inner 5</Text></View>
      <Ionicons name={expanded?'chevron-up':'chevron-down'} size={22} color={GOLD}/>
    </Pressable>
    {expanded && <View style={s.network}>
      {network.length ? <View style={s.peopleWrap}>{network.map(p=><Pressable key={p.id} onPress={()=>select(p)} style={s.networkPerson} accessibilityRole="button"><CircleAvatar memberId={p.id} name={p.name} size={49}/><Text numberOfLines={2} style={s.personName}>{p.name}</Text></Pressable>)}</View> : <Text style={s.note}>Your wider Network will appear here as people accept your invitations.</Text>}
      <Pressable onPress={onNetwork} style={s.outline}><Ionicons name="person-add-outline" color={GOLD} size={18}/><Text style={s.outlineText}>CONNECT OR MANAGE NETWORK</Text></Pressable>
      <Text style={s.note}>Invite a Network connection into your Inner 5 through a separate, mutually accepted request. Goal access never changes automatically.</Text>
    </View>}
    <Pressable style={s.expand} onPress={()=>setPathsOpen(v=>!v)} accessibilityRole="button">
      <View style={{flex:1}}><Text style={s.expandTitle}>Share a Path</Text><Text style={s.expandSub}>{selected ? `Choose a Path for ${selected.name}` : 'Select a person first, then choose what to share'}</Text></View>
      <Ionicons name={pathsOpen?'chevron-up':'chevron-down'} size={22} color={GOLD}/>
    </Pressable>
    {pathsOpen && <View style={s.paths}>
      {selected && <View style={s.selected}><CircleAvatar memberId={selected.id} name={selected.name} size={36}/><Text style={s.selectedText}>Selected: {selected.name}</Text><Pressable onPress={()=>setSelected(null)}><Ionicons name="close-circle" size={22} color={GOLD}/></Pressable></View>}
      {goals.length ? goals.map(g=><Pressable key={g.id} onPress={()=>{if (!selected) { Alert.alert('Choose who to share with', 'Tap someone in your Circle or Network first. Nothing has been shared.'); return; } onInvite(selected.id,g.id);}} style={s.path} accessibilityRole="button">
        <Ionicons name="flag-outline" size={21} color={GOLD}/><Text style={s.pathText} numberOfLines={2}>{g.title}</Text><Ionicons name="person-add-outline" size={20} color={GOLD}/>
      </Pressable>) : <Text style={s.note}>Your active goals will appear here. Create a Path to invite someone into it.</Text>}
      <Text style={s.note}>Choose a Path to review who can see it and what kind of help you're requesting. No private WHY, health or reflection information is shared.</Text>
    </View>}
    </View>;
}
const s=StyleSheet.create({
 wrap:{backgroundColor:'#090909',borderRadius:25,borderWidth:1,borderColor:'#B58A32',padding:16,marginTop:8,marginBottom:14},
 head:{flexDirection:'row',alignItems:'center',gap:8},eyebrow:{color:GOLD,fontSize:10,fontWeight:'900',letterSpacing:1.1,flex:1},
 title:{color:'#FFF1C8',fontSize:29,fontWeight:'900',marginTop:10},subtitle:{color:'#E6D3A6',fontSize:13,lineHeight:20,marginTop:5},
 orbit:{alignSelf:'center',position:'relative',marginTop:9,marginBottom:5},ring:{position:'absolute',borderWidth:1.5,borderColor:'#A88238',borderStyle:'dashed'},
 orbitPerson:{position:'absolute',width:72,alignItems:'center',gap:4,zIndex:2},emptyAvatar:{height:55,width:55,borderRadius:28,borderWidth:1.5,borderColor:'#987639',backgroundColor:'#2B2112',justifyContent:'center',alignItems:'center'},
 personName:{color:'#F6E9C7',fontSize:10,fontWeight:'800',textAlign:'center',width:96,lineHeight:13,minHeight:26},center:{position:'absolute',width:106,height:106,borderRadius:55,backgroundColor:'#171108',alignItems:'center',justifyContent:'center'},
 you:{color:GOLD,fontWeight:'900',fontSize:23},youSmall:{color:'#E2C98C',fontWeight:'800',fontSize:8,letterSpacing:.8},
 helper:{color:'#B9A782',fontSize:11,lineHeight:17,textAlign:'center',marginBottom:13},expand:{borderTopWidth:1,borderTopColor:'#72582D',paddingVertical:15,flexDirection:'row',alignItems:'center',gap:8},expandTitle:{color:'#FFE2A1',fontSize:18,fontWeight:'900'},expandSub:{color:'#BFAE8E',fontSize:11,marginTop:3},
 network:{paddingBottom:12},peopleWrap:{flexDirection:'row',flexWrap:'wrap',gap:13,marginVertical:10},networkPerson:{width:73,alignItems:'center',gap:5},note:{color:'#BFAE8E',fontSize:11,lineHeight:17,marginVertical:10},
 outline:{borderWidth:1,borderColor:'#D1A448',borderRadius:12,padding:12,flexDirection:'row',justifyContent:'center',alignItems:'center',gap:8,marginTop:9},outlineText:{color:GOLD,fontSize:11,fontWeight:'900'},
 paths:{paddingBottom:12},selected:{flexDirection:'row',alignItems:'center',gap:9,marginVertical:10},selectedText:{color:'#FFE2A1',fontWeight:'800',flex:1},path:{flexDirection:'row',alignItems:'center',gap:11,padding:13,
borderRadius:12,backgroundColor:'#19160F',marginTop:7,borderWidth:1,borderColor:'#70582E'},pathText:{color:'#F9E7BC',fontSize:13,fontWeight:'800',flex:1},actions:{marginTop:8},primary:{backgroundColor:SOFT,borderRadius:12,padding:14,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:9},primaryText:{color:'#171006',fontWeight:'900',fontSize:12},
feed: {
  marginTop: 18,
  padding: 14,
  backgroundColor: '#15120D',
  borderWidth: 1,
  borderColor: '#A77B2D',
  borderRadius: 16,
  gap: 12,
},

feedHead: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 9,
  marginBottom: 4,
},

feedTitle: {
  color: '#FFE29A',
  fontSize: 12,
  fontWeight: '900',
  letterSpacing: 0.6,
  flexShrink: 1,
},

feedRow: {
  flexDirection: 'row',
  alignItems: 'flex-start',
  gap: 12,
  paddingVertical: 12,
  borderTopWidth: 1,
  borderTopColor: '#49371B',
},

feedDot: {
  width: 10,
  height: 10,
  borderRadius: 5,
  backgroundColor: '#FFD76A',
  marginTop: 5,
},

feedName: {
  color: '#FFFFFF',
  fontSize: 14,
  fontWeight: '800',
  marginBottom: 4,
},

feedBody: {
  color: '#E5D9BF',
  fontSize: 12,
  lineHeight: 18,
},

feedStatus: {
  color: '#FFD76A',
  fontSize: 11,
  fontWeight: '700',
  marginTop: 6,
},
  youLabel: { position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: '#251A0B', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 1, borderColor: '#C99A43' },
  editPhotoBadge: { position: 'absolute', right: -2, top: 7, width: 25, height: 25, borderRadius: 13, backgroundColor: '#FFE08A', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#0D0A05' },
  connectionLabel:{color:GOLD,fontSize:10,fontWeight:'800',letterSpacing:1},
  connectionName:{color:'#FFF0C8',fontSize:20,fontWeight:'900',marginTop:3},
  messagePrimary:{backgroundColor:GOLD,borderRadius:13,padding:14,flexDirection:'row',gap:9,justifyContent:'center',alignItems:'center'},
  messagePrimaryText:{color:'#211608',fontSize:12,fontWeight:'900',letterSpacing:.5},
  connectionSection:{borderTopWidth:1,borderTopColor:'#6A542F',paddingTop:12,marginTop:8,gap:8},
  sectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  sectionTitle:{color:'#FFE3A0',fontWeight:'900',fontSize:11,letterSpacing:.7},
  thread:{backgroundColor:'#282319',borderRadius:12,padding:12,gap:5},
  threadType:{color:GOLD,fontSize:10,fontWeight:'800'},
  threadBody:{color:'#F5EAD4',fontSize:13,lineHeight:19},
  reply:{borderTopWidth:1,borderTopColor:'#53462D',paddingTop:8,marginTop:5},
  replyInput:{color:'#FFF2D4',borderWidth:1,borderColor:'#826735',borderRadius:9,padding:10,minHeight:44,fontSize:13},
  replyButton:{alignSelf:'flex-end',padding:10},
  replyButtonText:{color:GOLD,fontWeight:'900',fontSize:11},
  sharedItem:{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:5},
  smallOutline:{flexDirection:'row',alignItems:'center',gap:8,borderWidth:1,borderColor:'#9B773B',borderRadius:11,padding:11,marginTop:4},
  personActions: { backgroundColor: '#1D170E', borderWidth: 1, borderColor: '#A77B2D', borderRadius: 16, padding: 13, marginTop: 10, gap: 10 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opportunitySection:{marginTop:4,gap:7},
  draggableCard:{paddingHorizontal:0,paddingVertical:0,gap:0,overflow:'visible'},
  dragTapArea:{flex:1,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:12,paddingVertical:11,minHeight:54},
  dragGrip:{width:72,alignItems:'center',justifyContent:'center',gap:1,minHeight:54,borderLeftColor:'#70582E',borderLeftWidth:1,backgroundColor:'#261F11',borderTopRightRadius:12,borderBottomRightRadius:12},
  dragGripText:{color:GOLD,fontWeight:'900',fontSize:9,letterSpacing:1},
  dragBackdrop:{flex:1,justifyContent:'center',paddingHorizontal:16,paddingTop:32,paddingBottom:30,backgroundColor:'rgba(0,0,0,0.94)'},
  dragSheet:{backgroundColor:'#0C0C0C',borderColor:'#E7BC55',borderWidth:1.5,borderRadius:24,padding:16,alignItems:'center'},
  dragSheetHeader:{width:'100%',flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  dragSheetTitle:{color:GOLD,fontSize:13,fontWeight:'900',letterSpacing:1.2},
  dragOrbit:{position:'relative',marginTop:3,alignSelf:'center'},
  dragRecipient:{position:'absolute',width:64,alignItems:'center',zIndex:3},
  dragEmpty:{width:52,height:52,borderRadius:26,borderWidth:1,borderColor:'#705A32',alignItems:'center',justifyContent:'center',backgroundColor:'#1A1711'},
  dragPersonName:{color:'#FFECAD',fontSize:10,fontWeight:'700',marginTop:4,textAlign:'center',width:76},
  dragCenter:{position:'absolute',width:64,height:64,borderRadius:32,borderWidth:2,borderColor:GOLD,backgroundColor:'#221A0C',alignItems:'center',justifyContent:'center'},
  dragCenterText:{color:GOLD,fontSize:8,fontWeight:'900',marginTop:3},
  dragTip:{color:'#D6C5A1',fontSize:12,textAlign:'center',lineHeight:18,marginBottom:12},
  dragSource:{width:'100%',minHeight:64,borderRadius:13,backgroundColor:'#FFE08A',padding:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  dragSourceActive:{backgroundColor:'#FFF2B2',elevation:18},
  dragSourceText:{color:'#1E170C',fontSize:14,fontWeight:'900',flex:1},
  dragPrivacy:{color:'#BBA67C',fontSize:11,textAlign:'center',lineHeight:16,marginTop:14},
  dragCancel:{paddingVertical:13,paddingHorizontal:20,marginTop:8},
  dragCancelText:{color:GOLD,fontWeight:'900',fontSize:12},
  discoveryComposer:{marginTop:5,gap:5},
  discoveryInput:{color:'#FFF0C9',backgroundColor:'#19160F',borderColor:'#6E572B',borderWidth:1,borderRadius:12,minHeight:45,padding:11,fontSize:13},
  opportunityHead:{flexDirection:'row',alignItems:'center',gap:7,marginTop:10,marginBottom:2},
  opportunityTitle:{color:'#FFE18B',fontSize:11,fontWeight:'900',letterSpacing:.8,flexShrink:1},
  sectionMeta:{color:'#AD9666',fontSize:9,fontWeight:'800',marginLeft:'auto'},
  opportunityCard:{backgroundColor:'#19160F',borderColor:'#6E572B',borderWidth:1,borderRadius:13,minHeight:55,paddingHorizontal:12,paddingVertical:9,flexDirection:'row',alignItems:'center',gap:11},
  opportunitySelected:{borderColor:'#FFE08A',backgroundColor:'#30230C'},
  opportunityText:{color:'#FFF0C9',fontSize:13,fontWeight:'800',flex:1,lineHeight:18},
  emptyLine:{color:'#B9AC91',fontSize:11,lineHeight:17,marginVertical:2},
  privacyLine:{color:'#D5B96F',fontSize:10,textAlign:'center',marginTop:10,marginBottom:3},
  sharePanel:{borderWidth:1,borderColor:'#CDA044',borderRadius:13,backgroundColor:'#211A0E',padding:12,marginTop:6},
  sharePrompt:{color:'#FFE8A8',fontSize:13,fontWeight:'900',lineHeight:19},
  shareControls:{flexDirection:'row',gap:8,marginTop:5},
  miniAction: { flexGrow: 1, flexBasis: '45%', minHeight: 55, borderWidth: 1, borderColor: '#80612D', borderRadius: 12, backgroundColor: '#292012', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7, paddingHorizontal: 8 },
  miniText: { color: '#FFE18B', fontSize: 11, fontWeight: '900', letterSpacing: 0.3 },
});
