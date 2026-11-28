import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import CirclePersonInvite from '@/components/CirclePersonInvite';
import { SharedExperienceCard } from '@/components/ShareExperience';
import { KeyboardModalBody, DoneTyping } from '@/components/KeyboardModalBody';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, LayoutAnimation, Modal, Pressable, ScrollView, Share, StyleSheet,
  Switch, Text, TextInput, View, Image, useWindowDimensions,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context'; // GOALDIN V36 IOS QA
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as ExpoLinking from 'expo-linking'; // GOALDIN V37 CIRCLE PLUS
import { supabase } from '@/lib/supabase';
import { nameForNewProfile } from '@/lib/profileName';
import SocialCircle from '@/components/SocialCircle';
import CircleAvatar from '@/components/CircleAvatar';
import CircleGatherings from '@/components/CircleGatherings';
import CircleOfStrengthHome from '@/components/CircleOfStrengthHome';
import CircleFollowThrough from '@/components/CircleFollowThrough';
import {isCoordinationThread} from '@/lib/circleFollowThrough';
import CirclePeopleFeed from '@/components/CirclePeopleFeed';
import CircleNetworkHub from '@/components/CircleNetworkHub';
import GoalDinEmojiKeyboard from '@/components/GoalDinEmojiKeyboard';
import GoalDinEmojiText from '@/components/GoalDinEmojiText';
import {decodeWorkout,describeWorkout,encodeWorkout} from '@/lib/smartTools/workoutTemplates';
import {acceptedConnections,visibleThreads} from '@/packages/circle-engine';
import type {CircleRequest,CircleReply} from '@/packages/circle-engine';

const GOLD = '#FFE08A';
const BG = '#070707';
const CARD = '#151411';
const TEXT = '#F6F2E8';
const DIM = '#B3ADA1';
const LINE = '#403725';

// Supabase Storage in React Native accepts an ArrayBuffer, not a file:// URI.
// Decode the JPG returned by expo-image-picker without needing another package.
function avatarArrayBuffer(base64: string): ArrayBuffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chars = base64.replace(/^data:[^,]*,/, '').replace(/\s/g, '').replace(/=+$/, '');
  const bytes = new Uint8Array(Math.floor(chars.length * 3 / 4));
  let n = 0, bits = 0, index = 0;
  for (const char of chars) {
    const digit = alphabet.indexOf(char);
    if (digit === -1) throw new Error('The selected image could not be read.');
    n = (n << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (n >> bits) & 255;
    }
  }
  return bytes.buffer;
}

type Panel = 'inner' | 'network' | 'teams';
type NetworkPerson = {
  conn_id: string; member_id: string; display_name: string; tagline: string | null;
  status: 'pending' | 'accepted'; incoming: boolean;
  available_to_help: boolean; help_topics: string[]; help_modes: string[];
};
type InnerPerson = { conn_id: string; member_id: string; display_name: string; status: string; incoming: boolean };
type MyGoal = { id: string; title: string; updated_at?: string };
type TeamRow = {
  invite_id: string; goal_id: string; goal_title: string; person_id: string; person_name: string;
  role: 'supporter' | 'advisor' | 'teammate'; access_scope: 'title_only' | 'current_move';
  status: 'pending' | 'accepted'; incoming: boolean; invitation_note: string;
};
type Preferences = { available_to_help: boolean; help_topics: string[]; help_modes: string[] };
type TeamMove = { goal_id: string; move_title: string | null };
type TeamMessage = { message_id: string; invite_id: string; from_name: string; message: string; created_at: string };
const TOPICS = ['Restoration', 'Fitness', 'Running', 'Business', 'Career', 'Learning', 'Creative', 'Home'];
const HELP_MODES = [
  { id: 'encouragement', label: 'Encouragement' },
  { id: 'advice', label: 'Advice' },
  { id: 'hands_on', label: 'Hands-on help' },
  { id: 'accountability', label: 'Accountability' },
];

// Existing local category artwork only. No network lookup or private goal data sent.
function goalCircleArt(title:string){
  if(/\b(funeral|grief|death|medical|illness|cancer|divorce|therapy)\b/i.test(title))return require('../assets/images/circle-connection-glow.jpg');
  if(/\b(truck|c10|restore|restoration|garage|car)\b/i.test(title))return require('../assets/images/discovery-restoration.jpg');
  if(/\b(run|running|5k|10k|walk|hike|marathon|row|workout|fitness)\b/i.test(title))return require('../assets/images/discovery-adventure.jpg');
  if(/\b(learn|study|business|career|school)\b/i.test(title))return require('../assets/images/discovery-learning.jpg');
  if(/\b(music|guitar|piano)\b/i.test(title))return require('../assets/images/discovery-music.jpg');
  return require('../assets/images/circle-connection-glow.jpg');
}
function Segment({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={onPress} style={[styles.segment, active && styles.segmentOn]}>
      <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{label}</Text>
    </Pressable>
  );
}
function Heading({ title, description }: { title: string; description?: string }) {
  return (
    <View style={{ marginTop: 22, marginBottom: 11 }}>
      <Text style={styles.heading}>{title}</Text>
      {description ? <Text style={styles.muted}>{description}</Text> : null}
    </View>
  );
}
function GoldButton({ title, onPress, disabled = false, muted = false }: { title: string; onPress: () => void; disabled?: boolean; muted?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, muted && styles.outline, disabled && { opacity: 0.45 }]}>
      <Text style={[styles.buttonText, muted && { color: GOLD }]}>{title}</Text>
    </Pressable>
  );
}
function Avatar({ name }: { name: string }) {
  return <View style={styles.avatar}><Text style={styles.avatarText}>{(name || '?').slice(0, 1).toUpperCase()}</Text></View>;
}
function SelectChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export default function CircleScreen() {
  const iosSafeInsets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  // A share action from YOUR PATH lands directly in a focused invite, not in
  // the multi-tab Circle management area. No information is sent by navigation.
  const shareParams = useLocalSearchParams<{
    shareGoalId?: string; shareKind?: string; shareMove?: string; shareMilestone?: string; invite?: string; workoutShare?: string; focusPathId?: string;
  }>();
  const incomingGoalId = Array.isArray(shareParams.shareGoalId) ? shareParams.shareGoalId[0] : shareParams.shareGoalId;
  const incomingShareKind = Array.isArray(shareParams.shareKind) ? shareParams.shareKind[0] : shareParams.shareKind;
  const incomingMove = Array.isArray(shareParams.shareMove) ? shareParams.shareMove[0] : shareParams.shareMove;
  const incomingMilestone = Array.isArray(shareParams.shareMilestone) ? shareParams.shareMilestone[0] : shareParams.shareMilestone;
  const inviteFromLink = Array.isArray(shareParams.invite) ? shareParams.invite[0] : shareParams.invite;
  const safeInviteCode = typeof inviteFromLink === 'string' && /^[A-Za-z0-9]{12}$/.test(inviteFromLink)
    ? inviteFromLink.toUpperCase() : '';
  const shareEntryHandled = useRef<string | null>(null);
  const [conversationsOpen, setConversationsOpen] = useState(false);
  const [activeCircleThread,setActiveCircleThread]=useState('');
  const [pathCirclesOpen,setPathCirclesOpen]=useState(false); // V48B: keep feed near the top
  const [expandedCircle,setExpandedCircle]=useState('');
  const [workoutShareOpen,setWorkoutShareOpen]=useState(false);
  const [workoutRecipient,setWorkoutRecipient]=useState('');
  const workoutHandled=useRef('');
  const focusPathId=typeof shareParams.focusPathId==='string'?shareParams.focusPathId:'';
  const focusPathHandled=useRef('');
  const workoutCode=typeof shareParams.workoutShare==='string'?shareParams.workoutShare:'';
  const sharedWorkout=decodeWorkout(workoutCode);
  useEffect(()=>{if(workoutCode&&decodeWorkout(workoutCode)&&workoutHandled.current!==workoutCode){workoutHandled.current=workoutCode;setWorkoutRecipient('');setWorkoutShareOpen(true);}},[workoutCode]);
  const [pathInvitesOpen, setPathInvitesOpen] = useState(false);
  const [pendingPathOpen, setPendingPathOpen] = useState(false);
  const [peoplePickerOpen, setPeoplePickerOpen] = useState(false);
  const [quickPersonId, setQuickPersonId] = useState<string | null>(null);
  const [helpingPath, setHelpingPath] = useState<TeamRow | null>(null);
  const [helpingPathNote, setHelpingPathNote] = useState('');
  const [panel, setPanel] = useState<Panel>('inner');
  const [manageOpen, setManageOpen] = useState(false);
  const [circleDetailsOpen, setCircleDetailsOpen] = useState(false);
  const [orbitExpanded,setOrbitExpanded]=useState(false);
  const [appearance,setAppearance]=useState<'signature'|'simple'>('signature');
  const [appearanceOpen,setAppearanceOpen]=useState(false);
  const [reduceMotion,setReduceMotion]=useState(true);
  const [networkOpen,setNetworkOpen]=useState(false);
  const [composeSignal,setComposeSignal]=useState(0);
  const [progressSignal,setProgressSignal]=useState(0);
  const [inviteMenuOpen,setInviteMenuOpen]=useState(false);
  const scrollRef=useRef<ScrollView>(null);
  const feedY=useRef(0);
  const [personPosts,setPersonPosts]=useState<{id:string;author_id:string;body:string;kind:string;created_at:string}[]>([]);
  const [dragPerson,setDragPerson]=useState<{id:string;name:string}|null>(null);
  const [feedPerson,setFeedPerson]=useState('');
  const [addInnerOpen, setAddInnerOpen] = useState(false);
  const [innerCode, setInnerCode] = useState('');
  const [gatheringsOpen, setGatheringsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [networkReady, setNetworkReady] = useState(true);
  const [error, setError] = useState('');
  const [myCode, setMyCode] = useState('');
  const [selfId, setSelfId] = useState('');
  const loadedOwner=useRef('');
  useEffect(()=>{let live=true;setAppearance('signature');setPersonPosts([]);setFeedPerson('');setOrbitExpanded(false);setInviteMenuOpen(false);
    if(selfId)void AsyncStorage.getItem(`goaldin:circle:appearance:${selfId}`).then(v=>{if(live&&(v==='signature'||v==='simple'))setAppearance(v);}).catch(()=>{});
    return()=>{live=false;};},[selfId]);
  useEffect(()=>{let live=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(live)setReduceMotion(v);}).catch(()=>{});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduceMotion);return()=>{live=false;sub.remove();};},[]);
  function chooseAppearance(value:'signature'|'simple'){setAppearance(value);if(selfId)void AsyncStorage.setItem(`goaldin:circle:appearance:${selfId}`,value).catch(()=>Alert.alert('Appearance','Preference could not be saved on this device.'));}
  function toggleOrbit(){if(appearance==='signature'&&!reduceMotion){LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);void Haptics.selectionAsync().catch(()=>{});}setOrbitExpanded(v=>!v);}
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarRefreshKey, setAvatarRefreshKey] = useState(0);
  const [code, setCode] = useState('');
  const [network, setNetwork] = useState<NetworkPerson[]>([]);
  const [inner, setInner] = useState<InnerPerson[]>([]);
  const [myGoals, setMyGoals] = useState<MyGoal[]>([]);
  const [team, setTeam] = useState<TeamRow[]>([]);
  const [teamMoves, setTeamMoves] = useState<TeamMove[]>([]);
  const [teamMessages, setTeamMessages] = useState<TeamMessage[]>([]);
  const [messageDrafts, setMessageDrafts] = useState<Record<string,string>>({});
  const [prefs, setPrefs] = useState<Preferences>({ available_to_help: false, help_topics: [], help_modes: [] });
  const [editOffer, setEditOffer] = useState(false);
  const [newTopic, setNewTopic] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSource, setInviteSource] = useState<'network' | 'new' | null>(null);
  const [goalPickerOpen, setGoalPickerOpen] = useState(false);
  const [goalId, setGoalId] = useState('');
  const [personId, setPersonId] = useState('');
  const [role, setRole] = useState<TeamRow['role']>('supporter');
  const [scope, setScope] = useState<TeamRow['access_scope']>('title_only');
  const [note, setNote] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [inviteSearch,setInviteSearch]=useState('');
  useEffect(()=>{if(quickOpen)setInviteSearch('');},[quickOpen]);
  const [showSharePermissionEditor, setShowSharePermissionEditor] = useState(false);
  const [quickKind, setQuickKind] = useState<'Ask' | 'Inspire' | 'Invite'>('Invite');
  const [dialog, setDialog] = useState<{title:string; message:string} | null>(null);
  const [reviewPending, setReviewPending] = useState(false);
  const [circleRequests, setCircleRequests] = useState<CircleRequest[]>([]);
  const [circleReplies, setCircleReplies] = useState<CircleReply[]>([]);
  const [circleFeatureReady, setCircleFeatureReady] = useState(false);
  const [conversationOpen, setConversationOpen] = useState(false);
  const [conversationPerson, setConversationPerson] = useState('');
  const [conversationKind, setConversationKind] = useState<'advice'|'encouragement'|'help'>('advice');
  const [conversationDraft, setConversationDraft] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string,string>>({});

  const loadConversations = useCallback(async () => {
    const requests = await supabase.from('circle_requests').select('id,sender_id,recipient_id,kind,body,created_at').order('created_at',{ascending:false}).limit(100);
    if (requests.error) { setCircleFeatureReady(false); return [] as CircleRequest[]; }
    setCircleFeatureReady(true);
    const rows = (requests.data || []) as CircleRequest[];
    setCircleRequests(rows);
    if (!rows.length) { setCircleReplies([]); return rows; }
    const replies = await supabase.from('circle_request_replies').select('id,request_id,sender_id,body,created_at').in('request_id',rows.map(x=>x.id)).order('created_at',{ascending:true}).limit(250);
    if (!replies.error) setCircleReplies((replies.data || []) as CircleReply[]);
    return rows;
  }, []);
  const load = useCallback(async () => {
    setError('');
    const userResult = await supabase.auth.getUser();
    const user = userResult.data.user;
    if (!user) {
      loadedOwner.current='';setSelfId('');setInner([]);setNetwork([]);setTeam([]);setMyGoals([]);setPersonPosts([]);
      setError('Sign in to open your Circle.'); setLoading(false); return;
    }
    if(loadedOwner.current!==user.id){loadedOwner.current=user.id;setInner([]);setNetwork([]);setTeam([]);setMyGoals([]);setCircleRequests([]);setCircleReplies([]);setPersonPosts([]);setQuickPersonId(null);}
    setSelfId(user.id);
    try {
      // Same private per-user invite code already used by the existing Inner 5.
      let profile = await supabase.from('profiles').select('invite_code').eq('id', user.id).maybeSingle();
      if (profile.error) throw profile.error;
      if (!profile.data) {
        const meta: any = user.user_metadata || {};
        const insert = await supabase.from('profiles').insert({
          id: user.id, display_name: nameForNewProfile(user),
          tagline: String(meta.tagline || ''), about: String(meta.about || ''),
          interests: Array.isArray(meta.interests) ? meta.interests : [],
        });
        if (insert.error && insert.error.code !== '23505') throw insert.error;
        profile = await supabase.from('profiles').select('invite_code').eq('id', user.id).maybeSingle();
      }
      setMyCode(String(profile.data?.invite_code || ''));

      const [members, goals] = await Promise.all([
        supabase.rpc('circle_members'),
        supabase.from('goals').select('id,title,updated_at').eq('user_id', user.id).eq('status', 'active')
          .is('archived_at', null).is('completed_at', null).order('updated_at', { ascending: false }).limit(60),
      ]);
      if (members.error) throw members.error;
      if (goals.error) throw goals.error;
      setInner((members.data || []) as InnerPerson[]);
      setMyGoals((goals.data || []) as MyGoal[]);

      const [people, pref, invitations, moves, messages] = await Promise.all([
        supabase.rpc('network_members'),
        supabase.rpc('my_network_preferences'),
        supabase.rpc('my_goal_team'),
        supabase.rpc('my_goal_team_moves'),
        supabase.rpc('my_goal_team_messages'),
      ]);
      const bad = [people, pref, invitations, moves, messages].find(x => x.error);
      if (bad?.error) {
        // The old Inner 5 still works if the additive migration has not been run.
        setNetworkReady(false);
        setError(`Broader Network and Goal Teams are not ready: ${bad.error.message}`);
      } else {
        setNetworkReady(true);
        setNetwork((people.data || []) as NetworkPerson[]);
        setTeam((invitations.data || []) as TeamRow[]);
        setTeamMoves((moves.data || []) as TeamMove[]);
        setTeamMessages((messages.data || []) as TeamMessage[]);
        const p = (pref.data || [])[0] as Preferences | undefined;
        setPrefs({ available_to_help: Boolean(p?.available_to_help), help_topics: p?.help_topics || [], help_modes: p?.help_modes || [] });
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load Circle right now.');
    } finally {
      void loadConversations();
      setLoading(false);
    }
  }, [loadConversations]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // GOALDIN TOGETHER: refresh open conversations.
  useFocusEffect(useCallback(() => {
    if (!conversationsOpen) return;
    let pending = false;

    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        await loadConversations();
      } catch {
        console.warn('Circle conversation refresh failed.');
      } finally {
        pending = false;
      }
    };

    void refresh();
    const interval = setInterval(() => void refresh(), 5000);
    return () => clearInterval(interval);
  }, [conversationsOpen, loadConversations]));

  // Only clear input or close an action after the server confirms success.
  // Previously a .then() ran even when this function caught an RPC failure.
  async function run(action: () => PromiseLike<{ error: any }>, success?: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await action();
      if (result.error) throw result.error;
      await load();
      if (success) setDialog({title: 'GOAL’D IN', message: success});
      return true;
    } catch (e: any) {
      setDialog({title: 'Could not complete', message: e?.message || 'Please try again.'});
      return false;
    } finally { setBusy(false); }
  }
  const toggleTopic = (value: string) => setPrefs((p) => ({ ...p, help_topics: p.help_topics.includes(value)
    ? p.help_topics.filter(t => t !== value) : [...p.help_topics, value].slice(0, 8) }));
  const toggleMode = (value: string) => setPrefs((p) => ({ ...p, help_modes: p.help_modes.includes(value)
    ? p.help_modes.filter(t => t !== value) : [...p.help_modes, value] }));
  const {acceptedInner,acceptedNetwork,acceptedPeople} = acceptedConnections(inner,network);
  const visibleCircleThreads = visibleThreads(circleRequests,selfId,acceptedPeople);
  const activeTeam = team.filter(t => t.status === 'accepted');
  const incomingInvites = team.filter(t => t.status === 'pending' && t.incoming);
  const outgoingInvites = team.filter(t => t.status === 'pending' && !t.incoming);
  const helpingOthers = activeTeam.filter(t => t.incoming);
  const helpingMe = activeTeam.filter(t => !t.incoming);
  useEffect(()=>{if(!loading&&focusPathId&&focusPathHandled.current!==focusPathId&&myGoals.some(g=>g.id===focusPathId)){focusPathHandled.current=focusPathId;setPathCirclesOpen(true);setExpandedCircle(focusPathId);}},[focusPathId,loading,myGoals]);
  const selectedGoal = myGoals.find(g => g.id === goalId);
  const selectedPerson = acceptedPeople.find(p => p.id === personId);
  const quickPerson = acceptedPeople.find(p => p.id === quickPersonId);
  // Keep the first view compact on small phones. All original Circle features
  // stay available under 'Paths & more', without exposing private data.
  const compactOrbitSize = Math.min(300, Math.max(210, windowWidth - 54));
  const portraitSize = Math.max(34, Math.min(54, Math.floor((windowWidth-48)/6)-7));
  const joinedGoals=myGoals.filter(g=>team.some(t=>!t.incoming&&t.goal_id===g.id&&(t.status==='accepted'||t.status==='pending')));
  const inviteCount=incomingInvites.length+inner.filter(p=>p.status==='pending'&&p.incoming).length+network.filter(p=>p.status==='pending'&&p.incoming).length;
  const compactCenter = compactOrbitSize / 2;
  const compactRadius = compactOrbitSize * 0.35;
  const visiblePersonPosts=personPosts.filter(p=>acceptedPeople.some(a=>a.id===p.author_id));
  const signalFor=(id:string)=>incomingInvites.some(i=>i.person_id===id)?'invite':visiblePersonPosts.find(p=>p.author_id===id&&Date.now()-Date.parse(p.created_at)>=0&&Date.now()-Date.parse(p.created_at)<86400000)?.kind;
  const compactSlots = Array.from({ length: 5 }, (_, index) => {
    const angle = (-90 + index * 72) * Math.PI / 180;
    return {
      left: compactCenter + compactRadius * Math.cos(angle) - 36,
      top: compactCenter + compactRadius * Math.sin(angle) - 30,
    };
  });

  const selectedGoalTeam = team.find(t => t.goal_id === goalId && t.person_id === personId && !t.incoming);
  const goalTeamToReply = selectedGoalTeam?.status === 'accepted' ? selectedGoalTeam : null;
  const waitingOnGoalTeam = selectedGoalTeam?.status === 'pending';

  // Reuse the already-working invite_goal_teammate RPC with an obvious entry.
  // Prefill the goal and help intent only; the user chooses the person, text,
  // permissions, and presses SEND before any invitation is created.
  useEffect(() => {
    if (loading || !incomingGoalId || !myGoals.some(g => g.id === incomingGoalId)) return;
    const key = `${incomingGoalId}:${incomingShareKind || ''}:${incomingMove || ''}:${incomingMilestone || ''}`;
    if (shareEntryHandled.current === key) return;
    shareEntryHandled.current = key;
    setGoalId(incomingGoalId);
    setQuickKind(incomingShareKind==='help'?'Ask':incomingShareKind==='milestone'?'Inspire':'Invite');
    setPersonId('');
    setRole(incomingShareKind === 'help' ? 'advisor' : 'supporter');
    setScope(incomingShareKind === 'help' ? 'current_move' : 'title_only');
    const suggestedNote = incomingShareKind === 'help'
      ? (incomingMove ? `Could you help me with this Current Move: ${incomingMove}?` : 'Could you help me make progress on this Path?')
      : incomingShareKind === 'milestone' && incomingMilestone
        ? `I reached this milestone: ${incomingMilestone}. I wanted to share the moment with you.`
        : 'I wanted to share this Path with you.';
    setNote(suggestedNote.slice(0, 160));
    setShowSharePermissionEditor(false);
    setQuickOpen(true);
  }, [loading, incomingGoalId, incomingShareKind, incomingMove, incomingMilestone, myGoals]);

  function choosePerson(personId: string) {
    setPeoplePickerOpen(false);
    setQuickPersonId(personId);
  }

  function inviteSelectedPerson(personId: string) {
    setQuickPersonId(null);
    setPersonId(personId);
    setGoalId('');
    setRole('supporter');
    setScope('title_only');
    setNote('');
    setShowSharePermissionEditor(false);
    setQuickKind('Invite');
    setQuickOpen(true);
  }

  function messageSelectedPerson(personId: string, kind: 'advice' | 'encouragement' | 'help') {
    setQuickPersonId(null);
    if (!circleFeatureReady) {
      setDialog({title: 'Private messages unavailable', message: 'Circle Requests must be enabled before sending private messages. Nothing was sent.'});
      return;
    }
    startConversation(personId, kind);
  }

  function inviteToCircle(id:string) {
    setGoalId(id);setPersonId('');setRole('supporter');setScope('title_only');setNote('');setQuickKind('Invite');setShowSharePermissionEditor(false);setQuickOpen(true);
  }
  function openPathContact(item:TeamRow) {
    if(item.incoming){setHelpingPathNote('');setHelpingPath(item);return;}
    setGoalId(item.goal_id);setPersonId(item.person_id);setNote('');setQuickKind('Invite');setShowSharePermissionEditor(false);setQuickOpen(true);
  }
  function openEasyInvite() {
    setGoalId(myGoals.length===1?myGoals[0].id:'');
    setPersonId('');
    setRole('teammate');
    setScope('title_only');
    setQuickKind('Invite');
    setNote('Would you like to work on this with me?');
    setShowSharePermissionEditor(false);
    setQuickOpen(true);
  }

  function openDirectMessage(id: string) {
    if (!circleFeatureReady || !acceptedPeople.some(p => p.id === id)) {
      setDialog({
        title: 'Messages unavailable',
        message: 'Refresh Circle and confirm your connection.'
      });
      return;
    }

    setQuickPersonId(null);
    setPeoplePickerOpen(false);

    const existing = visibleCircleThreads.find(r =>
      r.sender_id === id || r.recipient_id === id
    );

    if (existing) {
      setConversationsOpen(true);
      setActiveCircleThread(existing.id);
      void loadConversations();
    } else {
      startConversation(id, 'encouragement');
    }
  }

  function startConversation(id:string, kind:'advice'|'encouragement'|'help') {
    setConversationPerson(id); setConversationKind(kind); setConversationDraft(''); setConversationOpen(true);
  }
  async function sendCircleRequest() {
    const body = conversationDraft.trim();
    if (busy || !body || !conversationPerson) return;
    setBusy(true);
    try {
      const r = await supabase.rpc('create_circle_request',{p_recipient:conversationPerson,p_kind:conversationKind,p_body:body});
      if (r.error) throw r.error;
      setConversationOpen(false);
      setConversationDraft('');
      setConversationsOpen(true);
      setGatheringsOpen(false);setNetworkOpen(false);
      const latest=await loadConversations().catch(()=>[] as CircleRequest[]);
      const sent=latest.find(x=>x.sender_id===selfId&&x.recipient_id===conversationPerson&&x.kind===conversationKind&&x.body===body);
      if(sent)setActiveCircleThread(sent.id);
      setDialog({title:'Message sent',message:'Your private message is available inside Circle. Push delivery is not confirmed.'});
    } catch(e:any) {setDialog({title:'Could not send',message:e?.message || 'Please try again.'});}
    finally {setBusy(false);}
  }
  async function sendCircleReply(requestId:string) {
    const body = (replyDrafts[requestId] || '').trim();
    if (busy || !body) return;
    setBusy(true);
    try {
      const r = await supabase.rpc('reply_circle_request',{p_request:requestId,p_body:body});
      if (r.error) throw r.error;
      setReplyDrafts(x=>({...x,[requestId]:''})); await loadConversations();
    } catch(e:any) {setDialog({title:'Could not reply',message:e?.message || 'Please try again.'});}
    finally {setBusy(false);}
  }
  // One shared account avatar, not a private Journey/Win photo.
  // Only the user may upload/edit their own photo; the existing SQL RPC controls
  // which accepted connections can discover its path.
  async function pickCirclePhoto(source: 'gallery' | 'camera') {
    if (avatarBusy) return;
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Camera permission needed', 'Allow camera access to take a Circle profile photo.');
          return;
        }
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.65,
        base64: true,
      };
      const picked = source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (picked.canceled || !picked.assets?.[0]) return;
      const base64 = picked.assets[0].base64;
      if (!base64) throw new Error('Your device did not return the photo data. Please choose another picture.');
      const bytes = avatarArrayBuffer(base64);
      if (bytes.byteLength === 0 || bytes.byteLength > 6 * 1024 * 1024) {
        throw new Error('Please choose a smaller photo (6 MB or less after editing).');
      }

      setAvatarBusy(true);
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = auth.user;
      if (!user) throw new Error('Sign in again to save your Circle photo.');

      // Verify the existing profile field BEFORE uploading so a missing
      // migration cannot leave an unused file in storage.
      const old = await supabase.from('profiles')
        .select('circle_avatar_path').eq('id', user.id).single();
      if (old.error) throw old.error;
      const oldPath: string | null = old.data?.circle_avatar_path ?? null;
      // A unique name refreshes other users' signed image URLs after editing.
      const path = `${user.id}/circle-${Date.now()}.jpg`;
      const upload = await supabase.storage.from('circle-avatars')
        .upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '300', upsert: false });
      if (upload.error) throw upload.error;

      const updated = await supabase.from('profiles')
        .update({ circle_avatar_path: path }).eq('id', user.id).select('id').single();
      if (updated.error || !updated.data) {
        // Best effort rollback; keep the previous working avatar intact.
        await supabase.storage.from('circle-avatars').remove([path]);
        throw updated.error || new Error('Your profile could not be updated.');
      }

      setAvatarRefreshKey(v => v + 1);
      // Don't delete unrelated/private photos; only the previous Circle avatar.
      if (oldPath?.startsWith(`${user.id}/`) && oldPath !== path) {
        void supabase.storage.from('circle-avatars').remove([oldPath]);
      }

      // A successful database update doesn't guarantee that signed URL
      // permissions are configured. Check the same read path used by CircleAvatar.
      const shown = await supabase.rpc('circle_member_avatar', { p_member_id: user.id });
      if (shown.error || shown.data !== path) {
        Alert.alert('Photo saved, display needs checking',
          'Your photo was saved, but Circle is not returning its file path. Check the circle_member_avatar function and storage permissions.');
        return;
      }
      const test = await supabase.storage.from('circle-avatars').createSignedUrl(path, 60);
      if (test.error || !test.data?.signedUrl) {
        Alert.alert('Photo saved, display needs checking',
          'Your photo was saved, but Circle could not create a viewing link. Check the private bucket read policy.');
        return;
      }
      Alert.alert('Circle photo updated',
        'Your photo will appear for accepted connections the next time they open or refresh their Circle.');
    } catch (e: any) {
      Alert.alert('Could not update your photo', e?.message || 'Try another picture.');
    } finally {
      setAvatarBusy(false);
    }
  }

  function editCirclePhoto() {
    if (avatarBusy) return;
    Alert.alert('YOUR CIRCLE PHOTO', 'Choose the photo other accepted Circle connections can see.', [
      { text: 'CHOOSE PHOTO', onPress: () => { void pickCirclePhoto('gallery'); } },
      { text: 'TAKE PHOTO', onPress: () => { void pickCirclePhoto('camera'); } },
      { text: 'CANCEL', style: 'cancel' },
    ]);
  }

  async function shareNewPersonCode() {
    if (!myCode) {
      Alert.alert('Invite code unavailable', 'Return to Circle and refresh before inviting someone.');
      return;
    }
    try {
      // This is an invite to connect, not an unapproved grant of goal access.
      // Do not include the selected goal, its WHY, or its current move here.
      await Share.share({
        title: "Connect on GOAL'D IN",
        message: `Let's connect on GOAL'D IN! Open this link on your phone with the app installed: ${ExpoLinking.createURL('circle', { queryParams: { invite: myCode } })}\n\nIf the link doesn't open, enter code ${myCode} in Circle → MY NETWORK → INVITE PEOPLE. Tap CONNECT; I'll approve your request. Nothing private is shared, and Inner 5 requires its own approval.`,
      });
    } catch (e: any) {
      Alert.alert('Could not share', e?.message || 'Try again or share your code manually.');
    }
  }

  // Inner 5 invitations always require a separate acceptance, even for people
  // who already accepted a broader Network connection.
  async function requestInnerByCode() {
    if (busy || innerCode.length !== 12) return;
    const submitted = innerCode;
    setBusy(true);
    try {
      const result = await supabase.rpc('request_connection', { p_code: submitted });
      if (result.error) throw result.error;
      setInnerCode('');
      await load();
      Alert.alert('Invitation sent', 'They can accept your Inner 5 request in their Circle.');
    } catch (e: any) {
      Alert.alert('Could not invite', e?.message || 'Please check the code and try again.');
    } finally { setBusy(false); }
  }

  async function requestNetworkPersonForInner(memberId: string, name: string) {
    if (busy) return;
    setBusy(true);
    try {
      // Secure RPC migration included in this ZIP. It verifies an already
      // accepted Network relationship, then creates a pending Inner 5 request.
      const result = await supabase.rpc('request_inner_from_network', { p_member_id: memberId });
      if (result.error) throw result.error;
      await load();
      Alert.alert('Invitation sent', `${name} can now accept your Inner 5 invitation.`);
    } catch (e: any) {
      const missing = e?.code === 'PGRST202' || e?.code === '42883' || /could not find the function/i.test(e?.message || '');
      Alert.alert('Could not invite', missing
        ? 'The Add from Network feature needs its included Supabase SQL upgrade. Run the SQL file, then try again.'
        : e?.message || 'Please try again.');
    } finally { setBusy(false); }
  }

  async function respondToInnerRequest(connId: string, accept: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await supabase.rpc('respond_connection', { p_conn: connId, p_accept: accept });
      if (result.error) throw result.error;
      await load();
      if (accept) {
        setAddInnerOpen(false);
        Alert.alert('Added to your Inner 5', 'This person is now in your Circle. Review what you have already chosen to share with your Inner 5.');
      }
    } catch (e: any) {
      Alert.alert('Could not complete', e?.message || 'Please try again.');
    } finally { setBusy(false); }
  }

  async function shareInnerCode() {
    if (!myCode) { Alert.alert('Code unavailable', 'Refresh your Circle and try again.'); return; }
    try {
      await Share.share({
        title: "GOAL'D IN — Inner 5 Invitation",
        message: `I'd like to add you to my Inner 5 in GOAL'D IN. Open YOU → Your Circle, tap an empty +, and enter this code: ${myCode}. I'll approve your request. Your goals and private information are never included in this invitation.`,
      });
    } catch (e: any) {
      Alert.alert('Could not share', e?.message || 'Please try again.');
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color={GOLD} size="large"/></View>;
  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* V51: one people-first surface, not a dashboard of management cards. */}
        <View style={styles.v51Header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Return to YOU" onPress={()=>router.replace('/you')} style={styles.v51IconButton}><Ionicons name="arrow-back" size={23} color={GOLD}/></Pressable>
          <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Image source={require('../assets/images/goaldin-crown-transparent.png')} style={{width:28,height:27}} resizeMode="contain"/><Text style={styles.v51Brand}>GOAL'D IN</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Circle options" onPress={()=>setCircleDetailsOpen(true)} style={styles.v51IconButton}><Ionicons name="ellipsis-horizontal" size={24} color={GOLD}/></Pressable>
        </View>
        <View style={styles.v51Utilities}>
          {([{title:'Network',icon:'people-outline',action:()=>{setNetworkOpen(v=>!v);setConversationsOpen(false);setGatheringsOpen(false);}},{title:inviteCount?`Invites ${inviteCount}`:'Invites',icon:'mail-outline',action:()=>setInviteMenuOpen(true)},{title:'Messages',icon:'chatbubbles-outline',action:()=>{setConversationsOpen(v=>!v);setNetworkOpen(false);setGatheringsOpen(false);void loadConversations();}},{title:'Style',icon:'options-outline',action:()=>setAppearanceOpen(true)}] as const).map(a=><Pressable key={a.icon} accessibilityRole="button" onPress={a.action} style={[styles.v51Utility,appearance==='simple'&&{borderColor:'#424242'}]}><Ionicons name={a.icon} size={16} color={GOLD}/><Text numberOfLines={1} style={styles.v51UtilityText}>{a.title}</Text></Pressable>)}
        </View>
        <View style={styles.v51SectionHeading}>
          <Text style={styles.v51SectionTitle}>Your Circle</Text>
          <Pressable accessibilityRole="button" onPress={()=>{setInnerCode('');setAddInnerOpen(true);}} style={styles.v51Link}><Ionicons name="person-add-outline" size={17} color={GOLD}/><Text style={styles.v51LinkText}>Invite</Text></Pressable>
        </View>
        <Text style={styles.v51Subtitle}>Surround yourself with people who help you grow.</Text>
        <View style={[styles.v51People,appearance==='signature'&&{backgroundColor:'#100E0A'}]}>
          {appearance==='signature'&&<View pointerEvents="none" style={StyleSheet.absoluteFillObject}><Image resizeMode="cover" source={require('../assets/images/circle-connection-glow.jpg')} style={styles.v51Aura}/></View>}
          <View style={orbitExpanded?[styles.circleCompactOrbit,{width:compactOrbitSize,height:compactOrbitSize+12}]:styles.v51PortraitRow}>
            {orbitExpanded&&<View pointerEvents="none" style={[styles.circleCompactRing,{left:compactCenter-compactRadius,top:compactCenter-compactRadius,width:compactRadius*2,height:compactRadius*2,borderRadius:compactRadius,borderWidth:1,borderColor:appearance==='simple'?'#615C52':'#BA944E'}]}/>}
            {Array.from({length:6},(_,slot)=>{
              const isYou=slot===3;const index=slot<3?slot:slot-1;
              if(isYou)return <Pressable key="you" accessibilityRole="button" accessibilityLabel={orbitExpanded?"Collapse your Inner Circle":"Expand your Inner Circle"} accessibilityState={{expanded:orbitExpanded}} onPress={toggleOrbit} style={orbitExpanded?[styles.v51ExpandedPerson,{left:compactCenter-36,top:compactCenter-34}]:styles.v51PortraitCell}>
                <View style={[styles.v51PortraitFrame,{width:orbitExpanded?65:portraitSize+7,height:orbitExpanded?65:portraitSize+7,borderRadius:40,borderWidth:2,borderColor:GOLD},appearance==='signature'&&{backgroundColor:'#2D2212',shadowColor:GOLD,shadowOpacity:.5,shadowRadius:7,elevation:3}]}>{selfId?<CircleAvatar key={`you-avatar-${avatarRefreshKey}`} memberId={selfId} name="You" size={orbitExpanded?59:portraitSize+1}/>:<Ionicons name="person" color={GOLD} size={23}/>}</View>
                <Text style={styles.v51YouLabel}>YOU {orbitExpanded?'−':'+'}</Text>
              </Pressable>;
              const person=acceptedInner[index];const signal=person?signalFor(person.member_id):undefined;
              const signalColor=signal==='help'?'#81CBE7':signal==='invite'?'#C7A0EB':signal==='milestone'?'#F2C967':'#91D5A1';
              const size=orbitExpanded?58:portraitSize;
              return <Pressable key={person?.member_id||`open-${index}`} accessibilityRole="button" accessibilityLabel={person?`Connect with ${person.display_name||'your friend'}${signal?`, recent ${signal} update`:''}`:'Add a trusted person'} onLongPress={person?()=>setDragPerson({id:person.member_id,name:person.display_name||'Friend'}):undefined} onPress={()=>person?setQuickPersonId(person.member_id):(setInnerCode(''),setAddInnerOpen(true))} style={orbitExpanded?[styles.v51ExpandedPerson,compactSlots[index]]:styles.v51PortraitCell}>
                <View style={[styles.v51PortraitFrame,{width:size+4,height:size+4,borderRadius:(size+4)/2},!person&&{borderColor:'#6B5B3C',backgroundColor:'#171717'},signal&&{borderColor:signalColor},signal&&appearance==='signature'&&{shadowColor:signalColor,shadowOpacity:.85,shadowRadius:8,elevation:4}]}>
                  {person?<CircleAvatar memberId={person.member_id} name={person.display_name||'Friend'} size={size}/>:<Ionicons name="add" size={24} color={GOLD}/>}
                  {signal&&<View style={[styles.v51Signal,{borderColor:signalColor}]}><Ionicons name={signal==='help'?'hand-left':signal==='invite'?'mail':signal==='milestone'?'trophy':signal==='group'?'people':'chatbubble'} size={12} color={signalColor}/></View>}
                </View>
                <Text style={styles.v51PortraitName} numberOfLines={1}>{person?.display_name?.trim().split(/\s+/)[0]||'Add'}</Text>
              </Pressable>;
            })}
          </View>
          <Text style={[styles.muted,{textAlign:'center',fontSize:11,marginTop:3}]}>{orbitExpanded?'Tap a person to connect · hold a photo to invite':'Tap YOU to expand your Inner 5'}</Text>
          {orbitExpanded&&<View style={{flexDirection:'row',justifyContent:'center',gap:12,flexWrap:'wrap'}}><Pressable accessibilityRole="button" onPress={editCirclePhoto} disabled={avatarBusy} style={styles.v51Link}><Text style={styles.v51LinkText}>Edit photo</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>setProgressSignal(v=>v+1)} style={styles.v51Link}><Ionicons name="trophy-outline" color={GOLD} size={16}/><Text style={styles.v51LinkText}>My progress</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>setPeoplePickerOpen(true)} style={styles.v51Link}><Text style={styles.v51LinkText}>Ask someone</Text></Pressable></View>}
        </View>
        <Pressable accessibilityRole="button" onPress={()=>setComposeSignal(v=>v+1)} style={styles.v51Composer}><Ionicons name="create-outline" color={GOLD} size={23}/><Text style={styles.v51ComposerText}>Share, ask for help, invite or celebrate…</Text><Ionicons name="image-outline" color={GOLD} size={23}/></Pressable>
        {circleFeatureReady&&visibleCircleThreads.some(r=>isCoordinationThread(r))&&!conversationsOpen&&<Pressable accessibilityRole="button" onPress={()=>{setConversationsOpen(true);setGatheringsOpen(false);setNetworkOpen(false);const first=visibleCircleThreads.find(r=>isCoordinationThread(r));if(first)setActiveCircleThread(first.id);void loadConversations();}} style={styles.v51Link}><Ionicons name="hand-left-outline" color={GOLD} size={18}/><Text style={styles.v51LinkText}>Follow through on plans &amp; help</Text></Pressable>}
        {/* V48B: direct routes to existing permissioned social actions. */}
        {(conversationsOpen||gatheringsOpen)&&<View style={[styles.card,{gap:8}]}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={styles.cardTitle}>{conversationsOpen?'MESSAGES':"GOAL'D IN TOGETHER"}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close panel" onPress={()=>{setConversationsOpen(false);setGatheringsOpen(false);}} style={styles.v51IconButton}><Ionicons name="close" color={GOLD} size={22}/></Pressable></View>
          {conversationsOpen && <View style={{gap:8}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={[styles.smallCap,{flex:1}]}>PRIVATE CONVERSATIONS</Text><Pressable accessibilityRole="button" accessibilityLabel="Refresh messages" onPress={()=>void loadConversations()}><Ionicons name="refresh-outline" size={23} color={GOLD}/></Pressable></View>
            {!circleFeatureReady?<Text style={styles.muted}>Messages are unavailable. Try refreshing.</Text>:visibleCircleThreads.length===0?<Text style={styles.muted}>No conversations yet. Choose someone to start.</Text>:<ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{maxHeight:400}} contentContainerStyle={{gap:7}}>{visibleCircleThreads.map(r=>{
              const person=acceptedPeople.find(p=>p.id===(r.sender_id===selfId?r.recipient_id:r.sender_id));
              const opened=activeCircleThread===r.id;const workout=decodeWorkout(r.body);
              return <View key={r.id} style={[styles.pathCard,{padding:9,gap:7}]}>
                <Pressable accessibilityRole="button" accessibilityState={{expanded:opened}} onPress={()=>setActiveCircleThread(v=>v===r.id?'':r.id)} style={{flexDirection:'row',gap:9,alignItems:'center'}}>
                  {person&&<CircleAvatar memberId={person.id} name={person.name} size={34}/>}
                  <View style={{flex:1}}><Text style={styles.cardTitle}>{person?.name||'Connection'}</Text><Text style={styles.muted} numberOfLines={1}>{r.sender_id===selfId?'You: ':''}{workout?`Shared workout: ${workout.name}`:r.body}</Text></View><Ionicons name={opened?'chevron-up':'chevron-down'} size={18} color={GOLD}/>
                </Pressable>
                {opened&&<View style={{gap:8}}>
                  {workout?<><Text style={styles.muted}>{workout.name} · {describeWorkout(workout)}</Text><GoldButton title="REVIEW WORKOUT IN LIVE" muted onPress={()=>router.push({pathname:'/workout-live',params:{workoutImport:encodeWorkout(workout)}} as any)}/></>:<GoalDinEmojiText value={r.body} style={styles.muted}/>}
                  {r.body.startsWith('Shared experience: ') && (
                    <SharedExperienceCard requestId={r.id} ownerId={selfId}/>
                  )}
                  {circleReplies.filter(reply=>reply.request_id===r.id).map(reply=><View key={reply.id} style={{backgroundColor:'#211D15',borderRadius:10,padding:8}}><Text style={styles.smallCap}>{reply.sender_id===selfId?'YOU':person?.name||'Connection'}</Text><GoalDinEmojiText value={reply.body} style={styles.muted}/></View>)}
                  {!workout&&isCoordinationThread(r)&&<CircleFollowThrough key={`${selfId}:${r.id}`} requestId={r.id} selfId={selfId}/>}
                  <TextInput accessibilityLabel="Write a private reply" multiline maxLength={1000} value={replyDrafts[r.id]||''} onChangeText={value=>setReplyDrafts(old=>({...old,[r.id]:value}))} placeholder="Write a reply…" placeholderTextColor="#847E74" style={styles.input}/>
                  <GoldButton title="SEND REPLY" muted disabled={busy||!(replyDrafts[r.id]||'').trim()} onPress={()=>void sendCircleReply(r.id)}/>
                </View>}
              </View>;
            })}</ScrollView>}
            <GoldButton title="MESSAGE SOMEONE" muted onPress={()=>setPeoplePickerOpen(true)}/>
          </View>}
          {gatheringsOpen && <CircleGatherings people={acceptedPeople.map(p=>({id:p.id,name:p.name}))}/>}
        </View>}
        {/* GOALDIN V31 NETWORK HUB: accessible alongside, not replacing, the Inner 5. */}
        {(networkOpen||!!safeInviteCode)&&<CircleNetworkHub
          initialInviteCode={safeInviteCode}
          people={acceptedNetwork.filter(p => !inner.some(i => i.member_id === p.member_id))
            .map(p => ({ id: p.member_id, name: p.display_name || 'Connection' }))}
          innerCount={acceptedInner.length}
          incomingInner={inner.filter(p => p.status === 'pending' && p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          outgoingInner={inner.filter(p => p.status === 'pending' && !p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          incomingNetwork={network.filter(p => p.status === 'pending' && p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          outgoingNetwork={network.filter(p => p.status === 'pending' && !p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          networkReady={networkReady}
          busy={busy}
          myCode={myCode}
          onSelectPerson={setQuickPersonId}
          onOpenInner={() => { setInnerCode(''); setAddInnerOpen(true); }}
          onInviteToInner={requestNetworkPersonForInner}
          onAcceptInner={respondToInnerRequest}
          onRespondNetwork={(id, accept) => run(() => supabase.rpc('respond_network_connection', {
            p_conn: id, p_accept: accept,
          }))}
          onCancelNetwork={(id) => run(() => supabase.rpc('remove_network_connection', { p_conn: id }))}
          onRequestNetwork={(personCode) => run(() => supabase.rpc('request_network_connection', {
            p_code: personCode,
          }), 'Connection requested. They can accept it directly from their Circle.')}
          onShareInvite={() => void shareNewPersonCode()}
        />}
        {networkReady && !loading && !error && <View style={styles.v51Goals}>
          <View style={styles.v51SectionHeading}><Text style={styles.v51SectionTitle}>Goal Circles</Text><Pressable accessibilityRole="button" accessibilityState={{expanded:pathCirclesOpen}} onPress={()=>setPathCirclesOpen(v=>!v)} style={styles.v51Link}><Text style={styles.v51LinkText}>{pathCirclesOpen?'Close':'View all'}</Text><Ionicons name={pathCirclesOpen?'chevron-up':'chevron-forward'} color={GOLD} size={16}/></Pressable></View>
          {!pathCirclesOpen&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:9,paddingBottom:2}}>
            {joinedGoals.map(g=>{const members=team.filter(t=>!t.incoming&&t.goal_id===g.id&&t.status==='accepted');const pending=team.filter(t=>!t.incoming&&t.goal_id===g.id&&t.status==='pending').length;const art=goalCircleArt(g.title);return <Pressable key={g.id} accessibilityRole="button" onPress={()=>{setPathCirclesOpen(true);setExpandedCircle(g.id);}} style={[styles.v51GoalCard,appearance==='simple'&&{borderColor:'#424242'}]}>
              {appearance==='signature'?<View style={styles.v51GoalArt}><Image source={art} style={[StyleSheet.absoluteFillObject,{width:'100%',height:'100%'}]} resizeMode="cover"/><View style={styles.v51GoalArtShade}/><Text style={styles.v51GoalName} numberOfLines={2}>{g.title}</Text></View>:<View style={{padding:10,gap:5}}><Ionicons name="flag-outline" color={GOLD} size={20}/><Text style={styles.v51GoalName} numberOfLines={2}>{g.title}</Text></View>}
              <View style={styles.v51GoalMembers}>{members.slice(0,3).map(m=><CircleAvatar key={m.invite_id} memberId={m.person_id} name={m.person_name||'Connection'} size={25}/>)}<Text style={styles.v51GoalMeta}>{members.length?`${members.length} joined`: `${pending} pending`}</Text></View>
            </Pressable>})}
            {helpingOthers.map(t=><Pressable key={t.invite_id} accessibilityRole="button" onPress={()=>openPathContact(t)} style={[styles.v51GoalCard,appearance==='simple'&&{borderColor:'#424242'}]}>{appearance==='signature'?<View style={styles.v51GoalArt}><Image source={goalCircleArt(t.goal_title)} style={[StyleSheet.absoluteFillObject,{width:'100%',height:'100%'}]} resizeMode="cover"/><View style={styles.v51GoalArtShade}/><Text style={styles.v51GoalName} numberOfLines={2}>{t.goal_title}</Text></View>:<View style={{padding:10,gap:5}}><Ionicons name="people-outline" color={GOLD} size={20}/><Text style={styles.v51GoalName} numberOfLines={2}>{t.goal_title}</Text></View>}<View style={styles.v51GoalMembers}><CircleAvatar memberId={t.person_id} name={t.person_name||'Connection'} size={25}/><Text numberOfLines={1} style={styles.v51GoalMeta}>Helping · {t.person_name}</Text></View></Pressable>)}
            <Pressable accessibilityRole="button" onPress={openEasyInvite} style={[styles.v51GoalCard,styles.v51AddGoal]}><Ionicons name="add-circle-outline" size={29} color={GOLD}/><Text style={styles.v51LinkText}>Invite to a goal</Text></Pressable>
            {!joinedGoals.length&&!helpingOthers.length&&<Text style={[styles.muted,{width:156,alignSelf:'center'}]}>Invite someone to a Path when you want support.</Text>}
          </ScrollView>}
          {pathCirclesOpen&&<><Text style={styles.muted}>Your Paths — private until you choose to share. Select a Path to invite someone or see its Circle.</Text>
            {[...myGoals].sort((a,b)=>Number(b.id===focusPathId)-Number(a.id===focusPathId)).map(g=>{const members=team.filter(t=>!t.incoming&&t.goal_id===g.id);const accepted=members.filter(t=>t.status==='accepted');const pending=members.filter(t=>t.status==='pending');return <View key={g.id} style={[styles.pathCard,{padding:10,gap:7}]}>
              <Pressable accessibilityRole="button" accessibilityState={{expanded:expandedCircle===g.id}} onPress={()=>setExpandedCircle(x=>x===g.id?'':g.id)}><Text style={styles.cardTitle}>{g.title}</Text><Text style={styles.muted}>{accepted.length} connected · {pending.length} pending</Text></Pressable>
              <View style={{flexDirection:'row',alignItems:'center',gap:6,flexWrap:'wrap'}}>{accepted.slice(0,5).map(t=><Pressable key={t.invite_id} accessibilityRole="button" accessibilityLabel={`Contact ${t.person_name}`} onPress={()=>openPathContact(t)}><CircleAvatar memberId={t.person_id} name={t.person_name||'Connection'} size={34}/></Pressable>)}<Pressable accessibilityRole="button" accessibilityLabel={`Invite to ${g.title}`} onPress={()=>inviteToCircle(g.id)}><Ionicons name="person-add-outline" size={25} color={GOLD}/></Pressable></View>
              {expandedCircle===g.id&&<>{members.map(t=><Pressable key={t.invite_id} accessibilityRole="button" onPress={()=>t.status==='pending'?setPendingPathOpen(true):openPathContact(t)}><Text style={styles.muted}>{t.person_name} · {t.role} · {t.status==='pending'?'Awaiting acceptance':t.access_scope==='title_only'?'Title only':'Title + Current Move'}</Text></Pressable>)}<GoldButton title="INVITE TO THIS PATH" muted onPress={()=>inviteToCircle(g.id)}/><GoldButton title="VIEW PATH" muted onPress={()=>router.push(`/goal/${g.id}` as any)}/></>}
            </View>;})}
            {!myGoals.length&&<Text style={styles.muted}>Your active Paths will appear here.</Text>}
            {helpingOthers.length>0&&<><Text style={styles.smallCap}>CIRCLES YOU HELP</Text>{helpingOthers.map(t=><Pressable accessibilityRole="button" key={t.invite_id} onPress={()=>openPathContact(t)} style={{paddingVertical:6}}><Text style={styles.cardTitle}>{t.goal_title}</Text><Text style={styles.muted}>{t.person_name} · {t.role}</Text></Pressable>)}</>}
            <Text style={styles.muted}>Only your own accepted and pending invitations are shown. Other people's private Circle members are not visible.</Text>
          </>}
        </View>}
        {conversationsOpen&&circleFeatureReady&&!loading&&!error&&visibleCircleThreads.some(r=>r.recipient_id===selfId&&decodeWorkout(r.body))&&<View style={[styles.card,{gap:8}]}><Text style={styles.cardTitle}>WORKOUTS SHARED WITH YOU</Text>{visibleCircleThreads.filter(r=>r.recipient_id===selfId&&decodeWorkout(r.body)).slice(0,8).map(r=>{const t=decodeWorkout(r.body)!;return <View key={r.id} style={{gap:5}}><Text style={styles.muted}>{acceptedPeople.find(p=>p.id===r.sender_id)?.name||'Connection'} · {t.name} · {describeWorkout(t)}</Text><GoldButton title="OPEN IN LIVE" muted onPress={()=>router.push({pathname:'/workout-live',params:{workoutImport:encodeWorkout(t)}} as any)}/></View>;})}</View>}
        <View onLayout={e=>{feedY.current=e.nativeEvent.layout.y;}}>
        <CirclePeopleFeed
          key={selfId}
          selfId={selfId}
          appearance={appearance}
          composeSignal={composeSignal}
          compact
          progressSignal={progressSignal}
          onVisiblePosts={setPersonPosts}
          personFilter={feedPerson}
          onClearPersonFilter={()=>setFeedPerson('')} 
          onOpenPerson={id=>{if(acceptedPeople.some(p=>p.id===id))setQuickPersonId(id);}}
          onEditPhoto={editCirclePhoto}
          avatarRefreshKey={avatarRefreshKey}
          onDoNow={()=>router.push('/quick-action' as any)}
          inner={acceptedInner.map(p => ({ id: p.member_id, name: p.display_name || 'Friend' }))}
          friends={acceptedNetwork.filter(p => !acceptedInner.some(i => i.member_id === p.member_id))
            .map(p => ({ id: p.member_id, name: p.display_name || 'Friend' }))}
          goals={myGoals}
          invitations={incomingInvites.map(i => ({invite_id:i.invite_id,
            person_name:i.person_name || 'A friend',goal_title:i.goal_title}))}
          onReviewInvites={() => setPathInvitesOpen(true)}
          onSharePath={openEasyInvite}
          onOpenNetwork={() => { setManageOpen(true); setPanel('network'); }}
          onEncourage={(memberId, message) => {
            if (!circleFeatureReady || !acceptedPeople.some(p=>p.id===memberId)) {
              setDialog({title:'Private messages unavailable',message:'An accepted connection is required. Nothing was sent.'});return;
            }
            startConversation(memberId,'encouragement');setConversationDraft(message);
          }}
          onOfferHelp={(memberId, message, kind) => {
            if (!circleFeatureReady || !acceptedPeople.some(p=>p.id===memberId)) {
              setDialog({title:'Private messages unavailable',
                message:'The Circle Requests feature must be enabled before a message can be sent.'});
              return;
            }
            startConversation(memberId, 'help');
            setConversationDraft(kind==='group'?`I'm interested in your plan: "${message.slice(0,115)}". What are the details?`:`Hi! I saw your update: "${message.slice(0,115)}". I'd like to help. What would be useful?`);
          }}
        />
        </View>
         <Pressable accessibilityRole="button" style={styles.manageToggle} onPress={()=>setManageOpen(v=>!v)}>
          <Text style={styles.manageToggleText}>{manageOpen?'HIDE CONNECTIONS':'NETWORK & SHARED PATHS'}</Text>
          <Ionicons name={manageOpen?'chevron-up':'chevron-down'} color="#FFD46B" size={18}/>
        </Pressable>
        {manageOpen && <View style={styles.segments}>
          <Segment label="INNER 5" active={panel==='inner'} onPress={()=>setPanel('inner')}/>
          <Segment label="NETWORK" active={panel==='network'} onPress={()=>setPanel('network')}/>
          <Segment label="SHARED PATHS" active={panel==='teams'} onPress={()=>setPanel('teams')}/>
        </View>}
        {!!error && <View style={styles.notice}>
          <Text style={styles.muted}>{error}</Text>
          <GoldButton title="RETRY" muted onPress={() => { setLoading(true); void load(); }}/>
        </View>}

        {manageOpen && panel === 'inner' && (
          <>
            <View style={styles.hint}>
              <Text style={styles.hintTitle}>Your closest people · {acceptedInner.length}/5</Text>
              <Text style={styles.muted}>Your five trusted anchors for encouragement and accountability. The original invitation and sharing controls remain below.</Text>
            </View>
            <Heading title="YOUR INNER 5" description="Manage your closest connections and the invitations below." />
            <SocialCircle />
          </>
        )}

        {manageOpen && panel === 'network' && networkReady && (
          <>
            <Heading title={`YOUR NETWORK · ${acceptedNetwork.length}`} description="Beyond your five closest people. Every connection requires acceptance." />
            <View style={styles.card}>
              <Text style={styles.smallCap}>INVITE A CONNECTION</Text>
              <Text style={styles.muted}>Share your code privately. Enter someone else's code to ask to connect.</Text>
              <Text style={styles.inviteCode}>{(myCode.match(/.{1,4}/g) || []).join(' ') || '—'}</Text>
              <GoldButton title="SHARE MY CODE" muted disabled={!myCode} onPress={() => void Share.share({ message: `Connect with me on GOAL'D IN. Open YOU → Your Circle → Network and enter my code: ${myCode}` })}/>
              <View style={styles.formRow}>
                <TextInput style={[styles.input, { flex: 1 }]} value={code} onChangeText={v => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12))} placeholder="Their 12-character code" placeholderTextColor="#847E74" autoCapitalize="characters"/>
                <GoldButton title="REQUEST" disabled={busy || code.length!==12} onPress={() => void run(() => supabase.rpc('request_network_connection',{p_code:code}), 'Connection requested. They choose whether to accept.').then(ok => { if (ok) setCode(''); })}/>
              </View>
            </View>
            {network.filter(n => n.status === 'pending').map(n => (
              <View key={n.conn_id} style={styles.card}>
                <Text style={styles.smallCap}>{n.incoming ? 'NEW REQUEST' : 'AWAITING ACCEPTANCE'}</Text>
                <Text style={styles.cardTitle}>{n.display_name || 'Member'}</Text>
                {n.incoming ? <View style={styles.formRow}>
                  <GoldButton title="ACCEPT" disabled={busy} onPress={() => void run(() => supabase.rpc('respond_network_connection',{p_conn:n.conn_id,p_accept:true}))}/>
                  <GoldButton title="DECLINE" muted disabled={busy} onPress={() => void run(() => supabase.rpc('respond_network_connection',{p_conn:n.conn_id,p_accept:false}))}/>
                </View> : <GoldButton title="CANCEL REQUEST" muted disabled={busy} onPress={() => void run(() => supabase.rpc('remove_network_connection',{p_conn:n.conn_id}))}/>}
              </View>
            ))}
            {acceptedNetwork.length === 0 && <View style={styles.hint}><Text style={styles.hintTitle}>Quality before quantity.</Text><Text style={styles.muted}>Invite one person who can encourage or help with a goal. No public feed or stranger discovery.</Text></View>}
            {acceptedNetwork.map(n => (
              <View key={n.conn_id} style={styles.card}>
                <View style={styles.formRow}>
                  <CircleAvatar memberId={n.member_id} name={n.display_name || 'Connection'} size={45}/>
                  <View style={{ flex: 1 }}><Text style={styles.cardTitle}>{n.display_name || 'Connection'}</Text>
                    {n.tagline ? <Text style={styles.muted}>{n.tagline}</Text> : null}
                  </View>
                </View>
                {n.available_to_help ? <>
                  <Text style={styles.smallCap}>THEY'VE CHOSEN TO OFFER</Text>
                  <Text style={styles.muted}>{n.help_modes.length ? n.help_modes.map(m => HELP_MODES.find(x=>x.id===m)?.label||m).join(' · ') : 'Open to requests'}</Text>
                  {n.help_topics.length ? <Text style={[styles.muted,{marginTop:5}]}>Areas: {n.help_topics.join(' · ')}</Text> : null}
                </> : <Text style={styles.muted}>No help preferences shared. You can still ask if they want to join a goal.</Text>}
                <GoldButton title="INVITE TO A GOAL" muted onPress={() => { setPersonId(n.member_id); setInviteSource('network'); setInviteOpen(true); setPanel('teams'); }}/>
                <Pressable onPress={() => Alert.alert('Remove connection', `Remove ${n.display_name || 'this person'} and revoke their goal-team access?`, [
                  {text:'Cancel',style:'cancel'},
                  {text:'Remove',style:'destructive',onPress:()=>void run(()=>supabase.rpc('remove_network_connection',{p_conn:n.conn_id}))},
                ])}><Text style={styles.danger}>REMOVE CONNECTION</Text></Pressable>
              </View>
            ))}
            <Heading title="WHAT YOU ALLOW" description="Other accepted contacts may see this only if you opt in. They never gain access to your private goals automatically."/>
            <View style={styles.card}>
              <View style={[styles.formRow,{justifyContent:'space-between'}]}>
                <View style={{flex:1}}><Text style={styles.cardTitle}>I'm open to helping</Text><Text style={styles.muted}>Share these preferences with accepted network contacts</Text></View>
                <Switch value={prefs.available_to_help} onValueChange={available_to_help=>setPrefs(p=>({...p,available_to_help}))} trackColor={{false:'#35302A',true:'#A68A4F'}} thumbColor={GOLD}/>
              </View>
              <Pressable onPress={() => setEditOffer(v=>!v)} style={{marginTop:15}}><Text style={styles.link}>{editOffer?'HIDE OPTIONS  −':'EDIT HELP PREFERENCES  +'}</Text></Pressable>
              {editOffer && <>
                <Text style={[styles.smallCap,{marginTop:18}]}>AREAS I'M COMFORTABLE HELPING WITH</Text>
                <View style={styles.chips}>{[...new Set([...TOPICS,...prefs.help_topics])].map(t => <SelectChip key={t} label={t} on={prefs.help_topics.includes(t)} onPress={()=>toggleTopic(t)}/>)}</View>
                <View style={styles.formRow}><TextInput style={[styles.input,{flex:1}]} value={newTopic} onChangeText={setNewTopic} placeholder="Add an area" placeholderTextColor="#847E74" maxLength={32}/><GoldButton title="ADD" muted onPress={()=>{const t=newTopic.trim();if(t&&!prefs.help_topics.includes(t)) toggleTopic(t);setNewTopic('');}}/></View>
                <Text style={[styles.smallCap,{marginTop:18}]}>HOW I'M HAPPY TO HELP</Text>
                <View style={styles.chips}>{HELP_MODES.map(m=><SelectChip key={m.id} label={m.label} on={prefs.help_modes.includes(m.id)} onPress={()=>toggleMode(m.id)}/>)}</View>
              </>}
              <GoldButton title="SAVE WHAT I ALLOW" disabled={busy} onPress={() => void run(() => supabase.rpc('save_network_preferences',{p_available:prefs.available_to_help,p_topics:prefs.help_topics,p_modes:prefs.help_modes}), 'Your help preferences were saved.')}/>
            </View>
          </>
        )}

        {manageOpen && panel === 'teams' && networkReady && (
          <>
            <View style={styles.teamHero}>
              <View style={styles.teamHeroIcon}><Ionicons name="hand-left-outline" color={GOLD} size={26}/></View>
              <Text style={styles.teamHeroKicker}>BETTER TOGETHER</Text>
              <Text style={styles.teamHeroTitle}>Shared Paths.</Text>
              <Text style={styles.teamHeroDescription}>Real people. Real help. One meaningful step at a time. Each invitation belongs to a specific goal, and sharing is always a choice.</Text>
              <View style={styles.teamSummaryRow}>
                <View style={styles.teamSummary}><Text style={styles.teamSummaryNumber}>{helpingMe.length}</Text><Text style={styles.teamSummaryLabel}>HELPING ME</Text></View>
                <View style={styles.teamSummary}><Text style={styles.teamSummaryNumber}>{helpingOthers.length}</Text><Text style={styles.teamSummaryLabel}>I'M HELPING</Text></View>
                <View style={styles.teamSummary}><Text style={styles.teamSummaryNumber}>{incomingInvites.length}</Text><Text style={styles.teamSummaryLabel}>REQUESTS</Text></View>
              </View>
            </View>
            <View style={styles.hint}>
              <Text style={styles.hintTitle}>Invite someone into one goal.</Text>
              <Text style={styles.muted}>They will only see the goal's title, or the current move if you explicitly allow it. No private WHY, notes, health data, images, or other goals.</Text>
              <GoldButton title={inviteOpen?'CLOSE INVITATION':'INVITE A PERSON'} onPress={()=>{
                setInviteOpen(v => !v);
                if (inviteOpen) { setInviteSource(null); setGoalPickerOpen(false); }
              }} muted={!inviteOpen}/>
            </View>
            {inviteOpen && <View style={styles.card}>
              <Text style={styles.smallCap}>1 · WHO WOULD YOU LIKE TO INVITE?</Text>
              <Pressable accessibilityRole="button" accessibilityState={{selected:inviteSource==='network'}}
                onPress={()=>setInviteSource('network')} style={[styles.choiceCard,inviteSource==='network' && styles.choiceOn]}>
                <View style={styles.choiceTitleRow}><Ionicons name="people-outline" color={GOLD} size={21}/><Text style={styles.cardTitle}>Choose from My Network</Text></View>
                <Text style={styles.muted}>Invite someone you've already connected with to a particular goal.</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{selected:inviteSource==='new'}}
                onPress={()=>setInviteSource('new')} style={[styles.choiceCard,inviteSource==='new' && styles.choiceOn]}>
                <View style={styles.choiceTitleRow}><Ionicons name="person-add-outline" color={GOLD} size={21}/><Text style={styles.cardTitle}>Invite Someone New</Text></View>
                <Text style={styles.muted}>Share your private connection code. You can invite them to a goal after you both accept the connection.</Text>
              </Pressable>
              {inviteSource==='new' && <View style={styles.inviteNewInfo}>
                <Text style={styles.smallCap}>YOUR PRIVATE CONNECTION CODE</Text>
                <Text selectable style={styles.inviteCode}>{(myCode.match(/.{1,4}/g)||[]).join(' ') || 'UNAVAILABLE'}</Text>
                <GoldButton title="SHARE CONNECTION INVITE" disabled={!myCode} onPress={()=>void shareNewPersonCode()}/>
                <Text style={styles.muted}>They'll need the current GOAL'D IN app and their own account to request a connection. When you accept, return here and select them from My Network to send the goal-specific invitation. No goal details are included in the shared code.</Text>
                <GoldButton muted title="VIEW CONNECTION REQUESTS" onPress={()=>{setInviteOpen(false);setInviteSource(null);setPanel('network');}}/>
              </View>}
              {inviteSource==='network' && <>
                <Text style={[styles.smallCap,{marginTop:18}]}>2 · CHOOSE YOUR PERSON</Text>
                {acceptedPeople.length===0 && <View style={styles.inviteNewInfo}>
                  <Text style={styles.muted}>No accepted connections yet. Invite someone new now. After they request a connection and you accept, they'll appear here.</Text>
                  <GoldButton title="INVITE SOMEONE NEW" onPress={()=>setInviteSource('new')}/>
                </View>}
                {acceptedPeople.length>0 && <View style={styles.chips}>{acceptedPeople.map(p => <SelectChip key={p.id} label={`${p.name} · ${p.kind}`} on={personId===p.id} onPress={()=>setPersonId(p.id)}/>)}</View>}
              </>}
              {inviteSource==='network' && selectedPerson && <>
                <Text style={[styles.smallCap,{marginTop:18}]}>3 · CHOOSE ONE GOAL</Text>
                <Pressable accessibilityRole="button" onPress={()=>setGoalPickerOpen(v=>!v)} style={styles.goalSelector}>
                  <Text style={styles.goalSelectorText} numberOfLines={2}>{selectedGoal?.title || 'Select an active goal'}</Text>
                  <Ionicons name={goalPickerOpen?'chevron-up':'chevron-down'} size={18} color={GOLD}/>
                </Pressable>
                {goalPickerOpen && <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.goalChoices}>
                  {myGoals.map(g => <Pressable key={g.id} accessibilityRole="button" onPress={()=>{setGoalId(g.id);setGoalPickerOpen(false);}} style={[styles.goalChoice,goalId===g.id && styles.goalChoiceSelected]}>
                    <Ionicons name={goalId===g.id?'radio-button-on':'radio-button-off'} color={GOLD} size={18}/>
                    <Text style={styles.goalChoiceText}>{g.title}</Text>
                  </Pressable>)}
                  {myGoals.length===0 && <Text style={styles.muted}>Create an active goal first.</Text>}
                </ScrollView>}
                <Text style={[styles.smallCap,{marginTop:17}]}>4 · HOW CAN THEY HELP?</Text>
              <View style={styles.chips}>
                <SelectChip label="Encourage" on={role==='supporter'} onPress={()=>setRole('supporter')}/>
                <SelectChip label="Advise" on={role==='advisor'} onPress={()=>setRole('advisor')}/>
                <SelectChip label="Collaborate (view only)" on={role==='teammate'} onPress={()=>setRole('teammate')}/>
              </View>
              <Text style={[styles.smallCap,{marginTop:17}]}>5 · WHAT CAN THEY SEE?</Text>
              <View style={styles.chips}>
                <SelectChip label="Goal title only" on={scope==='title_only'} onPress={()=>setScope('title_only')}/>
                <SelectChip label="Goal + current move" on={scope==='current_move'} onPress={()=>setScope('current_move')}/>
              </View>
              <Text style={styles.muted}>They won't be able to edit your goal or see your full history. You can remove access at any time.</Text>
              <Text style={[styles.smallCap,{marginTop:17}]}>6 · OPTIONAL MESSAGE</Text>
              <TextInput style={[styles.input,{minHeight:72,textAlignVertical:'top'}]} multiline value={note} onChangeText={setNote} maxLength={160} placeholder="What would you like help with?" placeholderTextColor="#847E74"/>
              <GoldButton title="REVIEW & SEND INVITATION" disabled={busy || !selectedGoal || !selectedPerson} onPress={()=>Alert.alert('Invite to this goal?',
                `${selectedPerson?.name}\nGoal: ${selectedGoal?.title}\nRole: ${role}\nCan see in Path: ${scope==='title_only'?'Goal title only':'Goal title and current move'}\nMessage they receive: ${note.trim() || '(none)'}\n\nThe message is visible to the recipient even with title-only access. No other private Path data is granted.`,[
                {text:'Cancel',style:'cancel'},
                {text:'SEND INVITATION',onPress:()=>void run(()=>supabase.rpc('invite_goal_teammate',{p_goal:goalId,p_member:personId,p_role:role,p_scope:scope,p_note:note}), 'Invitation sent. They must approve before any additional goal information is available.').then(ok=>{if(ok){setInviteOpen(false);setNote('');}})},
              ])}/>
              </>}
            </View>}
            <Heading title="YOUR SHARED PATHS" description="See the people, the purpose, and your next opportunity to help."/>
            {incomingInvites.length > 0 && <View style={styles.requestBanner}>
              <Ionicons name="mail-unread-outline" color={GOLD} size={22}/>
              <View style={{flex:1}}><Text style={styles.requestTitle}>{incomingInvites.length} invitation{incomingInvites.length === 1 ? '' : 's'} waiting for you</Text><Text style={styles.muted}>Choose whether you'd like to be part of these Paths.</Text></View>
            </View>}
            {team.length===0 && <View style={styles.emptyPaths}>
              <Ionicons name="people-circle-outline" color={GOLD} size={40}/>
              <Text style={styles.emptyPathsTitle}>Great things don't have to happen alone.</Text>
              <Text style={styles.muted}>Invite someone you trust to encourage, advise, or lend a hand on one of your Paths.</Text>
              <GoldButton title="INVITE SOMEONE TO A PATH" onPress={() => { setInviteOpen(true); setInviteSource('network'); }}/>
            </View>}
            {[...incomingInvites, ...helpingOthers, ...helpingMe, ...outgoingInvites].map(item=> (
              <View key={item.invite_id} style={styles.pathCard}>
                <View style={styles.pathPersonRow}>
                  <CircleAvatar memberId={item.person_id} name={item.person_name || 'Connection'} size={54}/>
                  <View style={{flex:1}}>
                    <Text style={styles.pathRelationship}>{item.status === 'pending' ? (item.incoming ? 'INVITED TO HELP' : 'INVITATION SENT') : item.incoming ? "YOU'RE HELPING" : 'HELPING YOU'}</Text>
                    <Text style={styles.pathPersonName}>{item.person_name || 'Connection'}</Text>
                  </View>
                  <Ionicons name={item.status === 'pending' ? 'time-outline' : 'checkmark-circle-outline'} color={item.status === 'pending' ? DIM : GOLD} size={22}/>
                </View>
                <View style={styles.pathDivider}/>
                <Text style={styles.smallCap}>{item.incoming?'YOU WERE INVITED':item.status==='pending'?'WAITING FOR ACCEPTANCE':'GOAL CONNECTION'}</Text>
                <Text style={styles.pathGoalTitle}>{item.goal_title}</Text>
                <Text style={styles.pathRole}>{item.role === 'advisor' ? 'Advice and ideas' : item.role === 'teammate' ? 'Working together' : 'Encouragement and support'}</Text>
                <Text style={[styles.muted,{marginTop:5}]}>Allowed: {item.access_scope==='title_only'?'Goal title only':'Goal title and current move'}</Text>
                {item.invitation_note ? <Text style={[styles.muted,{marginTop:7}]}>“{item.invitation_note}”</Text> : null}
                {item.incoming && item.status==='accepted' && item.access_scope==='current_move' ?
                  <Text style={[styles.muted,{marginTop:7}]}>Current move: {teamMoves.find(x=>x.goal_id===item.goal_id)?.move_title || 'Not set yet'}</Text> : null}
                {item.status === 'accepted' ? <>
                  {teamMessages.filter(m=>m.invite_id===item.invite_id).map(m => (
                    <View key={m.message_id} style={styles.message}>
                      <Text style={styles.smallCap}>{m.from_name || 'Member'}</Text>
                      <GoalDinEmojiText value={m.message} style={styles.muted} size={25}/>
                    </View>
                  ))}
                  <Text style={[styles.smallCap,{marginTop:14}]}>SEND ENCOURAGEMENT OR A USEFUL IDEA</Text>
                  <TextInput style={styles.input} placeholder="A useful note, question, or encouragement" placeholderTextColor="#847E74"
                    value={messageDrafts[item.invite_id] || ''} maxLength={160}
                    onChangeText={v=>setMessageDrafts(x=>({...x,[item.invite_id]:v}))}/>
                  <GoalDinEmojiKeyboard value={messageDrafts[item.invite_id]||''} maxLength={160}
                    onChange={v=>setMessageDrafts(x=>({...x,[item.invite_id]:v}))}/>
                  <GoldButton title="SEND A MESSAGE" muted disabled={busy || !(messageDrafts[item.invite_id]||'').trim()}
                    onPress={()=>void run(()=>supabase.rpc('send_goal_team_message',{
                      p_invite:item.invite_id,p_message:messageDrafts[item.invite_id]||'',
                    }), 'Your note was saved to this Path. Push delivery is not confirmed.').then(ok=>{if(ok)setMessageDrafts(x=>({...x,[item.invite_id]:''}));})}/>
                </> : null}
                {item.incoming && item.status==='pending' ? <View style={styles.formRow}>
                  <GoldButton title="ACCEPT" disabled={busy} onPress={()=>void run(()=>supabase.rpc('respond_goal_teammate',{p_invite:item.invite_id,p_accept:true}))}/>
                  <GoldButton title="DECLINE" muted disabled={busy} onPress={()=>void run(()=>supabase.rpc('respond_goal_teammate',{p_invite:item.invite_id,p_accept:false}))}/>
                </View> : <GoldButton title={item.incoming?'LEAVE GOAL':item.status==='pending'?'CANCEL INVITATION':'REMOVE ACCESS'} muted disabled={busy} onPress={()=>Alert.alert('End goal connection?', 'This will remove the invitation and any access granted for this goal.', [
                  {text:'Keep',style:'cancel'},
                  {text:'REMOVE',style:'destructive',onPress:()=>void run(()=>supabase.rpc('remove_goal_teammate',{p_invite:item.invite_id}))},
                ])}/>}
              </View>
            ))}
          </>
        )}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Only share what you choose.</Text>
          <GoldButton muted title="OPEN TODAY" onPress={()=>router.push('/today')}/>
        </View>
      </ScrollView>
      {/* A tappable alternative to dragging people onto Paths. No auto-sharing. */}
      {/* Advanced Path/Discovery tools remain available, but the full legacy
          Circle never repeats below the people's feed. */}
      <Modal visible={inviteMenuOpen} transparent animationType="fade" onRequestClose={()=>setInviteMenuOpen(false)}><View style={styles.modalShade}><View style={styles.modalPanel}><Text style={styles.modalTitle}>Invitations</Text><GoldButton title={`RECEIVED PATH INVITES (${incomingInvites.length})`} muted onPress={()=>{setInviteMenuOpen(false);setPathInvitesOpen(true);}}/><GoldButton title={`SENT PATH INVITES (${outgoingInvites.length})`} muted onPress={()=>{setInviteMenuOpen(false);setPendingPathOpen(true);}}/><GoldButton title="CONNECTION REQUESTS & INVITE A FRIEND" muted onPress={()=>{setInviteMenuOpen(false);setNetworkOpen(true);setConversationsOpen(false);setGatheringsOpen(false);}}/><GoldButton title="INVITE TO A PATH" muted onPress={()=>{setInviteMenuOpen(false);openEasyInvite();}}/><GoldButton title="DONE" onPress={()=>setInviteMenuOpen(false)}/></View></View></Modal>
      <Modal visible={appearanceOpen} transparent animationType="fade" onRequestClose={()=>setAppearanceOpen(false)}><View style={styles.modalShade}><View style={styles.modalPanel}><Text style={styles.modalTitle}>Circle appearance</Text><Text style={styles.muted}>Same people, goals and privacy. Choose how your Circle feels.</Text>{(['signature','simple'] as const).map(v=><Pressable key={v} accessibilityRole="radio" accessibilityState={{checked:appearance===v}} onPress={()=>chooseAppearance(v)} style={[styles.pathCard,{padding:12,borderColor:appearance===v?GOLD:LINE}]}><Text style={styles.cardTitle}>{appearance===v?'✓ ':''}{v==='signature'?'Signature':'Simple'}</Text><Text style={styles.muted}>{v==='signature'?'Warm gold, subtle effects and tactile feedback.':'Quieter styling and no Circle celebration effects.'}</Text></Pressable>)}<GoldButton title="DONE" onPress={()=>setAppearanceOpen(false)}/></View></View></Modal>
      {dragPerson&&<CirclePersonInvite person={dragPerson} goals={myGoals} signature={appearance==='signature'&&!reduceMotion} onClose={()=>setDragPerson(null)} onChoose={id=>{const person=dragPerson;setDragPerson(null);setQuickPersonId(null);setGoalId(id);setPersonId(person.id);setRole('supporter');setScope('title_only');setNote('');setShowSharePermissionEditor(false);setQuickKind('Invite');setQuickOpen(true);}}/>}
      <Modal visible={circleDetailsOpen} animationType="slide" onRequestClose={() => setCircleDetailsOpen(false)}>
        <View style={styles.circleMoreScreen}>
          <View style={styles.circleMoreHeader}>
            <Text style={styles.circleMoreHeading}>MORE CIRCLE OPTIONS</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close more Circle options"
              onPress={() => setCircleDetailsOpen(false)} style={styles.circleMoreClose}>
              <Ionicons name="close" color={GOLD} size={24}/>
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.circleMoreContent}>
        <View style={{gap:8,marginVertical:10}}><GoldButton title="MY STREAK & LEVEL" muted onPress={()=>{setCircleDetailsOpen(false);setProgressSignal(v=>v+1);}}/><GoldButton title="MAKE PLANS" muted onPress={()=>{setCircleDetailsOpen(false);setGatheringsOpen(true);setNetworkOpen(false);setConversationsOpen(false);}}/><GoldButton title="SHARED PATHS" muted onPress={()=>{setCircleDetailsOpen(false);setPathCirclesOpen(true);}}/><GoldButton title="MANAGE CONNECTIONS" muted onPress={()=>{setCircleDetailsOpen(false);setNetworkOpen(true);}}/></View>
        <CircleOfStrengthHome
          inner={acceptedInner.map(p => ({id:p.member_id,name:p.display_name || 'Friend',kind:'Inner 5' as const}))}
          network={acceptedNetwork.filter(p=>!acceptedInner.some(i=>i.member_id===p.member_id)).map(p=>({id:p.member_id,name:p.display_name || 'Connection',kind:'Network' as const}))}
          goals={myGoals}
          onDiscoveryShare={(id,title)=>{
            if (!circleFeatureReady) { setDialog({title:'Private messages unavailable',message:'Circle Requests must be enabled before sharing a Discovery idea.'}); return; }
            setCircleDetailsOpen(false); startConversation(id,'encouragement');
            setConversationDraft(`I found something worth exploring together: ${title}\n\n`);
          }}
          threads={visibleCircleThreads.map(req=>({id:req.id,personId:req.sender_id===selfId?req.recipient_id:req.sender_id,kind:req.kind,body:req.body,createdAt:req.created_at,replies:circleReplies.filter(r=>r.request_id===req.id).map(r=>({id:r.id,body:r.body,fromMe:r.sender_id===selfId}))}))}
          onRefresh={()=>void loadConversations()}
          onReply={async (requestId, body)=>{
            if (busy || !body.trim()) return false;
            setBusy(true);
            try {
              const result = await supabase.rpc('reply_circle_request',{p_request:requestId,p_body:body.trim()});
              if (result.error) throw result.error;
              await loadConversations();
              return true;
            } catch(e:any) { setDialog({title:'Could not reply',message:e?.message||'Please try again.'}); return false; }
            finally { setBusy(false); }
          }}
          selfId={selfId}
          onEditPhoto={editCirclePhoto}
          avatarBusy={avatarBusy}
          avatarRefreshKey={avatarRefreshKey}
          updates={team.filter(t => t.status === 'pending' || t.status === 'accepted').slice(0,4).map(t => ({id:t.invite_id,person:t.person_name || 'Connection',personId:t.person_id,goal:t.goal_title,status:t.status,incoming:t.incoming}))}
           onInvite={(id,goal)=>{
             setPersonId(id); setGoalId(goal || ''); setGoalPickerOpen(false);
             setRole('supporter'); setScope('title_only'); setNote('');
             setCircleDetailsOpen(false); setQuickKind('Invite'); setQuickOpen(true);
           }}
           onAction={(id,kind)=>{
             setPersonId(id); setGoalId(''); setGoalPickerOpen(false);
              if (!circleFeatureReady) {
                setDialog({title:'Circle Conversations not ready',message:'Run the included Circle Requests SQL migration in Supabase first. No message has been sent.'});
                return;
              }
              setCircleDetailsOpen(false); startConversation(id,kind === 'Ask' ? 'advice' : kind === 'Inspire' ? 'encouragement' : 'help');
              return;
           }}
          onNetwork={()=>{setCircleDetailsOpen(false);setPanel('network');setManageOpen(true);}}
          onInner={()=>{setCircleDetailsOpen(false);setInnerCode('');setAddInnerOpen(true);}}
          onGathering={()=>{setCircleDetailsOpen(false);setGatheringsOpen(v=>!v);}}
        />
          </ScrollView>
        </View>
      </Modal>
      <Modal visible={peoplePickerOpen} transparent animationType="fade" onRequestClose={() => setPeoplePickerOpen(false)}>
        <View style={styles.modalShade}>
          <View style={styles.modalPanel}>
            <View style={styles.modalTop}>
              <Ionicons name="people-outline" color={GOLD} size={23}/>
              <Text style={styles.modalKicker}>YOUR PEOPLE</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close people" onPress={() => setPeoplePickerOpen(false)}>
                <Ionicons name="close" color={GOLD} size={24}/>
              </Pressable>
            </View>
            <Text style={styles.modalTitle}>Who could help?</Text>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 9, paddingBottom: 10 }}>
              {acceptedPeople.length ? acceptedPeople.map(person => (
                <Pressable key={person.id} accessibilityRole="button" onPress={() => choosePerson(person.id)} style={styles.personChoice}>
                  <CircleAvatar memberId={person.id} name={person.name} size={44}/>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{person.name}</Text>
                    <Text style={styles.muted}>{person.kind}</Text>
                  </View>
                  <Ionicons name="chevron-forward" color={GOLD} size={20}/>
                </Pressable>
              )) : (
                <View style={{ gap: 9 }}>
                  <Text style={styles.muted}>Your Circle starts with one trusted connection.</Text>
                  <GoldButton title="INVITE SOMEONE" onPress={() => { setPeoplePickerOpen(false); setAddInnerOpen(true); }}/>
                  <GoldButton title="MANAGE NETWORK" muted onPress={() => { setPeoplePickerOpen(false); setManageOpen(true); setPanel('network'); }}/>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={!!quickPerson} transparent animationType="fade" onRequestClose={() => setQuickPersonId(null)}>
        <View style={styles.modalShade}>
          <View style={styles.modalPanel}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{gap:7}}>
            <View style={styles.modalTop}>
              <Ionicons name="people-outline" color={GOLD} size={22}/>
              <Text style={styles.modalKicker}>DO SOMETHING TOGETHER</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close person actions" onPress={() => setQuickPersonId(null)}>
                <Ionicons name="close" color={GOLD} size={24}/>
              </Pressable>
            </View>
            {quickPerson && <View style={styles.modalPerson}>
              <CircleAvatar memberId={quickPerson.id} name={quickPerson.name} size={51}/>
              <View style={{ flex: 1 }}><Text style={styles.cardTitle}>{quickPerson.name}</Text><Text style={styles.muted}>{quickPerson.kind}</Text></View>
            </View>}
            {quickPerson && <>
              <Text style={styles.smallCap}>SHARED WITH YOU</Text>
              {visiblePersonPosts.filter(p=>p.author_id===quickPerson.id).slice(0,2).map(p=><Text key={p.id} numberOfLines={2} style={styles.muted}>{p.body}</Text>)}
              {team.filter(t=>t.person_id===quickPerson.id&&t.status==='accepted').slice(0,3).map(t=><Text key={t.invite_id} style={styles.muted}>Path · {t.goal_title}</Text>)}
              <GoldButton title="VIEW SHARED UPDATES" muted onPress={()=>{setFeedPerson(quickPerson.id);setQuickPersonId(null);setTimeout(()=>scrollRef.current?.scrollTo({y:feedY.current,animated:!reduceMotion}),150);}}/>
              <GoldButton title="MESSAGE" onPress={() => openDirectMessage(quickPerson.id)}/>
              <GoldButton title="ASK FOR ADVICE OR HELP" muted onPress={() => messageSelectedPerson(quickPerson.id, 'advice')}/>
              <GoldButton title="INVITE TO A PATH" muted onPress={() => inviteSelectedPerson(quickPerson.id)}/>
              <GoldButton title="SEND ENCOURAGEMENT" muted onPress={() => messageSelectedPerson(quickPerson.id, 'encouragement')}/>
              <GoldButton title="MAKE PLANS TOGETHER" muted onPress={()=>{setQuickPersonId(null);if(!circleFeatureReady){setDialog({title:'Private messages unavailable',message:'Nothing was sent.'});return;}startConversation(quickPerson.id,'help');setConversationDraft("Want to do something together? ");}}/>
            </>}
            <Text style={[styles.muted,{marginTop:10}]}>A message stays private. Inviting them into a Path is a separate choice with a permission review.</Text>
            <GoldButton title="CLOSE" muted onPress={() => setQuickPersonId(null)}/>
          </ScrollView></View>
        </View>
      </Modal>
      {/* Existing shared Path: a useful contribution, not a social feed. */}
      <Modal visible={!!helpingPath} transparent animationType="fade" onRequestClose={() => setHelpingPath(null)}>
        <KeyboardModalBody>
        <View style={styles.modalShade}>
          <View style={styles.modalPanel}><ScrollView keyboardShouldPersistTaps="handled" style={{flexShrink:1}} contentContainerStyle={{paddingBottom:10}}>
            <View style={styles.modalTop}>
              <Ionicons name="hand-left-outline" color={GOLD} size={23}/>
              <Text style={styles.modalKicker}>YOU'RE HELPING ON A PATH</Text>
              <Pressable onPress={() => setHelpingPath(null)} accessibilityRole="button" accessibilityLabel="Close help">
                <Ionicons name="close" size={24} color={GOLD}/>
              </Pressable>
            </View>
            <Text style={styles.modalTitle}>{helpingPath?.goal_title ?? ''}</Text>
            <Text style={styles.muted}>For {helpingPath?.person_name || 'your connection'}. What could move this forward?</Text>
            {helpingPath?.access_scope === 'current_move' && <View style={{ padding: 12, borderRadius: 12, backgroundColor: '#282216', marginTop: 12 }}>
              <Text style={styles.smallCap}>THEIR CURRENT MOVE</Text>
              <Text style={styles.cardTitle}>
                {teamMoves.find(m => m.goal_id === helpingPath.goal_id)?.move_title || 'No current Move shared yet'}
              </Text>
            </View>}
            <TextInput multiline maxLength={160} value={helpingPathNote} onChangeText={setHelpingPathNote}
              style={[styles.input, { minHeight: 95, textAlignVertical: 'top', marginTop: 13 }]}
              placeholder="An idea, encouragement, or how you can help..." placeholderTextColor="#847E74"/>
            <DoneTyping/>
<GoalDinEmojiKeyboard value={helpingPathNote} maxLength={160} onChange={setHelpingPathNote}/>
            <GoldButton title={busy ? 'SENDING…' : 'SEND HELP ON THIS PATH'} disabled={busy || !helpingPathNote.trim()}
              onPress={() => {
                if (!helpingPath || !helpingPathNote.trim()) return;
                const inviteId = helpingPath.invite_id;
                const msg = helpingPathNote.trim();
                void run(() => supabase.rpc('send_goal_team_message', {
                  p_invite: inviteId, p_message: msg,
                }), 'Your contribution was saved in this shared Path.').then(ok => {
                  if (ok) { setHelpingPath(null); setHelpingPathNote(''); }
                });
              }}/>
            <Text style={[styles.muted, { marginTop: 9, fontSize: 12 }]}>This saves a Path message. A push notification is not guaranteed yet.</Text>
            <GoldButton title="CLOSE" muted onPress={() => setHelpingPath(null)}/>
          </ScrollView></View>
        </View>
              </KeyboardModalBody>
</Modal>
      {/* GOALDIN_V39_PENDING_PATH_MODAL: short, immediately visible status for pending goal-specific invitations. */}
      <Modal visible={pendingPathOpen} transparent animationType="fade" onRequestClose={() => setPendingPathOpen(false)}>
        <View style={[styles.modalShade, { paddingTop: Math.max(iosSafeInsets.top + 12, 56), paddingBottom: Math.max(iosSafeInsets.bottom + 12, 24) }]}>
          <View style={styles.modalPanel}>
            <View style={styles.modalTop}>
              <Ionicons name="time-outline" color={GOLD} size={23}/>
              <Text style={styles.modalKicker}>SENT PATH INVITATIONS</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close pending invitations" hitSlop={10}
                onPress={() => setPendingPathOpen(false)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={24} color={GOLD}/>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              <Text style={styles.modalTitle}>Waiting for their decision</Text>
              <Text style={styles.muted}>These are invitations to help with a particular Path—not friend requests or messages. The other person can accept or decline in their Circle.</Text>
              {outgoingInvites.length === 0 && <Text style={styles.muted}>No Path invitations are waiting for a response.</Text>}
              {outgoingInvites.map(item => (
                <View key={item.invite_id} style={styles.card}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <CircleAvatar memberId={item.person_id} name={item.person_name || 'Connection'} size={46}/>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{item.person_name || 'Connection'}</Text>
                      <Text style={styles.muted}>{item.goal_title}</Text>
                    </View>
                    <Ionicons name="time-outline" color={GOLD} size={19}/>
                  </View>
                  <Text style={[styles.muted, { marginTop: 9 }]}>
                    {item.role === 'advisor' ? 'Asked for advice' : item.role === 'teammate' ? 'Invited to work together' : 'Asked for encouragement'}.
                    {' '}If accepted, they can see {item.access_scope === 'title_only' ? 'the goal title' : 'the goal title and Current Move'}.
                  </Text>
                  {!!item.invitation_note && <Text style={[styles.muted, { marginTop: 8 }]}>“{item.invitation_note}”</Text>}
                  <GoldButton title="CANCEL THIS INVITATION" muted disabled={busy} onPress={() => Alert.alert(
                    'Cancel this Path invitation?',
                    `This cancels ${item.person_name || 'this person'}'s invitation to ${item.goal_title}. It does not remove them from your Circle.`,
                    [{ text: 'KEEP INVITATION', style: 'cancel' },
                     { text: 'CANCEL INVITATION', style: 'destructive', onPress: () => { void run(() => supabase.rpc('remove_goal_teammate', { p_invite: item.invite_id })); } }],
                  )}/>
                </View>
              ))}
              <GoldButton title="DONE" muted onPress={() => setPendingPathOpen(false)}/>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {/* Quick accepted/declined Path invitations: no need to find a management tab. */}
      <Modal visible={pathInvitesOpen} transparent animationType="fade" onRequestClose={() => setPathInvitesOpen(false)}>
        <View style={styles.modalShade}>
          <View style={styles.modalPanel}>
            <View style={styles.modalTop}>
              <Ionicons name="people-outline" color={GOLD} size={23}/>
              <Text style={styles.modalKicker}>INVITATIONS TO WORK TOGETHER</Text>
              <Pressable onPress={() => setPathInvitesOpen(false)} accessibilityRole="button" accessibilityLabel="Close invitations">
                <Ionicons name="close" size={24} color={GOLD}/>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              <Text style={styles.modalTitle}>Someone wants you on their Path.</Text>
              {incomingInvites.length === 0 && <Text style={styles.muted}>No new invitations at the moment.</Text>}
              {incomingInvites.map(item => (
                <View key={item.invite_id} style={styles.card}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <CircleAvatar memberId={item.person_id} name={item.person_name || 'Connection'} size={46}/>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{item.person_name || 'Connection'}</Text>
                      <Text style={styles.muted}>{item.goal_title}</Text>
                    </View>
                  </View>
                  <Text style={[styles.muted, { marginTop: 9 }]}>
                    {item.role === 'advisor' ? 'Wants your advice' : item.role === 'teammate' ? 'Wants to work with you' : 'Wants your encouragement'}.
                    {' '}Visible after acceptance: {item.access_scope === 'title_only' ? 'goal title' : 'goal title and current move'}.
                  </Text>
                  {!!item.invitation_note && <Text style={[styles.muted, { marginTop: 8 }]}>“{item.invitation_note}”</Text>}
                  <View style={styles.formRow}>
                    <GoldButton title="ACCEPT" disabled={busy} onPress={() => {
                      void run(() => supabase.rpc('respond_goal_teammate', { p_invite: item.invite_id, p_accept: true }),
                        'You accepted. This Path will now appear among your shared Paths.');
                    }}/>
                    <GoldButton title="NOT NOW" muted disabled={busy} onPress={() => {
                      void run(() => supabase.rpc('respond_goal_teammate', { p_invite: item.invite_id, p_accept: false }));
                    }}/>
                  </View>
                </View>
              ))}
              <GoldButton title="DONE" muted onPress={() => setPathInvitesOpen(false)}/>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {/* Every empty + in the Circle opens this focused add-person picker.
          It preserves the original mutual acceptance and five-person limit. */}
      <Modal visible={addInnerOpen} transparent animationType="fade" onRequestClose={()=>setAddInnerOpen(false)}>
        <KeyboardModalBody>
        <View style={[styles.modalShade, { paddingTop: Math.max(iosSafeInsets.top + 12, 56), paddingBottom: Math.max(iosSafeInsets.bottom + 12, 24) }]}>
          <View style={styles.modalPanel}>
            <View style={styles.modalTop}>
              <Ionicons name="people-circle-outline" color={GOLD} size={23}/>
              <Text style={styles.modalKicker}>CIRCLE OF STRENGTH</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close Add to Inner 5" onPress={()=>setAddInnerOpen(false)}>
                <Ionicons name="close" color={GOLD} size={25}/>
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:10}}>
              <Text style={styles.modalTitle}>Add to your Inner 5</Text>
              <Text style={styles.muted}>Your closest people · {acceptedInner.length}/5. Invitations are always approved by the other person.</Text>

              {inner.some(p=>p.status==='pending' && p.incoming) && <>
                <Text style={[styles.smallCap,{marginTop:22}]}>REQUESTS FOR YOU</Text>
                {inner.filter(p=>p.status==='pending' && p.incoming).map(p=>(
                  <View key={p.conn_id} style={styles.innerChoice}>
                    <CircleAvatar memberId={p.member_id} name={p.display_name||'Member'} size={43}/>
                    <View style={{flex:1}}><Text style={styles.cardTitle}>{p.display_name||'Member'}</Text><Text style={styles.muted}>Would like to join your Inner 5</Text></View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Accept ${p.display_name}`} disabled={busy} onPress={()=>void respondToInnerRequest(p.conn_id,true)} style={styles.innerAccept}><Text style={styles.innerAcceptText}>ACCEPT</Text></Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${p.display_name}`} disabled={busy} onPress={()=>void respondToInnerRequest(p.conn_id,false)}><Ionicons name="close-circle-outline" size={24} color={DIM}/></Pressable>
                  </View>
                ))}
              </>}

              {acceptedInner.length < 5 ? <>
                <Text style={[styles.smallCap,{marginTop:19}]}>CHOOSE FROM YOUR NETWORK</Text>
                {acceptedNetwork.filter(p=>!inner.some(i=>i.member_id===p.member_id)).length ?
                  acceptedNetwork.filter(p=>!inner.some(i=>i.member_id===p.member_id)).map(p=>(
                    <Pressable key={p.member_id} accessibilityRole="button" accessibilityLabel={`Invite ${p.display_name} to your Inner 5`} disabled={busy}
                      style={styles.innerChoice} onPress={()=>void requestNetworkPersonForInner(p.member_id,p.display_name||'This person')}>
                      <CircleAvatar memberId={p.member_id} name={p.display_name||'Connection'} size={43}/>
                      <Text style={[styles.cardTitle,{flex:1}]}>{p.display_name||'Connection'}</Text>
                      <Ionicons name="person-add-outline" size={21} color={GOLD}/>
                    </Pressable>
                  )) : <Text style={styles.muted}>No other accepted Network connections available yet. Invite someone using their code below.</Text>}
                {inner.filter(p=>p.status==='pending' && !p.incoming).map(p=>(
                  <View key={p.conn_id} style={styles.innerChoice}>
                    <CircleAvatar memberId={p.member_id} name={p.display_name||'Member'} size={38}/>
                    <View style={{flex:1}}><Text style={styles.cardTitle}>{p.display_name||'Member'}</Text><Text style={styles.muted}>Inner 5 invitation awaiting approval</Text></View>
                  </View>
                ))}
                <Text style={[styles.smallCap,{marginTop:20}]}>INVITE SOMEONE NEW</Text>
                <Text style={styles.muted}>Enter their 12-character GOAL'D IN code to send an Inner 5 request.</Text>
                <View style={styles.formRow}>
                  <TextInput value={innerCode} onChangeText={v=>setInnerCode(v.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12))}
                    placeholder="Their invite code" placeholderTextColor="#847E74" autoCapitalize="characters" autoCorrect={false}
                    maxLength={12} style={[styles.input,{flex:1}]} />
                  <GoldButton title={busy?'SENDING…':'REQUEST'} disabled={busy||innerCode.length!==12} onPress={()=>void requestInnerByCode()}/>
                </View>
                <DoneTyping/>
<Text style={[styles.smallCap,{marginTop:18}]}>OR SHARE YOUR CODE</Text>
                <Text style={[styles.inviteCode,{fontSize:21,marginTop:4}]}>{(myCode.match(/.{1,4}/g)||[]).join(' ')||'—'}</Text>
                <GoldButton title="SHARE MY INVITE CODE" muted disabled={!myCode||busy} onPress={()=>void shareInnerCode()}/>
              </> : <Text style={[styles.muted,{marginTop:20}]}>All five places are filled. You can manage your existing Inner 5 connections from Circle management.</Text>}
              <View style={[styles.modalPrivacy,{marginTop:22}]}>
                <Ionicons name="shield-checkmark-outline" color={GOLD} size={19}/>
                <Text style={styles.modalPrivacyText}>Adding a person does not send a new Path invitation. Existing items you have explicitly shared with your Inner 5 remain subject to those sharing settings.</Text>
              </View>
              <GoldButton title="DONE" muted onPress={()=>setAddInnerOpen(false)}/>
            </ScrollView>
          </View>
        </View>
              </KeyboardModalBody>
</Modal>
       <Modal visible={workoutShareOpen} transparent animationType="fade" onRequestClose={()=>setWorkoutShareOpen(false)}>
         <View style={styles.modalShade}><View style={styles.modalPanel}><ScrollView keyboardShouldPersistTaps="handled">
           <Text style={styles.modalTitle}>Share a workout.</Text>
           {sharedWorkout&&<Text style={styles.muted}>{sharedWorkout.name} · {describeWorkout(sharedWorkout)}. Only the template is shared, not your HR, goals or activity history.</Text>}
           <Text style={styles.smallCap}>CHOOSE AN ACCEPTED CONNECTION</Text>
           {acceptedPeople.map(p=><SelectChip key={p.id} label={p.name} on={workoutRecipient===p.id} onPress={()=>setWorkoutRecipient(p.id)}/>)}
           {!acceptedPeople.length&&<Text style={styles.muted}>Connect with someone in your Network first.</Text>}
           <GoldButton title="REVIEW PRIVATE MESSAGE" disabled={loading||!!error||!circleFeatureReady||!workoutRecipient||!sharedWorkout||busy} onPress={()=>{if(!sharedWorkout||!acceptedPeople.some(p=>p.id===workoutRecipient))return;setWorkoutShareOpen(false);startConversation(workoutRecipient,'encouragement');setConversationDraft(`Want to try this workout? ${sharedWorkout.name}\n${encodeWorkout(sharedWorkout)}`);}}/>
           <GoldButton title="CANCEL" muted onPress={()=>setWorkoutShareOpen(false)}/>
         </ScrollView></View></View>
       </Modal>
       <Modal visible={conversationOpen} transparent animationType="fade" onRequestClose={()=>setConversationOpen(false)}>
        <KeyboardModalBody>
         <View style={styles.modalShade}><Pressable style={StyleSheet.absoluteFillObject} onPress={()=>setConversationOpen(false)}/>
           <View style={styles.modalPanel}><ScrollView keyboardShouldPersistTaps="handled" style={{flexShrink:1}} contentContainerStyle={{paddingBottom:10}}>
             <Text style={styles.modalKicker}>GOAL'D IN · PRIVATE CIRCLE</Text>
             <Text style={styles.modalTitle}>{conversationKind==='advice'?'Ask for advice.':conversationKind==='help'?'Help or make a plan.':'Write a message.'}</Text>
             <View style={styles.modalPerson}><CircleAvatar memberId={conversationPerson} name={acceptedPeople.find(p=>p.id===conversationPerson)?.name||'Connection'} size={45}/><Text style={styles.cardTitle}>{acceptedPeople.find(p=>p.id===conversationPerson)?.name||'Connection'}</Text></View>
             <Text style={styles.muted}>This message is private between the two of you. No Path, WHY, health data, photos or history is shared automatically.</Text>
             <TextInput multiline maxLength={1000} value={conversationDraft} onChangeText={setConversationDraft} style={[styles.input,{minHeight:115,textAlignVertical:'top',marginTop:15}]} placeholder="What would you like to say?" placeholderTextColor="#847E74"/>
             <DoneTyping/>
<GoalDinEmojiKeyboard value={conversationDraft} maxLength={1000} onChange={setConversationDraft}/>
             <GoldButton title={busy?'SENDING…':'SEND PRIVATE MESSAGE'} disabled={busy || !conversationDraft.trim()} onPress={()=>void sendCircleRequest()}/>
             <GoldButton title="CANCEL" muted onPress={()=>setConversationOpen(false)}/>
           </ScrollView></View>
         </View>
               </KeyboardModalBody>
</Modal>
      <Modal visible={quickOpen} transparent animationType="fade" onRequestClose={()=>setQuickOpen(false)}>
        <KeyboardModalBody>
        <View style={styles.modalShade}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={()=>setQuickOpen(false)} accessibilityLabel="Close invitation" />
          <View style={styles.modalPanel}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom:10}}>
              <View style={styles.modalTop}><Ionicons name="people-circle-outline" color={GOLD} size={22}/><Text style={styles.modalKicker}>GOAL'D IN · CIRCLE OF STRENGTH</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={()=>setQuickOpen(false)}><Ionicons name="close" size={24} color={GOLD}/></Pressable></View>
              <Text style={styles.modalTitle}>{quickKind === 'Ask' ? 'Ask for advice.' : quickKind === 'Inspire' ? 'Invite encouragement.' : 'Share a Path.'}</Text>
              <Text style={styles.muted}>Choose one person, one Path, and what they may see. Nothing is shared until you approve.</Text>
              <Text style={[styles.smallCap, { marginTop: 14 }]}>1 · WHO WOULD YOU LIKE TO INVOLVE?</Text>
              {acceptedPeople.length ? (
                <View style={{ gap: 7, marginBottom: 13 }}>
                  {acceptedPeople.length>4&&<TextInput accessibilityLabel="Find a connection" value={inviteSearch} onChangeText={setInviteSearch} placeholder="Find someone…" placeholderTextColor="#847E74" style={styles.input}/>}
                  <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{maxHeight:190}} contentContainerStyle={{gap:6}}>
                  {acceptedPeople.filter(p=>p.id===personId||p.name.toLowerCase().includes(inviteSearch.trim().toLowerCase())).map(p => (
                    <Pressable key={p.id} accessibilityRole="button"
                      accessibilityState={{ selected: personId === p.id }}
                      onPress={() => setPersonId(p.id)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10,
                        borderRadius: 12, borderWidth: 1,
                        borderColor: personId === p.id ? GOLD : '#4C402A',
                        backgroundColor: personId === p.id ? '#39301C' : '#211D15' }}>
                      <CircleAvatar memberId={p.id} name={p.name} size={32}/>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: TEXT, fontSize: 14, fontWeight: '800' }}>{p.name}</Text>
                        <Text style={{ color: DIM, fontSize: 11 }}>{p.kind}</Text>
                      </View>
                      <Ionicons name={personId === p.id ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={GOLD}/>
                    </Pressable>
                  ))}
                  </ScrollView>
                  {inviteSearch.trim()&&!acceptedPeople.some(p=>p.name.toLowerCase().includes(inviteSearch.trim().toLowerCase()))&&<Text style={styles.muted}>No matching connection.</Text>}
                  <Pressable accessibilityRole="button" disabled={!myCode||!networkReady} onPress={()=>void shareNewPersonCode()}><Text style={styles.smallCap}>+ INVITE SOMEONE NEW</Text></Pressable>
                </View>
              ) : (
                <View style={{ padding: 11, borderRadius: 12, backgroundColor: '#292317', gap: 10, marginBottom: 12 }}>
                  <Text style={styles.muted}>Connect with one person first. They must accept before you invite them into a goal.</Text>
                  <GoldButton title="INVITE SOMEONE NEW" muted onPress={() => { void shareNewPersonCode(); }}/>
                  <GoldButton title="MANAGE CONNECTIONS" muted onPress={() => { setQuickOpen(false); setManageOpen(true); setPanel('network'); }}/>
                </View>
              )}
              <Text style={styles.smallCap}>2 · THIS PATH</Text>
              <ScrollView nestedScrollEnabled style={styles.modalGoalList}>
                {myGoals.map(g=><Pressable key={g.id} onPress={()=>setGoalId(g.id)} style={[styles.goalChoice,goalId===g.id && styles.goalChoiceSelected]} accessibilityRole="radio" accessibilityState={{checked:goalId===g.id}}><Ionicons name={goalId===g.id?'radio-button-on':'radio-button-off'} color={GOLD} size={19}/><Text style={styles.goalChoiceText}>{g.title}</Text></Pressable>)}
                {!myGoals.length && <Text style={styles.muted}>You need an active goal before sending a Path invitation.</Text>}
              </ScrollView>
              {!selectedGoalTeam && <>
                <Text style={styles.smallCap}>3 · WHAT KIND OF HELP WOULD YOU LIKE?</Text>
                <View style={styles.chips}>
                  <SelectChip label="Cheer me on" on={role==='supporter'} onPress={()=>setRole('supporter')}/>
                  <SelectChip label="Give me advice" on={role==='advisor'} onPress={()=>setRole('advisor')}/>
                  <SelectChip label="Work with me (view only)" on={role==='teammate'} onPress={()=>setRole('teammate')}/>
                </View>
              </>}
              <View style={styles.modalPrivacy}>
                <Ionicons name="shield-checkmark-outline" color={GOLD} size={19}/>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalPrivacyText}>
                    {selectedGoalTeam
                      ? `Existing access: ${selectedGoalTeam.access_scope === 'title_only' ? 'goal title only' : 'goal title and current move'}.`
                      : `If accepted, they'll see ${scope === 'title_only' ? 'the goal title only' : 'the goal title and current move'}.`}
                  </Text>
                  <Text style={[styles.modalPrivacyText, { marginTop: 5 }]}>
                    Your private WHY, health data, photos, notes and other goals stay private. You can revoke access.
                  </Text>
                  {!selectedGoalTeam && <Pressable accessibilityRole="button"
                    onPress={() => setShowSharePermissionEditor(v => !v)} style={{ paddingVertical: 8 }}>
                    <Text style={{ color: GOLD, fontSize: 12, fontWeight: '800' }}>
                      {showSharePermissionEditor ? 'HIDE ACCESS OPTIONS ↑' : 'CHANGE WHAT THEY CAN SEE ↓'}
                    </Text>
                  </Pressable>}
                  {showSharePermissionEditor && !selectedGoalTeam && (
                    <View style={styles.chips}>
                      <SelectChip label="Goal title only" on={scope==='title_only'} onPress={()=>{
                        setScope('title_only');
                        // If Circle supplied a Move-specific draft, don't keep
                        // that detail when the user reduces Path access.
                        if (incomingMove && note.includes(incomingMove))
                          setNote('Could you help me make progress on this goal?');
                      }}/>
                      <SelectChip label="Goal + current move" on={scope==='current_move'} onPress={()=>setScope('current_move')}/>
                    </View>
                  )}
                </View>
              </View>
              <Text style={styles.smallCap}>4 · WHAT WOULD YOU LIKE TO ASK?</Text>
              <TextInput multiline maxLength={160} value={note} onChangeText={setNote} placeholder="What would you like to say?" placeholderTextColor="#847E74" style={[styles.input,{minHeight:75,textAlignVertical:'top'}]}/>
              {!selectedGoalTeam&&<View style={styles.chips}>
                <SelectChip label="Train together" on={note==='Want to train together?'} onPress={()=>setNote('Want to train together?')}/>
                <SelectChip label="Need a hand" on={note==='Could you help me with this?'} onPress={()=>setNote('Could you help me with this?')}/>
                <SelectChip label="Keep me going" on={note==='Would you help keep me on track?'} onPress={()=>setNote('Would you help keep me on track?')}/>
              </View>}
              <DoneTyping/>
<GoalDinEmojiKeyboard value={note} maxLength={160} onChange={setNote}/>
              <Text style={[styles.muted,{fontSize:11,marginBottom:4}]}>
                The recipient can read your message even with title-only Path access. Review the exact message before sending.
              </Text>
              {waitingOnGoalTeam && <View style={styles.modalPrivacy}>
                <Ionicons name="time-outline" color={GOLD} size={19}/>
                <Text style={styles.modalPrivacyText}>
                  Your invitation to {selectedPerson?.name ?? 'this person'} is awaiting their response. No additional goal details are available before they accept.
                </Text>
              </View>}
              {goalTeamToReply && <View style={styles.modalPrivacy}>
                <Ionicons name="checkmark-circle-outline" color={GOLD} size={19}/>
                <Text style={styles.modalPrivacyText}>
                  You're already connected on this Path. Send a specific request or encouragement below instead of inviting them twice.
                </Text>
              </View>}
              {goalTeamToReply ? (
                <GoldButton title={busy?'SENDING…':'SEND MESSAGE ABOUT THIS PATH'}
                  disabled={busy || !note.trim()}
                  onPress={() => {
                    const chosenMessage = note.trim();
                    if (!chosenMessage || !goalTeamToReply) return;
                    void run(() => supabase.rpc('send_goal_team_message', {
                      p_invite: goalTeamToReply.invite_id, p_message: chosenMessage,
                    }), 'Your message was sent inside this shared Path.').then(ok => {
                      if (ok) { setQuickOpen(false); setNote(''); }
                    });
                  }}/>
              ) : waitingOnGoalTeam ? (
                <GoldButton title="AWAITING THEIR RESPONSE" disabled onPress={() => {}} />
              ) : (
              <GoldButton title={busy?'SENDING…':'REVIEW & SEND INVITATION'} disabled={busy || !selectedPerson || !selectedGoal} onPress={()=>{
                if (!selectedPerson || !selectedGoal) return;
                setQuickOpen(false);
                setDialog({title:'Review your invitation',message:`To: ${selectedPerson.name}\nPath: ${selectedGoal.title}\nHelp: ${role}\nCan see in Path: ${scope==='title_only'?'Goal title only':'Goal and current move'}\nMessage they receive: ${note.trim() || '(none)'}\n\nThe message is visible even with title-only access. No other private Path details are granted.`});
                setReviewPending(true);
              }}/>
              )}
              <GoldButton title="CLOSE" muted onPress={()=>setQuickOpen(false)}/>
            </ScrollView>
          </View>
        </View>
              </KeyboardModalBody>
</Modal>
      <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={()=>{setDialog(null);setReviewPending(false);}}>
        <View style={styles.modalShade}>
          <View style={styles.dialogPanel}>
            <Ionicons name={reviewPending?'shield-checkmark-outline':'checkmark-circle-outline'} color={GOLD} size={30}/>
            <Text style={styles.modalTitle}>{dialog?.title}</Text>
            <Text style={styles.dialogBody}>{dialog?.message}</Text>
            {reviewPending ? <View style={{gap:7}}>
              <GoldButton title={busy?'SENDING…':'SEND INVITATION'} disabled={busy} onPress={async()=>{
                setReviewPending(false); setDialog(null);
                if (busy) return;
                setBusy(true);
                try {
                  const result = await supabase.rpc('invite_goal_teammate',{p_goal:goalId,p_member:personId,p_role:role,p_scope:scope,p_note:note});
                  if (result.error) throw result.error;
                  setNote(''); await load();
                  setDialog({title:'Invitation sent',message:'They choose whether to accept. Only the approved Path information becomes available after acceptance.'});
                } catch(e:any) {setDialog({title:'Could not send invitation',message:e?.message || 'Please try again.'});}
                finally {setBusy(false);}
              }}/>
              <GoldButton title="BACK TO EDIT" muted onPress={()=>{setReviewPending(false);setDialog(null);setQuickOpen(true);}}/>
            </View> : <GoldButton title="DONE" onPress={()=>setDialog(null)}/>}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  v51Header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:42},
  v51Brand:{color:'#E4C16C',fontSize:21,fontWeight:'900',letterSpacing:1},
  v51IconButton:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  v51Utilities:{flexDirection:'row',gap:5,marginTop:2,marginBottom:12},
  v51Utility:{flex:1,minWidth:0,minHeight:44,borderRadius:14,borderColor:'#53452E',borderWidth:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4,paddingHorizontal:3},
  v51UtilityText:{color:'#E7CC8A',fontWeight:'700',fontSize:10,flexShrink:1},
  v51SectionHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6,borderLeftWidth:3,borderLeftColor:'#D0AC5E',paddingLeft:9},
  v51SectionTitle:{color:TEXT,fontSize:21,fontWeight:'800',flexShrink:1},
  v51Link:{flexDirection:'row',alignItems:'center',gap:4,minHeight:44,paddingHorizontal:4},v51LinkText:{color:GOLD,fontWeight:'700',fontSize:12},
  v51Subtitle:{color:DIM,fontSize:12,marginTop:2,marginBottom:7},
  v51People:{borderRadius:14,paddingVertical:8,overflow:'hidden'},v51Aura:{width:'100%',height:'100%',opacity:.17},
  v51PortraitRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:2},
  v51PortraitCell:{flex:1,minWidth:0,alignItems:'center',justifyContent:'center',minHeight:76},
  v51ExpandedPerson:{position:'absolute',width:72,alignItems:'center',justifyContent:'center'},
  v51PortraitFrame:{borderColor:'#CDA653',borderWidth:1.5,alignItems:'center',justifyContent:'center',backgroundColor:'#1B1914'},
  v51PortraitName:{color:TEXT,fontSize:10,fontWeight:'600',maxWidth:'100%',marginTop:4,textAlign:'center'},
  v51YouLabel:{color:GOLD,fontSize:10,fontWeight:'900',marginTop:4},
  v51Signal:{position:'absolute',right:-3,bottom:-2,borderRadius:12,borderWidth:1,backgroundColor:'#171717',padding:2},
  v51Composer:{flexDirection:'row',gap:9,alignItems:'center',minHeight:49,backgroundColor:'#191919',borderColor:'#65563D',borderWidth:1,borderRadius:13,paddingHorizontal:11,marginTop:10,marginBottom:10},
  v51ComposerText:{color:'#D7D0C4',fontSize:13,flex:1},
  v51Goals:{marginTop:4,gap:7},v51GoalCard:{width:150,minHeight:104,borderWidth:1,borderColor:'#80683D',backgroundColor:'#191919',borderRadius:13,overflow:'hidden'},
  v51GoalArt:{height:76,justifyContent:'flex-end',padding:9,overflow:'hidden'},v51GoalArtShade:{...StyleSheet.absoluteFillObject,backgroundColor:'#0007'},v51GoalName:{color:TEXT,fontWeight:'800',fontSize:14},
  v51GoalMembers:{flexDirection:'row',gap:3,alignItems:'center',paddingHorizontal:7,paddingVertical:7},v51GoalMeta:{color:DIM,fontSize:10,flex:1},v51AddGoal:{width:105,alignItems:'center',justifyContent:'center',gap:7,padding:8},

  // The Circle home is small on purpose. Touch targets remain easy to hit.
  circleCompactCard: { borderWidth: 1, borderColor: '#BD9143', backgroundColor: '#12100D', borderRadius: 20,
    paddingHorizontal: 13, paddingTop: 12, paddingBottom: 5, marginTop: 9, marginBottom: 5 },
  circleAuraArt:{position:'absolute',left:0,top:18,width:'100%',height:166,opacity:.24,borderRadius:17},
  circleCompactHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  circleCompactHeadingLeft: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  circleCompactTitle: { fontSize: 13, letterSpacing: 0.8, fontWeight: '900', color: '#FFE3A3' },
  circleCompactAdd: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 16,
    borderWidth: 1, borderColor: '#796033', paddingHorizontal: 10, paddingVertical: 7 },
  circleCompactCount: { color: GOLD, fontWeight: '800', fontSize: 11 },
  circleCompactOrbit: { alignSelf: 'center', position: 'relative', marginVertical: 0 },
  circleMoreScreen: { flex: 1, backgroundColor: BG },
  circleMoreHeader: { paddingTop: 48, paddingBottom: 12, paddingHorizontal: 20,
    flexDirection: 'row', alignItems: 'center', borderBottomColor: LINE, borderBottomWidth: 1 },
  circleMoreHeading: { color: GOLD, fontSize: 14, letterSpacing: 1, fontWeight: '900', flex: 1 },
  circleMoreClose: { padding: 8 },
  circleMoreContent: { paddingHorizontal: 12, paddingBottom: 48 },
  circleCompactRing: { position: 'absolute', borderWidth: 2, borderColor: '#B68C43', opacity: 0.9 },
  circleCompactPerson: { position: 'absolute', width: 64, height: 66, alignItems: 'center', justifyContent: 'flex-start' },
  circleCompactPortrait: { borderWidth: 1.5, borderColor: '#F3CD72', borderRadius: 25,
    padding: 2, width: 51, height: 51, alignItems: 'center', justifyContent: 'center', backgroundColor: '#211B13' },
  circleCompactEmpty: { borderWidth: 1.5, borderColor: '#A17B40', borderRadius: 25,
    width: 49, height: 49, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2A2216' },
  circleCompactName: { color: '#EBCF91', fontSize: 10, fontWeight: '700', marginTop: 2, maxWidth: 64,
    textAlign: 'center' },
  circleCompactYou: { position: 'absolute', width: 68, height: 68, borderRadius: 34,
    borderWidth: 2, borderColor: '#E8BA59', backgroundColor: '#281E11', alignItems: 'center', justifyContent: 'center' },
  circleCompactYouText: { color: GOLD, fontSize: 10, fontWeight: '900', marginTop: 0 },
  circleCompactActions: { flexDirection: 'row', gap: 8, marginTop: -3 },
  circleCompactAction: { flex: 1, minHeight: 46, flexDirection: 'row', gap: 6,
    borderRadius: 12, borderWidth: 1, borderColor: '#E4B65C', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  circleCompactActionPrimary: { backgroundColor: '#E9BB5C' },
  circleCompactPrimaryText: { color: '#171108', fontWeight: '900', fontSize: 11 },
  circleCompactSecondaryText: { color: '#FFE3A3', fontWeight: '900', fontSize: 11 },
  circleCompactAlert: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9,
    borderTopWidth: 1, borderTopColor: '#4C3921', marginTop: 9 },
  circleCompactAlertText: { color: GOLD, fontSize: 12, fontWeight: '800', flex: 1 },
  circleCompactActivity: { flexDirection: 'row', gap: 9, alignItems: 'center', borderTopWidth: 1,
    borderTopColor: '#4C3921', paddingVertical: 9, marginTop: 6 },
  circleCompactActivityTitle: { color: GOLD, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  circleCompactActivityText: { color: TEXT, fontSize: 12, marginTop: 3 },
  circleCompactExpand: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    minHeight: 42, marginTop: 4 },
  circleCompactExpandText: { color: '#DCC17F', fontWeight: '900', letterSpacing: 0.5, fontSize: 11 },
  circleHero: {borderColor:'#9B783D',borderWidth:1,borderRadius:20,backgroundColor:'#21190F',padding:15,marginBottom:12,gap:8},
  circleHeroKicker: {color:GOLD,fontWeight:'900',letterSpacing:1.4,fontSize:11},
  circleHeroTitle: {color:TEXT,fontSize:24,fontWeight:'900'},
  circleHeroDetail: {color:'#E1D5BC',fontSize:13,lineHeight:19},
  circleHeroActions: {flexDirection:'row',gap:9,marginTop:5},
  circleHeroAction: {flex:1,minHeight:48,paddingHorizontal:9,paddingVertical:11,borderWidth:1,borderColor:GOLD,borderRadius:13,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},
  circleHeroActionPrimary: {backgroundColor:GOLD},
  circleHeroActionPrimaryText: {color:'#151008',fontSize:11,fontWeight:'900'},
  circleHeroActionText: {color:GOLD,fontSize:11,fontWeight:'900'},
  circleAddFirst: {borderTopWidth:1,borderTopColor:'#705529',paddingTop:11,marginTop:3,flexDirection:'row',gap:9,alignItems:'center'},
  circleAddFirstText: {color:GOLD,fontSize:13,fontWeight:'800',flex:1},
  circlePeopleNote: {marginTop:2,color:'#C9B78D',fontSize:11,lineHeight:17},
  personChoice: {flexDirection:'row',alignItems:'center',gap:10,padding:12,borderRadius:12,borderColor:'#715B36',borderWidth:1,backgroundColor:'#261F14',minHeight:68},
  innerChoice:{flexDirection:'row',alignItems:'center',gap:11,marginTop:10,padding:12,borderWidth:1,borderColor:'#66532F',backgroundColor:'#242016',borderRadius:14,minHeight:64},
  innerAccept:{backgroundColor:GOLD,borderRadius:10,paddingHorizontal:10,paddingVertical:10},
  innerAcceptText:{color:'#101010',fontWeight:'900',fontSize:10},
  modalShade:{flex:1,backgroundColor:'rgba(0,0,0,0.84)',justifyContent:'center',paddingHorizontal:18,paddingVertical:35},
  modalPanel:{backgroundColor:'#14110C',borderColor:'#D3A54D',borderWidth:1.5,borderRadius:24,padding:20,maxHeight:'92%'},
  modalTop:{flexDirection:'row',alignItems:'center',gap:9,marginBottom:12},
  modalKicker:{color:GOLD,fontSize:10,letterSpacing:1,fontWeight:'900',flex:1},
  modalTitle:{color:'#FFF1C8',fontSize:25,fontWeight:'900',marginBottom:12},
  modalPerson:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#242017',borderRadius:15,padding:12,marginBottom:13},
  modalGoalList:{maxHeight:150,borderRadius:12,backgroundColor:'#211E18',marginTop:6,marginBottom:10},
  modalPrivacy:{flexDirection:'row',gap:10,padding:12,borderRadius:13,backgroundColor:'#292317',marginBottom:12},
  modalPrivacyText:{color:'#E2D4B8',fontSize:12,lineHeight:18,flex:1},
  dialogPanel:{backgroundColor:'#14110C',borderColor:'#D3A54D',borderWidth:1.5,borderRadius:24,padding:23,gap:8},
  dialogBody:{color:'#E2D4B8',fontSize:14,lineHeight:22,marginBottom:8},
  manageToggle:{borderWidth:1,borderColor:'#8D6C34',borderRadius:14,padding:15,marginTop:10,marginBottom:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  manageToggleText:{color:'#FFD46B',fontSize:11,fontWeight:'900',letterSpacing:.5},
  circleMission: { paddingVertical: 12, paddingHorizontal: 3 },
  circleMissionTitle: { color: TEXT, fontSize: 19, fontWeight: '900' },
  page: { flex: 1, backgroundColor: BG },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BG },
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 60 },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, minHeight: 48, paddingHorizontal: 8, paddingRight: 16, marginBottom: 5, borderRadius: 12 },
  backText: { color: GOLD, fontWeight: '900', fontSize: 12, letterSpacing: 1.6 },
  masthead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 13 },
  kicker: { color: GOLD, fontSize: 10, letterSpacing: 1.2, fontWeight: '900', flex: 1 },
  title: { fontSize: 34, fontWeight: '900', color: TEXT, lineHeight: 39, letterSpacing: -0.7 },
  description: { color: DIM, fontSize: 13, lineHeight: 20, marginTop: 10, marginBottom: 19 },
  segments: { flexDirection: 'row', backgroundColor: '#1D1A14', borderRadius: 17, padding: 4, borderColor: LINE, borderWidth: 1 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 13, paddingVertical: 13 },
  segmentOn: { backgroundColor: GOLD },
  segmentText: { color: '#BEB6A2', fontWeight: '900', letterSpacing: 0.8, fontSize: 10 },
  segmentTextOn: { color: '#080808' },
  heading: { color: GOLD, fontWeight: '900', fontSize: 12, letterSpacing: 1.25, marginBottom: 5 },
  muted: { color: DIM, fontSize: 13, lineHeight: 19, marginTop: 4 },
  hint: { backgroundColor: '#201B13', borderRadius: 18, borderWidth: 1, borderColor: '#63502D', padding: 17, marginTop: 15 },
  hintTitle: { fontSize: 17, fontWeight: '800', color: TEXT, marginBottom: 5 },
  notice: { backgroundColor: '#2B1C15', borderColor: '#75513E', borderWidth: 1, borderRadius: 16, padding: 14, marginTop: 18 },
  message: { borderTopWidth: 1, borderTopColor: LINE, marginTop: 14, paddingTop: 9 },
  card: { backgroundColor: CARD, borderWidth: 1, borderColor: '#3C352A', borderRadius: 18, padding: 16, marginTop: 11 },
  smallCap: { color: GOLD, fontSize: 10, fontWeight: '900', letterSpacing: 1.15, marginTop: 8, marginBottom: 6 },
  cardTitle: { color: TEXT, fontSize: 18, fontWeight: '800', marginBottom: 3 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 12 },
  button: { backgroundColor: GOLD, borderColor: GOLD, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  outline: { backgroundColor: '#201B13', borderColor: '#806334' },
  buttonText: { fontSize: 11, color: '#060606', fontWeight: '900', letterSpacing: 0.5 },
  input: { borderBottomWidth: 1, borderBottomColor: '#7B6949', paddingHorizontal: 8, paddingVertical: 11, color: TEXT, fontSize: 14 },
  inviteCode: { color: GOLD, fontSize: 26, letterSpacing: 2, fontWeight: '900', marginTop: 15 },
  avatar: { width: 45, height: 45, borderRadius: 23, borderWidth: 2, borderColor: GOLD, backgroundColor: '#292112', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: GOLD, fontSize: 20, fontWeight: '900' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 11 },
  chip: { paddingHorizontal: 12, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: '#615039', backgroundColor: '#201C15' },
  chipOn: { backgroundColor: GOLD, borderColor: GOLD },
  chipText: { color: '#E6D1A6', fontSize: 12, fontWeight: '700' },
  chipTextOn: { color: '#11100C' },
  danger: { textAlign: 'right', color: '#D7A58B', fontSize: 10, fontWeight: '800', letterSpacing: 1.1, paddingTop: 17, paddingBottom: 3 },
  link: { color: GOLD, fontWeight: '900', letterSpacing: 0.7, fontSize: 11 },
  choiceCard: { marginTop: 12, padding: 15, borderWidth: 1, borderColor: LINE, borderRadius: 15, backgroundColor: '#1E1B16', gap: 7 },
  choiceOn: { borderColor: GOLD, backgroundColor: '#262015' },
  choiceTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inviteNewInfo: { marginTop: 14, backgroundColor: '#242018', borderRadius: 14, padding: 15, gap: 11 },
  goalSelector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, borderColor: '#826837', borderWidth: 1, borderRadius: 13, paddingVertical: 14, paddingHorizontal: 15, gap: 10 },
  goalSelectorText: { color: TEXT, fontSize: 14, fontWeight: '700', flex: 1 },
  goalChoices: { maxHeight: 245, marginTop: 5, borderRadius: 12, backgroundColor: '#211E18', overflow: 'hidden' },
  goalChoice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomColor: '#373027', borderBottomWidth: 1, paddingVertical: 12, paddingHorizontal: 13 },
  goalChoiceSelected: { backgroundColor: '#423520' },
  goalChoiceText: { flex: 1, fontSize: 13, color: TEXT },
  peopleLanding: { marginTop: 14, borderRadius: 21, borderWidth: 1, borderColor: '#65502D', backgroundColor: '#17140F', padding: 17 },
  peopleHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  peopleTitle: { color: TEXT, fontSize: 22, fontWeight: '900', marginTop: 2 },
  peopleStrip: { paddingVertical: 18, gap: 16 },
  personPortrait: { width: 83, alignItems: 'center', gap: 7 },
  personName: { color: TEXT, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  quickActions: { flexDirection: 'row', gap: 10, marginTop: 17 },
  quickAction: { flex: 1, minWidth: 0, backgroundColor: '#242016', borderWidth: 1, borderColor: '#534329', borderRadius: 15, padding: 13, gap: 8 },
  quickTitle: { color: TEXT, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  quickDescription: { color: DIM, fontSize: 11, lineHeight: 16 },
  winsShortcut: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: '#4A3C26', paddingTop: 15, marginTop: 18 },
  winsShortcutTitle: { color: TEXT, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  overview: { flexDirection:'row', alignItems:'center', backgroundColor:'#15130F', borderWidth:1, borderColor:'#4E4028', borderRadius:20, paddingVertical:15, marginBottom:17 },
  overviewStat: { flex:1, alignItems:'center', gap:5 },
  overviewNumber: { color:TEXT, fontSize:25, fontWeight:'900' },
  overviewDenom: { color:DIM, fontSize:13, fontWeight:'600' },
  overviewLabel: { color:'#C5BCA9', fontSize:9, fontWeight:'900', letterSpacing:0.7, textAlign:'center' },
  overviewDivider: { width:1, height:52, backgroundColor:'#403725' },
  teamHero: { marginTop:18, backgroundColor:'#1D180F', borderColor:'#806232', borderWidth:1, borderRadius:23, padding:21, overflow:'hidden' },
  teamHeroIcon: { width:51, height:51, borderRadius:16, backgroundColor:'#332914', justifyContent:'center', alignItems:'center', marginBottom:14 },
  teamHeroKicker: { color:GOLD, fontSize:10, letterSpacing:2, fontWeight:'900' },
  teamHeroTitle: { color:TEXT, fontSize:30, fontWeight:'900', marginTop:6 },
  teamHeroDescription: { color:'#D3C8B4', fontSize:13, lineHeight:21, marginTop:8 },
  teamSummaryRow: { flexDirection:'row', gap:8, marginTop:20 },
  teamSummary: { flex:1, backgroundColor:'#2B2417', borderRadius:12, paddingVertical:12, alignItems:'center' },
  teamSummaryNumber: { color:GOLD, fontSize:23, fontWeight:'900' },
  teamSummaryLabel: { color:'#E3D7BE', fontSize:9, letterSpacing:0.5, fontWeight:'800', marginTop:4 },
  requestBanner: { flexDirection:'row', gap:12, alignItems:'center', backgroundColor:'#2A2215', borderRadius:15, borderWidth:1, borderColor:'#8B6B36', padding:14, marginTop:12 },
  requestTitle: { color:TEXT, fontSize:15, fontWeight:'800' },
  pathCard: { backgroundColor:'#171511', borderWidth:1, borderColor:'#5C4A2D', borderRadius:21, padding:17, marginTop:13 },
  pathPersonRow: { flexDirection:'row', alignItems:'center', gap:12 },
  pathRelationship: { color:GOLD, fontSize:10, letterSpacing:1.2, fontWeight:'900' },
  pathPersonName: { color:TEXT, fontSize:18, fontWeight:'900', marginTop:4 },
  pathDivider: { height:1, backgroundColor:'#463A28', marginTop:15, marginBottom:10 },
  pathGoalTitle: { color:TEXT, fontSize:20, fontWeight:'900', marginTop:3 },
  pathRole: { color:'#D7B973', fontSize:12, marginTop:5, fontWeight:'700' },
  emptyPaths: { backgroundColor:'#1B1711', borderRadius:21, borderWidth:1, borderColor:'#51402A', padding:22, marginTop:14, gap:9, alignItems:'flex-start' },
  emptyPathsTitle: { color:TEXT, fontSize:19, fontWeight:'900' },
  footer: { marginTop: 33, marginBottom: 35, paddingTop: 19, borderTopWidth: 1, borderTopColor: LINE, alignItems: 'center' },
  footerText: { color: DIM, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
