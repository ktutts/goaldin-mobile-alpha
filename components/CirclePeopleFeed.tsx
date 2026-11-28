import EarnedCelebration from './EarnedCelebration';
import {claimEarnedMoment} from '../lib/earnedMomentumStore';
import {earnedScore,earnedWins,earnedLevel,parseMomentum,type Momentum} from '../lib/earnedMomentum';
import { KeyboardModalBody, DoneTyping } from '@/components/KeyboardModalBody';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '@/lib/supabase';
import CircleAvatar from '@/components/CircleAvatar';
import GoalDinEmojiKeyboard from '@/components/GoalDinEmojiKeyboard';
import GoalDinEmojiText from '@/components/GoalDinEmojiText';
import {prioritizeCirclePosts} from '@/lib/circleFollowThrough';
import BrandCrown from '@/components/BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND

// This feed never queries another user's Goals, WHY, health, notes, or photos.
// All feed items are explicitly published by their author; access is checked by
// the Supabase RPC against current, accepted Inner 5 / Network relationships.
const GOLD = '#F2C960';
const TEXT = '#F6F0E4';
const MUTED = '#B8AFA0';
const PHOTO_BUCKET = 'goaldin-circle-feed';
const PHOTO_LIMIT = 6 * 1024 * 1024; // Private 6 MB image limit, also enforced by Storage.
type DraftPhoto = { uri: string; bytes: ArrayBuffer; extension: 'jpg' | 'png' | 'webp'; mime: string };

// expo-image-picker can return base64 on Android and iOS. Decode for Supabase
// Storage; uploading a file:// URI as the binary payload does not work.
function decodePhoto(base64: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chars = base64.replace(/^data:[^,]*,/, '').replace(/\s/g, '').replace(/=+$/, '');
  if (Math.floor(chars.length * 3 / 4) > PHOTO_LIMIT + 4) {
    throw new Error('Choose a smaller photo (6 MB or less).');
  }
  const bytes = new Uint8Array(Math.floor(chars.length * 3 / 4));
  let n = 0, bits = 0, index = 0;
  for (const c of chars) {
    const digit = alphabet.indexOf(c);
    if (digit === -1) throw new Error('Photo could not be read. Try another picture.');
    n = (n << 6) | digit; bits += 6;
    if (bits >= 8) { bits -= 8; bytes[index++] = (n >> bits) & 255; }
  }
  return bytes.subarray(0, index);
}
function photoFormat(bytes: Uint8Array): {extension:'jpg'|'png'|'webp';mime:string} {
  if (bytes.length > 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255)
    return {extension:'jpg',mime:'image/jpeg'};
  if (bytes.length > 8 && [137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))
    return {extension:'png',mime:'image/png'};
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0,4))==='RIFF' &&
      String.fromCharCode(...bytes.slice(8,12))==='WEBP')
    return {extension:'webp',mime:'image/webp'};
  throw new Error('Choose a JPEG, PNG, or WebP photo.');
}
type FeedKind = 'progress' | 'milestone' | 'help' | 'group' | 'rhythm';
type Audience = 'inner5' | 'friends' | 'selected';
type FeedPhoto = { post_id: string; photo_path: string };
type FeedRow = {
  id: string; author_id: string; author_name: string; kind: FeedKind;
  body: string; audience: Audience; goal_title: string | null;
  created_at: string; mine: boolean; cheers: number; cheered: boolean;
};
type Person = { id: string; name: string };
type GoalOption = { id: string; title: string };
type Invitation = { invite_id: string; person_name: string; goal_title: string };
type FeedFilter = 'all' | 'inner' | 'friends' | 'help' | 'plans' | 'wins' | 'mine';
type MomentumAudience = 'private' | 'inner5' | 'friends';
type MomentumVisibility = { days_audience: MomentumAudience; level_audience: MomentumAudience };
type VisibleMomentum = { author_id: string; days_showed_up: number | null; level_value: number | null };
const EMPTY_MOMENTUM: Momentum = { days_showed_up: 0, completed_moves: 0, completed_milestones: 0, achieved_goals: 0 };
function audienceTitle(a:MomentumAudience):string { return a==='private'?'PRIVATE':a==='inner5'?'INNER 5':'FRIENDS'; }

// One consistent emoji per publishable feed type. Path invitations are separate,
// derived from existing accepted goal-team invitation data (not feed posts).
const KIND_OPTIONS: { id: FeedKind; title: string; emoji: string }[] = [
  { id: 'progress', title: 'Progress', emoji: '👣' },
  { id: 'milestone', title: 'Milestone', emoji: '🏆' },
  { id: 'help', title: 'Need help', emoji: '📣' },
  { id: 'group', title: 'Group plan', emoji: '👥' },
  { id: 'rhythm', title: 'Showing up', emoji: '🔥' },
];
const INVITATION_EMOJI = '🤝';
const KIND_HEADLINE: Record<FeedKind,string> = {
  progress: 'is making progress', milestone: 'shared a milestone',
  help: 'could use a hand', group: 'has a group idea', rhythm: 'is staying GOAL’D IN',
};
function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function showTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const hours = (Date.now()-date.getTime())/3600000;
  if (hours >= 0 && hours < 1) return 'Recently';
  if (hours >= 1 && hours < 24) return `${Math.floor(hours)}h ago`;
  if (hours >= 24 && hours < 48) return 'Yesterday';
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric'});
}
function actionChip(label: string, selected: boolean, onPress: () => void) {
  return (
    <Pressable key={label} accessibilityRole="button" accessibilityState={{selected}} onPress={onPress}
      style={[styles.chip,selected&&styles.chipActive]}>
      <Text style={[styles.chipText,selected&&styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}
export default function CirclePeopleFeed({
  selfId, inner, friends, goals, invitations, onOfferHelp, onEncourage, onReviewInvites, onSharePath, onOpenNetwork, onOpenPerson, onEditPhoto, onDoNow, avatarRefreshKey, appearance='signature', composeSignal=0, compact=false, progressSignal=0, onVisiblePosts, personFilter='', onClearPersonFilter,
}: {
  selfId: string;
  appearance?:'signature'|'simple'; composeSignal?:number; compact?:boolean; progressSignal?:number; onVisiblePosts?:(rows:FeedRow[])=>void; personFilter?:string; onClearPersonFilter?:()=>void;
  inner: Person[]; friends: Person[]; goals: GoalOption[]; invitations: Invitation[];
  onOfferHelp: (memberId: string, message: string, kind?:'group') => void;
  onEncourage: (memberId: string, message: string) => void;
  onReviewInvites: () => void; onSharePath: () => void; onOpenNetwork: () => void;
  onOpenPerson:(memberId:string)=>void; onEditPhoto:()=>void; onDoNow:()=>void; avatarRefreshKey:number;
}) {
  const [rows,setRows] = useState<FeedRow[]>([]);

  const handledCompose=useRef(composeSignal);
  useEffect(()=>{if(composeSignal!==handledCompose.current){handledCompose.current=composeSignal;if(!compose)openCompose('progress');}},[composeSignal]);
  const [photoPaths,setPhotoPaths] = useState<Record<string,string>>({});
  const [photoUrls,setPhotoUrls] = useState<Record<string,string>>({});
  const [viewerPhotoUrl,setViewerPhotoUrl] = useState<string|null>(null);
  const [draftPhoto,setDraftPhoto] = useState<DraftPhoto|null>(null);
  const [pickingPhoto,setPickingPhoto] = useState(false);
  const [photoAudienceConfirmed,setPhotoAudienceConfirmed] = useState(false);
  const [days,setDays] = useState<string[]>([]);
  const [momentum,setMomentum] = useState<Momentum>(EMPTY_MOMENTUM);
  const [visibility,setVisibility] = useState<MomentumVisibility>({days_audience:'private',level_audience:'private'});
  const [visibleBadges,setVisibleBadges] = useState<Record<string,VisibleMomentum>>({});
  const [momentumOpen,setMomentumOpen] = useState(false);
  const handledProgress=useRef(progressSignal);
  useEffect(()=>{if(progressSignal!==handledProgress.current){handledProgress.current=progressSignal;setMomentumOpen(true);}},[progressSignal]);
  const [levelMoment,setLevelMoment] = useState<{kind:'level'|'progress';level:number;score:number}|null>(null);
  const [hasMore,setHasMore] = useState(false);
  const [olderBusy,setOlderBusy] = useState(false);
  const [privacyBusy,setPrivacyBusy] = useState(false);
  const [ready,setReady] = useState(true);
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);
  const [momentumReady,setMomentumReady] = useState(false);
  const loadSequence=useRef(0);
  const [busy,setBusy] = useState(false);
  const [filter,setFilter] = useState<FeedFilter>('all');
  const [compose,setCompose] = useState(false);
  const [shareReceipt,setShareReceipt]=useState(false);
  const [kind,setKind] = useState<FeedKind>('progress');
  const [body,setBody] = useState('');
  const [audience,setAudience] = useState<Audience>('inner5');
  const [targets,setTargets] = useState<string[]>([]);
  const [goal,setGoal] = useState<string | null>(null);
  const [goalPickerOpen,setGoalPickerOpen] = useState(false);
  const [goalSearch,setGoalSearch] = useState('');
  const allFriends = useMemo(() => {
    const m = new Map<string,Person>();
    [...inner,...friends].forEach(p => {if(p.id) m.set(p.id,p);});
    return [...m.values()];
  },[inner,friends]);
  const innerIds = useMemo(() => new Set(inner.map(x=>x.id)),[inner]);
  // Never display cached updates from a removed connection, even during refresh.
  const allowedIds=useMemo(()=>new Set(allFriends.map(p=>p.id)),[allFriends]);
  const allowedRows=useMemo(()=>rows.filter(p=>p.author_id===selfId||allowedIds.has(p.author_id)),[rows,selfId,allowedIds]);
  const lastReport=useRef<FeedRow[]|null>(null);
  const lastAllowedKey=useRef('');
  const allowedKey=allowedRows.map(r=>r.id).join(',');
  useEffect(()=>{if(lastReport.current===rows&&allowedKey===lastAllowedKey.current)return;lastReport.current=rows;lastAllowedKey.current=allowedKey;onVisiblePosts?.(allowedRows);},[rows,allowedKey,onVisiblePosts]);
  // Read ONLY photo paths that the current signed-in viewer is authorized to see.
  // Storage then checks the same relationship again before issuing a signed URL.
  const loadPhotos = useCallback(async (posts: FeedRow[], reset=false) => {
    const ids=posts.map(p=>p.id).filter(Boolean);
    if (!ids.length) { if(reset){setPhotoPaths({});setPhotoUrls({});} return; }
    try {
      const {data,error}=await supabase.rpc('goald_circle_feed_photo_paths',{p_posts:ids.slice(0,50)});
      if(error) throw error;
      const authorized=(data||[]) as FeedPhoto[];
      const paths:Record<string,string>={};
      const urls:Record<string,string>={};
      await Promise.all(authorized.map(async row=>{
        if (!row.photo_path) return;
        paths[row.post_id]=row.photo_path;
        const {data:link,error:linkError}=await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(row.photo_path,180);
        if (!linkError && link?.signedUrl) urls[row.post_id]=link.signedUrl;
      }));
      setPhotoPaths(prev=>reset?paths:{...prev,...paths});
      setPhotoUrls(prev=>reset?urls:{...prev,...urls});
    } catch(e) {console.warn('Private Circle photos unavailable:',e);if(reset){setPhotoPaths({});setPhotoUrls({});}}
  },[]);
  async function viewPhoto(postId:string) {
    const path=photoPaths[postId];
    if(!path)return;
    const {data,error}=await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path,180);
    if(error||!data?.signedUrl){Alert.alert('Photo unavailable','This photo may no longer be shared with you.');return;}
    setViewerPhotoUrl(data.signedUrl);
  }
  async function choosePhoto(source:'camera'|'gallery') {
    if(pickingPhoto||busy)return;
    try {
      if(source==='camera') {
        const permission=await ImagePicker.requestCameraPermissionsAsync();
        if(!permission.granted) {Alert.alert('Camera permission','Allow camera access to take a photo.');return;}
      }
      // Gallery opens the system photo picker; no broad library permission needed.
      setPickingPhoto(true);
      const options:ImagePicker.ImagePickerOptions={mediaTypes:['images'],allowsEditing:true,aspect:[4,3],quality:0.7,base64:true};
      const picked=source==='camera'?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
      if(picked.canceled||!picked.assets?.[0])return;
      const asset=picked.assets[0];
      if(!asset.base64)throw new Error('This photo could not be opened. Try another.');
      const bytes=decodePhoto(asset.base64);
      if(bytes.byteLength<100 || bytes.byteLength>PHOTO_LIMIT)throw new Error('Choose a photo under 6 MB.');
      const format=photoFormat(bytes);
      // Selecting an image never uploads or publishes it. Audience selection
      // must be deliberate for every photo post, even if a prior text post had a default.
      setDraftPhoto({uri:asset.uri,bytes:bytes.buffer as ArrayBuffer, ...format});
      setAudience('selected');setTargets([]);setPhotoAudienceConfirmed(false);
    }catch(e:any){Alert.alert('Could not add photo',e?.message||'Try another picture.');}
    finally{setPickingPhoto(false);}
  }
  const addVisibleBadges = useCallback(async (posts:FeedRow[]) => {
    const ids=[...new Set(posts.filter(p=>!p.mine).map(p=>p.author_id))];
    if(!ids.length)return;
    try {
      const {data,error}=await supabase.rpc('goald_circle_visible_momentum',{p_authors:ids.slice(0,50)});
      if(error)throw error;
      const map:Record<string,VisibleMomentum>={};
      ((data||[]) as VisibleMomentum[]).forEach(v=>{map[v.author_id]=v;});
      setVisibleBadges(prev=>{const latest={...prev};ids.forEach(id=>{delete latest[id];});return {...latest,...map};});
    } catch(e) { console.warn('Optional shared momentum badges unavailable:',e); }
  },[]);
  const load = useCallback(async () => {
    if (!selfId) return;
    const sequence=++loadSequence.current;
    if(!selfId){setRows([]);setLoading(false);return;}
    setRefreshing(true);
    try {
      // Required feed first. Optional streak/level failures must not hide posts.
      const activity=await supabase.rpc('goald_circle_feed_list',{p_limit:20});
      if(sequence!==loadSequence.current)return;
      if(activity.error)throw activity.error;
      const nextRows=(activity.data || []) as FeedRow[];
      setVisibleBadges({});setRows(nextRows);setHasMore(nextRows.length===20);setReady(true);setLoading(false);
      void addVisibleBadges(nextRows);
      void loadPhotos(nextRows,true);
      const [weeklyResult,summaryResult,preferencesResult] = await Promise.allSettled([
        supabase.rpc('goald_circle_my_showed_up_days'),
        supabase.rpc('goald_circle_my_momentum_summary'),
        supabase.rpc('goald_circle_my_momentum_visibility'),
      ]);
      if(sequence!==loadSequence.current)return;
      if(weeklyResult.status!=='fulfilled'||summaryResult.status!=='fulfilled'||preferencesResult.status!=='fulfilled'||weeklyResult.value.error||summaryResult.value.error||preferencesResult.value.error){
        setMomentumReady(false);setMomentumOpen(false);setLevelMoment(null);return;
      }
      const weekly=weeklyResult.value,summary=summaryResult.value,preferences=preferencesResult.value;
      const nextMomentum=parseMomentum(summary.data);
      if(!nextMomentum){setMomentumReady(false);setMomentumOpen(false);setLevelMoment(null);return;}
      const prefs=Array.isArray(preferences.data)?preferences.data[0]:preferences.data;
      setMomentum(nextMomentum);
      setVisibility({days_audience:prefs?.days_audience||'private',level_audience:prefs?.level_audience||'private'});
      setDays(((weekly.data||[]) as {local_day:string}[]).map(x=>x.local_day));
      setMomentumReady(true);
      // One shared claim prevents TODAY and Circle celebrating the same score twice.
      try {
        const kind=await claimEarnedMoment(selfId,nextMomentum,()=>sequence===loadSequence.current);
        if(kind&&sequence===loadSequence.current)setLevelMoment({kind,level:earnedLevel(nextMomentum),score:earnedScore(nextMomentum)});
      } catch(e) {console.warn('Local earned moment baseline unavailable:',e);}
    } catch(e) {
      if(sequence!==loadSequence.current)return;
      console.warn('Circle feed unavailable:',e);
      setReady(false);setMomentumReady(false);setMomentumOpen(false);setLevelMoment(null);
      setRows([]);setHasMore(false);setPhotoPaths({});setPhotoUrls({});setVisibleBadges({});
    } finally {if(sequence===loadSequence.current){setLoading(false);setRefreshing(false);}}
  },[selfId,addVisibleBadges,loadPhotos]);
  useFocusEffect(useCallback(() => {setRows([]);setPhotoPaths({});setPhotoUrls({});setViewerPhotoUrl(null);void load();return()=>{loadSequence.current++;setLevelMoment(null);};},[load]));
  const checkedToday = useMemo(()=>new Set(days).has(localDateKey(new Date())),[days]);
  async function loadOlder(){
    if(refreshing||olderBusy||!hasMore||rows.length===0)return;
    setOlderBusy(true);
    const sequence=loadSequence.current;
    try{
      const last=rows[rows.length-1];
      const {data,error}=await supabase.rpc('goald_circle_feed_list',{p_limit:20,p_before:last.created_at});
      if(error)throw error;
      if(sequence!==loadSequence.current)return;
      const next=(data||[]) as FeedRow[];
      setRows(prev=>[...prev,...next.filter(item=>!prev.some(old=>old.id===item.id))]);
      setHasMore(next.length===20);
      void addVisibleBadges(next);
      void loadPhotos(next);
    }catch(e:any){Alert.alert('Could not load older updates',e?.message||'Try again.');}
    finally{setOlderBusy(false);}
  }
  async function changeVisibility(metric:'days'|'level', next:MomentumAudience){
    if(privacyBusy||!ready||!momentumReady)return;
    setPrivacyBusy(true);
    try {
      const {error}=await supabase.rpc('goald_circle_set_momentum_visibility',{p_metric:metric,p_audience:next});
      if(error)throw error;
      setVisibility(prev=>({...prev,[metric==='days'?'days_audience':'level_audience']:next}));
    }catch(e:any){Alert.alert('Could not update sharing',e?.message||'Try again.');}
    finally{setPrivacyBusy(false);}
  }
  const filtered = prioritizeCirclePosts(allowedRows.filter(item => {
    if(personFilter) return item.author_id===personFilter;
    if (filter==='mine') return item.mine;
    if (filter==='help') return item.kind==='help';
    if (filter==='plans') return item.kind==='group';
    if (filter==='wins') return item.kind==='milestone'||item.kind==='progress'||item.kind==='rhythm';
    if (filter==='inner') return item.mine || innerIds.has(item.author_id);
    if (filter==='friends') return item.mine || !innerIds.has(item.author_id);
    return true;
  }));
  async function markToday() {
    if (busy || checkedToday || !momentumReady) return;
    setBusy(true);
    try {
      const {error}=await supabase.rpc('goald_circle_mark_showed_up',{p_local_day:localDateKey(new Date())});
      if(error) throw error;
      await load();
    } catch(e:any) {Alert.alert('Could not save today',e?.message||'Try again.');}
    finally {setBusy(false);}
  }
  function openCompose(type:FeedKind='progress',prefill='') {
    setShareReceipt(false);setKind(type);setBody(prefill);setGoal(null);setGoalPickerOpen(false);setGoalSearch('');setTargets([]);setAudience(inner.length?'inner5':'friends');setDraftPhoto(null);setPhotoAudienceConfirmed(false);setCompose(true);
  }
  async function publish() {
    const message=body.trim() || (draftPhoto?'Shared a photo 📷':'');
    if(busy || message.length<3)return;
    if(draftPhoto && !photoAudienceConfirmed){Alert.alert('Photo audience','Choose who can see your photo before sharing.');return;}
    if(audience==='selected' && !targets.length) {Alert.alert('Choose your people','Select at least one accepted friend.');return;}
    if(audience==='inner5' && !inner.length) {Alert.alert('Choose your people','Add someone to your Inner 5 or select Friends.');return;}
    if(audience==='friends' && !allFriends.length) {Alert.alert('Connect first','Add an accepted friend to your Network or Circle.');return;}
    setBusy(true);
    let uploadedPath:string|null=null;
    try {
      if(draftPhoto) {
        const {data:{user},error:authError}=await supabase.auth.getUser();
        if(authError||!user||user.id!==selfId) throw new Error('Sign in again to share a photo.');
        // Unique private object name; never use a public URL or overwrite others.
        const path=`${user.id}/feed/${Date.now()}-${Math.floor(Math.random()*1_000_000_000)}.${draftPhoto.extension}`;
        const uploaded=await supabase.storage.from(PHOTO_BUCKET).upload(path,draftPhoto.bytes,{
          contentType:draftPhoto.mime,cacheControl:'120',upsert:false,
        });
        if(uploaded.error)throw uploaded.error;
        uploadedPath=path;
      }
      // A photo publication succeeds only when the server verifies its owner,
      // type, existing Storage object and selected audience.
      const {error}=draftPhoto
        ? await supabase.rpc('goald_circle_feed_photo_publish',{
            p_kind:kind,p_body:message,p_audience:audience,p_goal:goal,
            p_targets:audience==='selected'?targets:[],p_photo_path:uploadedPath,
          })
        : await supabase.rpc('goald_circle_feed_publish',{
            p_kind:kind,p_body:message,p_audience:audience,p_goal:goal,p_targets:audience==='selected'?targets:[],
          });
      if(error)throw error;
      setCompose(false);setBody('');setDraftPhoto(null);setPhotoAudienceConfirmed(false);
      if(appearance==='signature')void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
      setShareReceipt(true);
      await load();
    } catch(e:any) {
      // A network failure may arrive AFTER the server committed the post.
      // Verify its state before deleting the uploaded object to avoid a broken
      // picture on a post that was in fact successfully published.
      let statusKnown=true,wasPublished=false;
      if(uploadedPath) {
        const result=await supabase.rpc('goald_circle_feed_my_photo_published',{p_photo_path:uploadedPath});
        if(result.error)statusKnown=false;
        else wasPublished=result.data===true;
        if(statusKnown&&!wasPublished){
          const cleanup=await supabase.storage.from(PHOTO_BUCKET).remove([uploadedPath]);
          if(cleanup.error)console.warn('Unused private feed photo cleanup needed:',cleanup.error);
        }
      }
      if(wasPublished){setCompose(false);setBody('');setDraftPhoto(null);setPhotoAudienceConfirmed(false);setShareReceipt(true);await load();}
      else Alert.alert('Could not confirm photo sharing',statusKnown
        ? (e?.message||'Nothing was published. Your draft is still here.')
        : 'Connection interrupted. Refresh the feed before retrying to avoid a duplicate post. Your private photo remains protected.');
    } finally {setBusy(false);}
  }
  async function cheer(post:FeedRow) {
    if(busy) return;
    setBusy(true);
    try {
      const {error}=await supabase.rpc('goald_circle_feed_toggle_cheer',{p_post:post.id});
      if(error) throw error;
      // Confirmed server action only; never manufacture wins or reaction counts.
      if(!post.cheered&&appearance==='signature') void Haptics.selectionAsync().catch(()=>{});
      await load();
    } catch(e:any) {Alert.alert('Could not send encouragement',e?.message||'Try again.');}
    finally {setBusy(false);}
  }
  function remove(post:FeedRow) {
    Alert.alert('Remove this update?','It will disappear from your friends’ feed.',[
      {text:'Cancel',style:'cancel'},
      {text:'Remove',style:'destructive',onPress:()=>{void (async()=>{
        if(busy) return;
        setBusy(true);
        try {
          const photoPath=photoPaths[post.id];
          const {error}=await supabase.rpc('goald_circle_feed_delete',{p_post:post.id});
          if(error) throw error;
          // Remove the now-unshared file. If cleanup fails, the private bucket
          // still denies every former recipient (only the owner retains access).
          if(photoPath?.startsWith(`${selfId}/feed/`)){
            const cleanup=await supabase.storage.from(PHOTO_BUCKET).remove([photoPath]);
            if(cleanup.error)console.warn('Old private feed photo cleanup needed:',cleanup.error);
          }
          await load();
        } catch(e:any) {Alert.alert('Could not remove',e?.message||'Try again.');}
        finally {setBusy(false);}
      })();}},
    ]);
  }
  const offer = (p:FeedRow) => p.kind==='group'?onOfferHelp(p.author_id,p.body.slice(0,115),'group'):onOfferHelp(p.author_id,p.body);
  const renderMomentum=()=>(<View style={styles.momentumExpanded}>
        <Text style={styles.momentumValue}>🔥 {momentum.days_showed_up} days · Level {earnedLevel(momentum)}</Text>
        <Text style={styles.momentumHelp}>Days you chose to show up · never reset for a missed day.</Text>
        <Pressable accessibilityRole="button" disabled={busy||checkedToday||!ready} onPress={()=>void markToday()} style={styles.momentumMark}>
          <Text style={styles.rhythmLink}>{checkedToday?'✓ SHOWED UP TODAY':'+ MARK TODAY'}</Text>
        </Pressable>
        <Text style={styles.momentumHelp}>Earned: {momentum.completed_moves} completed Moves · {momentum.completed_milestones} milestones · {momentum.achieved_goals} achieved goals</Text>
        <Text style={styles.momentumHelp}>Level progress: {earnedScore(momentum)%8}/8 toward Level {earnedLevel(momentum)+1}</Text>
        <Text style={styles.privacyHeading}>WHO SEES MY STREAK?</Text>
        <View style={styles.filters}>
          {(['private','inner5','friends'] as MomentumAudience[]).map(a=>actionChip(audienceTitle(a),visibility.days_audience===a,()=>void changeVisibility('days',a)))}
        </View>
        <Text style={styles.privacyHeading}>WHO SEES MY LEVEL?</Text>
        <View style={styles.filters}>
          {(['private','inner5','friends'] as MomentumAudience[]).map(a=>actionChip(audienceTitle(a),visibility.level_audience===a,()=>void changeVisibility('level',a)))}
        </View>
        <Pressable accessibilityRole="button" onPress={()=>{setMomentumOpen(false);openCompose('rhythm',`🔥 I've shown up ${momentum.days_showed_up} days. GOAL’D IN Level ${earnedLevel(momentum)} · ${earnedWins(momentum)} earned wins!`);}}>
          <Text style={styles.rhythmLink}>SHARE AN UPDATE →</Text>
        </Pressable>
      </View>);
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View style={styles.headerTitle}><Text style={compact?styles.activityTitle:styles.title}>{compact?'Circle Activity':'CIRCLE FEED'}</Text></View>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh Circle feed" disabled={refreshing||olderBusy||busy} onPress={()=>void load()} style={styles.refreshButton}>
          {refreshing?<ActivityIndicator color={GOLD} size="small"/>:<Ionicons name="refresh" color={GOLD} size={20}/>}
        </Pressable>
        {!compact&&<Pressable accessibilityRole="button" onPress={()=>openCompose('progress')} style={styles.shareButton}>
          <Ionicons name="add" size={17} color="#14100A"/><Text style={styles.shareText}>SHARE</Text>
        </Pressable>}</View>
      </View>
      {!compact&&<View style={styles.togetherRow}>
        <Pressable accessibilityRole="button" onPress={()=>openCompose('milestone')} style={styles.together}><BrandCrown size={19}/><Text style={styles.togetherText}>SHARE A WIN</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>openCompose('group')} style={styles.together}><Ionicons name="people-outline" color={GOLD} size={19}/><Text style={styles.togetherText}>LET'S DO IT</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>openCompose('help')} style={styles.together}><Ionicons name="hand-left-outline" color={GOLD} size={19}/><Text style={styles.togetherText}>NEED HELP</Text></Pressable>
      </View>}
      {shareReceipt&&<View style={[styles.invitation,{alignItems:'center'}]} accessibilityLiveRegion="polite"><BrandCrown size={22}/><View style={{flex:1}}><Text style={styles.postName}>SHARED ✓</Text><Text style={styles.meta}>Your update was published to the audience you chose.</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Dismiss shared confirmation" onPress={()=>setShareReceipt(false)}><Ionicons name="close" size={22} color={GOLD}/></Pressable></View>}
      {/* My Streak counts all explicitly marked days; it never resets after a missed day. */}
      {!compact&&momentumReady&&<View style={styles.momentumRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`My streak. ${momentum.days_showed_up} days showed up. Options.`}
          onPress={()=>setMomentumOpen(x=>!x)} style={styles.momentumTile}>
          <Text style={styles.momentumCaption}>🔥 MY STREAK</Text>
          <Text style={styles.momentumValue}>{momentum.days_showed_up} <Text style={styles.momentumUnits}>days showed up</Text></Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`My level. Level ${earnedLevel(momentum)}. Options.`}
          onPress={()=>setMomentumOpen(x=>!x)} style={styles.momentumTile}>
          <View style={{flexDirection:'row',alignItems:'center',gap:5}}><BrandCrown size={17}/><Text style={styles.momentumCaption}>MY LEVEL</Text></View>
          <Text style={styles.momentumValue}>Level {earnedLevel(momentum)} <Text style={styles.momentumUnits}>· {earnedWins(momentum)} wins</Text></Text>
        </Pressable>
      </View>}
      {!compact&&ready&&!loading&&!refreshing&&!momentumReady&&<Text style={styles.meta}>Streak and level temporarily unavailable. Your feed is still available.</Text>}
      {levelMoment && momentumReady && <EarnedCelebration quiet={appearance==='simple'} key={`${selfId}:${levelMoment.score}`} owner={selfId} title={levelMoment.kind==='level'?`LEVEL UP · ${levelMoment.level}`:'GOLD MOMENT'} detail={levelMoment.kind==='level'?'Earned through real progress.':'Your completed work moved you forward.'} levelUp={levelMoment.kind==='level'} onDismiss={()=>setLevelMoment(null)}/>}
      {!compact&&momentumReady&&momentumOpen&&renderMomentum()}
      {compact&&<Modal visible={momentumOpen} transparent animationType="fade" onRequestClose={()=>setMomentumOpen(false)}><View style={styles.modalShade}><View style={styles.modalPanel}><ScrollView style={{flexShrink:1}} contentContainerStyle={{gap:10}}><View style={styles.header}><Text style={styles.title}>MY PROGRESS</Text><Pressable accessibilityRole="button" accessibilityLabel="Close progress" onPress={()=>setMomentumOpen(false)} style={styles.refreshButton}><Ionicons name="close" color={GOLD} size={22}/></Pressable></View>{momentumReady?renderMomentum():<Text style={styles.meta}>Progress temporarily unavailable. Refresh your Circle and try again.</Text>}</ScrollView></View></View></Modal>}
      <View style={{gap:6}}>
        {personFilter&&<Pressable accessibilityRole="button" onPress={onClearPersonFilter} style={styles.chip}><Text style={styles.chipText}>Showing {allFriends.find(p=>p.id===personFilter)?.name||'connection'} · Clear</Text></Pressable>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}} accessibilityLabel="Filter Circle activity">
        {actionChip('ALL',filter==='all'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('all');})}
        {actionChip('INNER 5',filter==='inner'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('inner');})}
        {actionChip('NETWORK',filter==='friends'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('friends');})}
        {actionChip('HELP',filter==='help'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('help');})}
        {actionChip('PLANS',filter==='plans'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('plans');})}
        {actionChip('WINS',filter==='wins'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('wins');})}
        {actionChip('MY UPDATES',filter==='mine'&&!personFilter,()=>{onClearPersonFilter?.();setFilter('mine');})}
        </ScrollView>
      </View>
      {!compact&&invitations.length>0 && <Pressable accessibilityRole="button" onPress={onReviewInvites} style={styles.invitation}>
        <Text style={styles.inviteEmoji} accessibilityLabel="Path invitation">{INVITATION_EMOJI}</Text>
        <View style={{flex:1}}><Text style={styles.postName}>PATH INVITATION</Text>
          <Text style={styles.postBody} numberOfLines={2}>
            {invitations[0].person_name} shared {invitations[0].goal_title}{invitations.length>1?` · ${invitations.length} invitations`:''}
          </Text>
        </View><Ionicons name="chevron-forward" color={GOLD} size={19}/>
      </Pressable>}
      {loading ? <ActivityIndicator color={GOLD} style={{marginVertical:20}}/> : !ready ?
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Circle feed unavailable</Text>
          <Text style={styles.emptyBody}>Your connections are still available. Refresh to try again.</Text>
        </View> : filtered.length===0 ?
        <View style={styles.empty}>
          <Ionicons name="sparkles-outline" color={GOLD} size={22}/>
          <Text style={styles.emptyTitle}>{filter==='help'?'No requests for help here':filter==='plans'?'No shared plans here':filter==='wins'?'No wins shared here':filter==='mine'?'You have no updates in this view':'No shared updates here'}</Text>
          <Text style={styles.emptyBody}>Share something meaningful, or make a plan with someone.</Text>
          {allFriends.length===0 && <Pressable onPress={onOpenNetwork}><Text style={styles.link}>CONNECT A FRIEND →</Text></Pressable>}
        </View> : filtered.map(post => {
          const meta=KIND_OPTIONS.find(k=>k.id===post.kind)!;
          const relation=post.mine?'YOU':innerIds.has(post.author_id)?'INNER 5':'NETWORK';
          return <View key={post.id} style={[styles.post,compact&&{borderRadius:12,padding:11,gap:6},appearance==='simple'&&{borderColor:'#3D3D3D',backgroundColor:'#1B1B1B',borderRadius:10}]}>
            <View style={styles.postTop}>
              <Pressable accessibilityRole="button" accessibilityLabel={post.mine?'Edit your Circle photo':`Connect with ${post.author_name}`} disabled={!post.mine&&!allFriends.some(p=>p.id===post.author_id)} onPress={()=>post.mine?onEditPhoto():onOpenPerson(post.author_id)}>
                <CircleAvatar memberId={post.author_id} name={post.author_name} size={43} refreshKey={post.mine?avatarRefreshKey:0}/>
              </Pressable>
              <View style={{flex:1}}>
                <Text style={styles.postName} numberOfLines={2}>{post.mine?'You':post.author_name}{compact?'':` ${KIND_HEADLINE[post.kind]}`}</Text>
                <Text style={styles.meta}>{relation} · {showTime(post.created_at)}</Text>
                {visibleBadges[post.author_id] && (visibleBadges[post.author_id].days_showed_up!==null || visibleBadges[post.author_id].level_value!==null) &&
                  <Text style={styles.visibleMomentum}>
                    {visibleBadges[post.author_id].days_showed_up!==null?`🔥 ${visibleBadges[post.author_id].days_showed_up} days`:''}
                    {visibleBadges[post.author_id].days_showed_up!==null && visibleBadges[post.author_id].level_value!==null?'  ·  ':''}
                    {visibleBadges[post.author_id].level_value!==null?`GOAL’D IN Level ${visibleBadges[post.author_id].level_value}`:''}
                  </Text>}

              </View>
              <Text style={styles.postEmoji} accessibilityLabel={meta.title}>{meta.emoji}</Text>
            </View>
            {compact&&<Text style={[styles.activityKind,{color:post.kind==='help'?'#8BCDE8':post.kind==='group'?'#9BCDA8':GOLD}]}>{post.kind==='help'?'ASKING FOR HELP':post.kind==='group'?'SHARED ACTIVITY':post.kind==='milestone'?'MILESTONE REACHED':post.kind==='rhythm'?'SHOWING UP':'PROGRESS UPDATE'}</Text>}
            {post.goal_title && <Text style={styles.goalTitle}>PATH · {post.goal_title}</Text>}
            <GoalDinEmojiText value={post.body} style={styles.postBody}/>
            {photoUrls[post.id] && <Pressable accessibilityRole="button" accessibilityLabel={`View ${post.mine?'your':post.author_name+'’s'} shared photo`}
              onPress={()=>void viewPhoto(post.id)} style={styles.postPhotoFrame}>
              <Image source={{uri:photoUrls[post.id]}} style={styles.postPhoto} resizeMode="cover"/>
            </Pressable>}
            <View style={styles.postActions}>
              {!post.mine ? <>
                <Pressable accessibilityRole="button" accessibilityState={{selected:post.cheered,disabled:busy}} disabled={busy} onPress={()=>void cheer(post)} style={[styles.postAction,post.cheered&&styles.cheeredAction]}>
                  <BrandCrown size={19}/>
                  <Text style={styles.postActionText}>{post.cheered?'CROWNED ✓':'CROWN'}</Text>
                </Pressable>
                {post.kind==='help'||post.kind==='group'?<Pressable accessibilityRole="button" onPress={()=>offer(post)} style={styles.postAction}>
                  <Ionicons name="hand-left-outline" color={GOLD} size={18}/><Text style={styles.postActionText}>{post.kind==='help'?'I CAN HELP':"I'M IN"}</Text>
                </Pressable>:<Pressable accessibilityRole="button" onPress={()=>onEncourage(post.author_id,'')} style={styles.postAction}>
                  <Ionicons name="chatbubble-ellipses-outline" color={GOLD} size={18}/><Text style={styles.postActionText}>ENCOURAGE</Text>
                </Pressable>}
              </> : <>
                <Text style={styles.meta}>Shared with {post.audience==='inner5'?'Inner 5':post.audience==='friends'?'Friends':'selected people'}</Text>
                <Pressable accessibilityRole="button" onPress={()=>remove(post)} style={styles.postAction}>
                  <Ionicons name="trash-outline" color={MUTED} size={17}/><Text style={styles.meta}>REMOVE</Text>
                </Pressable>
              </>}
            </View>
          </View>;
        })}
      {ready && hasMore && <Pressable accessibilityRole="button" disabled={olderBusy||refreshing||busy} onPress={()=>void loadOlder()} style={styles.olderButton}>
        {olderBusy?<ActivityIndicator color={GOLD} size="small"/>:<Text style={styles.olderText}>OLDER UPDATES ↓</Text>}
      </Pressable>}
      {ready&&!loading&&!refreshing&&!hasMore&&filtered.length>0&&<View style={styles.empty}><BrandCrown size={26}/><Text style={styles.emptyTitle}>{filter==='all'?"YOU'RE CAUGHT UP":'END OF THESE UPDATES'}</Text><Text style={styles.emptyBody}>Make a move worth sharing.</Text><Pressable accessibilityRole="button" onPress={onDoNow} style={styles.shareButton}><Text style={styles.shareText}>DO SOMETHING NOW</Text></Pressable></View>}
      {!compact&&<Pressable accessibilityRole="button" onPress={onSharePath} style={styles.invitation}><Ionicons name="flag-outline" color={GOLD} size={19}/><Text style={styles.togetherText}>INVITE SOMEONE TO YOUR PATH</Text><Ionicons name="chevron-forward" color={GOLD} size={16}/></Pressable>}
      <Modal visible={compose} transparent animationType="fade" onRequestClose={()=>setCompose(false)}>
        <KeyboardModalBody>
        <View style={styles.modalShade}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={()=>setCompose(false)} accessibilityLabel="Close share update"/>
          <View style={styles.modalPanel}>
            <ScrollView style={{flexShrink:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom:8}}>
              <View style={styles.modalHero}>
                <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                  <Image source={require('../assets/images/circle-connection-glow.jpg')}
                    resizeMode="cover" style={styles.modalHeroImage}/>
                </View>
                <View style={styles.modalHeader}>
                  <View style={styles.modalHeroTitle}>
                    <Ionicons name="people-circle-outline" size={23} color={GOLD}/>
                    <View>
                      <Text style={styles.modalBrand}>GOAL'D IN · YOUR CIRCLE</Text>
                      <Text style={styles.modalHeading}>SHARE A MOMENT</Text>
                    </View>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close share" onPress={()=>setCompose(false)}
                    style={styles.modalClose}><Ionicons name="close" color={GOLD} size={23}/></Pressable>
                </View>
              </View>
              <Text style={styles.modalLabel}>WHAT'S HAPPENING?</Text>
              {/* One scrollable row: no wrapped second line or separate WORK chip. */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0}}
                keyboardShouldPersistTaps="always" contentContainerStyle={styles.kindSingleRow}
                accessibilityLabel="Post types, scroll sideways for more choices">
                {KIND_OPTIONS.map(option=>actionChip(`${option.emoji} ${option.title}`,kind===option.id,()=>setKind(option.id)))}
                <Pressable accessibilityRole="button" accessibilityLabel="Getting Work Done"
                  style={styles.workKindChip}
                  onPress={()=>{
                    setKind('progress');
                    setBody(previous=>{
                      if(previous.includes('🛻')) return previous;
                      const updated=previous.trim()?`${previous.trim()} 🛻`:'Getting work done 🛻';
                      return updated.length<=280?updated:previous;
                    });
                  }}>
                  <Image source={require('../assets/images/goaldin-black-truck-emoji.png')} style={{width:30,height:23}} resizeMode="contain"/>
                  <Text style={styles.workKindText}>WORK</Text>
                </Pressable>
              </ScrollView>
              <TextInput multiline value={body} onChangeText={setBody} maxLength={280}
                placeholder={kind==='help'?'What could somebody help you with?':kind==='group'?'What would you like to do together?':'What happened?'}
                placeholderTextColor="#9B8C71" style={styles.input}/>
              <GoalDinEmojiKeyboard value={body} onChange={setBody} maxLength={280}/>
              <Text style={styles.modalLabel}>ADD A PHOTO (OPTIONAL)</Text>
              <View style={styles.photoPickerRow}>
                <Pressable accessibilityRole="button" disabled={pickingPhoto||busy} style={styles.photoPickButton} onPress={()=>void choosePhoto('camera')}>
                  <Ionicons name="camera-outline" color={GOLD} size={19}/><Text style={styles.photoPickText}>CAMERA</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={pickingPhoto||busy} style={styles.photoPickButton} onPress={()=>void choosePhoto('gallery')}>
                  <Ionicons name="images-outline" color={GOLD} size={19}/><Text style={styles.photoPickText}>GALLERY</Text>
                </Pressable>
              </View>
              {pickingPhoto && <ActivityIndicator color={GOLD}/>} 
              {draftPhoto && <View style={styles.draftPhotoBox}>
                <Image source={{uri:draftPhoto.uri}} style={styles.draftPhoto} resizeMode="cover"/>
                <Pressable accessibilityRole="button" onPress={()=>{setDraftPhoto(null);setPhotoAudienceConfirmed(false);}} style={styles.photoRemove}>
                  <Ionicons name="close-circle" size={25} color={TEXT}/><Text style={styles.photoPickText}>REMOVE PHOTO</Text>
                </Pressable>
                <Text style={styles.meta}>Not shared yet · Choose your audience below</Text>
              </View>}
              <Text style={styles.counter}>{body.length}/280{draftPhoto?' · Caption optional':''}</Text>
              <Text style={styles.modalLabel}>LINK A GOAL (OPTIONAL)</Text>
              <Pressable accessibilityRole="button" accessibilityState={{expanded:goalPickerOpen}}
                accessibilityLabel={`Link a goal. ${goals.find(g=>g.id===goal)?.title||'None selected'}`}
                onPress={()=>setGoalPickerOpen(v=>!v)} style={styles.goalDropdown}>
                <Ionicons name="flag-outline" size={19} color={GOLD}/>
                <Text style={styles.goalDropdownText} numberOfLines={1}>
                  {goals.find(g=>g.id===goal)?.title||'No goal linked'}
                </Text>
                <Ionicons name={goalPickerOpen?'chevron-up':'chevron-down'} size={18} color={GOLD}/>
              </Pressable>
              {goalPickerOpen && <View style={styles.goalChoices}>
                <TextInput value={goalSearch} onChangeText={setGoalSearch}
                  placeholder="Find a goal..." placeholderTextColor="#A99570"
                  autoCapitalize="none" style={styles.goalSearch}/>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled"
                  style={styles.goalList}>
                  <Pressable accessibilityRole="button" onPress={()=>{setGoal(null);setGoalPickerOpen(false);setGoalSearch('');}}
                    style={styles.goalOption}>
                    <Ionicons name={!goal?'checkmark-circle':'ellipse-outline'} color={GOLD} size={19}/>
                    <Text style={styles.goalOptionText}>No goal linked</Text>
                  </Pressable>
                  {goals.filter(g=>g.title.toLowerCase().includes(goalSearch.trim().toLowerCase())).map(g=>(
                    <Pressable key={g.id} accessibilityRole="button" onPress={()=>{setGoal(g.id);setGoalPickerOpen(false);setGoalSearch('');}}
                      style={styles.goalOption}>
                      <Ionicons name={goal===g.id?'checkmark-circle':'ellipse-outline'} color={GOLD} size={19}/>
                      <Text style={styles.goalOptionText} numberOfLines={2}>{g.title}</Text>
                    </Pressable>
                  ))}
                  {goals.length===0 && <Text style={styles.meta}>Create a goal first to link it here.</Text>}
                </ScrollView>
              </View>}
              <Text style={styles.modalLabel}>WHO CAN SEE THIS?</Text>
              <View style={styles.wrap}>
                {actionChip('INNER 5',audience==='inner5',()=>{setAudience('inner5');setPhotoAudienceConfirmed(true);})}
                {actionChip('FRIENDS',audience==='friends',()=>{setAudience('friends');setPhotoAudienceConfirmed(true);})}
                {actionChip('CHOOSE PEOPLE',audience==='selected',()=>{setAudience('selected');setPhotoAudienceConfirmed(true);})}
              </View>
              {audience==='selected' && <View style={styles.peopleSelect}>
                <Text style={styles.meta}>Choose accepted friends; you can invite several people to a group plan.</Text>
                {allFriends.map(p=><Pressable key={p.id} accessibilityRole="checkbox" accessibilityState={{checked:targets.includes(p.id)}}
                  onPress={()=>{setTargets(prev=>prev.includes(p.id)?prev.filter(x=>x!==p.id):[...prev,p.id].slice(0,20));setPhotoAudienceConfirmed(true);}}
                  style={styles.selectPerson}>
                  <CircleAvatar memberId={p.id} name={p.name} size={30}/>
                  <Text style={styles.personName}>{p.name}</Text>
                  <Ionicons name={targets.includes(p.id)?'checkbox':'square-outline'} color={GOLD} size={22}/>
                </Pressable>)}
              </View>}
              <View style={styles.privacy}>
                <Ionicons name="lock-closed-outline" size={17} color={GOLD}/>
                <Text style={styles.privacyText}>
                  {draftPhoto?'Photo and caption':'This update'} shared only with your chosen people. Linking a goal does not give them access to its private details.
                </Text>
              </View>
            </ScrollView>
            <DoneTyping/>
<View style={styles.shareFooter}>
              <Pressable accessibilityRole="button" accessibilityLabel="Share this GOAL'D IN moment"
                disabled={busy||(!draftPhoto&&body.trim().length<3)||!ready}
                onPress={()=>void publish()} style={[styles.publish,(busy||(!draftPhoto&&body.trim().length<3)||!ready)&&styles.publishDisabled]}>
                <BrandCrown size={25}/>
                <Text style={styles.publishText}>{busy?'SHARING…':"GOAL'D IN · SHARE"}</Text>
                {busy?<ActivityIndicator size="small" color="#1B1208"/>:<Ionicons name="arrow-forward" color="#1B1208" size={18}/>} 
              </Pressable>
            </View>
          </View>
        </View>
              </KeyboardModalBody>
</Modal>
      <Modal visible={!!viewerPhotoUrl} transparent animationType="fade" onRequestClose={()=>setViewerPhotoUrl(null)}>
        <View style={styles.viewerBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close photo" style={styles.viewerClose} onPress={()=>setViewerPhotoUrl(null)}>
            <Ionicons name="close" color={GOLD} size={28}/>
          </Pressable>
          {viewerPhotoUrl && <Image source={{uri:viewerPhotoUrl}} style={styles.viewerImage} resizeMode="contain"/>}
        </View>
      </Modal>
    </View>
  );
}
const styles=StyleSheet.create({
  section:{marginTop:13,marginBottom:18,gap:8},
  activityTitle:{color:TEXT,fontWeight:'800',fontSize:21,borderLeftWidth:3,borderLeftColor:'#D0AC5E',paddingLeft:9},
  activityKind:{fontSize:11,fontWeight:'800',letterSpacing:.3},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  headerTitle:{flexDirection:'row',gap:8,alignItems:'center'},
  refreshButton:{minWidth:38,minHeight:38,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#806737',borderRadius:20},
  title:{color:GOLD,fontWeight:'900',fontSize:15,letterSpacing:1},
  shareButton:{flexDirection:'row',alignItems:'center',gap:3,backgroundColor:GOLD,paddingHorizontal:14,paddingVertical:9,borderRadius:20},
  shareText:{color:'#151007',fontWeight:'900',fontSize:11},
  smallIntro:{color:MUTED,fontSize:11,marginTop:-6},
  momentumRow:{flexDirection:'row',gap:9},
  momentumTile:{flex:1,backgroundColor:'#1B1710',borderColor:'#8A713F',borderWidth:1,borderRadius:14,paddingHorizontal:11,paddingVertical:11,gap:5},
  momentumCaption:{color:GOLD,fontWeight:'900',fontSize:11,letterSpacing:.3},
  momentumValue:{color:TEXT,fontSize:19,fontWeight:'900'},
  momentumUnits:{color:'#C4B49A',fontSize:10,fontWeight:'600'},
  momentumExpanded:{backgroundColor:'#17140F',borderWidth:1,borderColor:'#645133',borderRadius:14,padding:12,gap:9},
  momentumHelp:{color:MUTED,fontSize:11,lineHeight:16},
  momentumMark:{alignSelf:'flex-start',paddingVertical:8,paddingHorizontal:3},
  privacyHeading:{color:GOLD,fontSize:10,fontWeight:'900',marginTop:3},
  levelUp:{backgroundColor:'#37240C',borderColor:'#F2C960',borderWidth:1,borderRadius:13,padding:12,flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
  levelUpText:{color:'#FFE6A5',fontWeight:'900',fontSize:12,flex:1},
  visibleMomentum:{color:'#F2C960',fontSize:10,fontWeight:'800',marginTop:3},
  olderButton:{alignSelf:'center',borderWidth:1,borderColor:'#9C793C',borderRadius:22,paddingVertical:11,paddingHorizontal:22,minWidth:165,alignItems:'center'},
  olderText:{color:GOLD,fontSize:11,fontWeight:'900'},
  rhythmCard:{backgroundColor:'#1B1710',borderWidth:1,borderColor:'#8A713F',borderRadius:16,padding:12,gap:11},
  rhythmTop:{flexDirection:'row',alignItems:'center',gap:8},
  rhythmFire:{fontSize:21,lineHeight:26},
  rhythmTitle:{color:'#F8D782',fontWeight:'900',fontSize:12,letterSpacing:.7},
  rhythmSub:{color:TEXT,fontSize:12,marginTop:3},
  rhythmDays:{flexDirection:'row',justifyContent:'space-around',gap:2},
  dayColumn:{alignItems:'center',gap:5,flex:1},
  dayLabel:{color:'#CEBD96',fontSize:11,fontWeight:'700'},
  dayCoin:{width:28,height:28,borderRadius:14,borderColor:'#6C5733',borderWidth:1,alignItems:'center',justifyContent:'center',backgroundColor:'#241F16'},
  dayCoinDone:{backgroundColor:'#372511',borderColor:'#D8AD46'},
  dayFire:{fontSize:17,lineHeight:23},
  rhythmActions:{flexDirection:'row',justifyContent:'space-between',gap:7,alignItems:'center'},
  rhythmPress:{paddingVertical:6},rhythmLink:{color:GOLD,fontSize:11,fontWeight:'900'},
  filters:{flexDirection:'row',flexWrap:'wrap',gap:6},
  chip:{paddingHorizontal:11,paddingVertical:9,borderColor:'#806837',borderWidth:1,borderRadius:19,backgroundColor:'#211B12',maxWidth:'95%'},
  chipActive:{backgroundColor:GOLD,borderColor:GOLD},
  chipText:{color:'#E1C890',fontSize:10,fontWeight:'900'},
  chipTextActive:{color:'#171108'},
  inviteEmoji:{fontSize:23,lineHeight:30},
  invitation:{borderWidth:1,borderColor:'#C99D50',borderRadius:15,backgroundColor:'#241E12',padding:11,flexDirection:'row',alignItems:'center',gap:10},
  post:{borderWidth:1,borderColor:'#5F4D30',borderRadius:17,backgroundColor:'#151411',padding:13,gap:8},
  postTop:{flexDirection:'row',alignItems:'center',gap:10},
  postEmoji:{fontSize:23,lineHeight:30,minWidth:30,textAlign:'center'},
  postName:{color:TEXT,fontWeight:'800',fontSize:13,lineHeight:18},
  meta:{color:'#BDAB88',fontSize:10,fontWeight:'700'},
  goalTitle:{color:GOLD,fontWeight:'800',fontSize:11,marginTop:2},
  postBody:{color:'#EEE4D5',fontSize:14,lineHeight:21},
  postPhotoFrame:{width:'100%',height:210,borderRadius:12,overflow:'hidden',backgroundColor:'#252019',marginTop:3},
  postPhoto:{width:'100%',height:'100%'},
  photoPickerRow:{flexDirection:'row',gap:8},
  photoPickButton:{flex:1,borderRadius:12,borderWidth:1,borderColor:'#94743C',padding:11,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  photoPickText:{color:GOLD,fontSize:11,fontWeight:'800'},
  draftPhotoBox:{gap:7,marginTop:9},
  draftPhoto:{width:'100%',height:175,borderRadius:12,backgroundColor:'#211C15'},
  photoRemove:{flexDirection:'row',gap:6,alignItems:'center',alignSelf:'flex-end'},
  viewerBackdrop:{flex:1,backgroundColor:'#080808',justifyContent:'center'},
  viewerClose:{position:'absolute',right:21,top:54,zIndex:2,padding:8},
  viewerImage:{width:'100%',height:'83%'},
  postActions:{flexDirection:'row',alignItems:'center',gap:14,justifyContent:'space-between',borderTopWidth:1,borderTopColor:'#483A25',paddingTop:9,marginTop:4},
  postAction:{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:5},
  postActionText:{color:GOLD,fontWeight:'900',fontSize:11},
  cheeredAction:{backgroundColor:'#362A16',borderRadius:12,paddingHorizontal:7},
  empty:{padding:19,borderWidth:1,borderColor:'#66502E',borderRadius:15,alignItems:'center',gap:8,backgroundColor:'#15120E'},
  emptyTitle:{color:TEXT,fontSize:13,fontWeight:'800',textAlign:'center'},
  emptyBody:{color:MUTED,fontSize:12,textAlign:'center',lineHeight:19},
  link:{color:GOLD,fontWeight:'900',fontSize:11},
  togetherRow:{flexDirection:'row',gap:7},
  together:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',paddingVertical:10,paddingHorizontal:6,borderWidth:1,borderColor:'#94743C',borderRadius:14,gap:6},
  togetherText:{color:GOLD,fontSize:10,fontWeight:'900',flex:1},
  modalShade:{flex:1,justifyContent:'center',backgroundColor:'rgba(0,0,0,0.82)',padding:14},
  modalPanel:{backgroundColor:'#12100C',borderColor:'#D6AE59',borderWidth:1.5,borderRadius:21,padding:13,maxHeight:'94%'},
  modalHero:{height:76,marginBottom:10,borderRadius:14,overflow:'hidden',backgroundColor:'#0B0A08',justifyContent:'center'},
  modalHeroImage:{position:'absolute',width:'100%',height:'100%',opacity:.55},
  modalHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,paddingHorizontal:12},
  modalHeroTitle:{flexDirection:'row',gap:9,alignItems:'center'},
  modalBrand:{color:'#C9AE78',fontSize:9,fontWeight:'800',letterSpacing:.7,marginBottom:3},
  modalClose:{padding:6,borderRadius:20,backgroundColor:'rgba(15,10,5,.6)'},
  modalHeading:{color:GOLD,fontSize:15,fontWeight:'900'},
  modalLabel:{color:'#E6C177',fontSize:11,fontWeight:'900',letterSpacing:.7,marginTop:12,marginBottom:8},
  input:{backgroundColor:'#201B15',borderWidth:1,borderColor:'#83673B',borderRadius:12,minHeight:92,padding:12,textAlignVertical:'top',color:TEXT,fontSize:14},
  counter:{color:MUTED,fontSize:10,textAlign:'right',marginTop:4},
  wrap:{flexDirection:'row',flexWrap:'wrap',gap:7},
  kindSingleRow:{flexDirection:'row',alignItems:'center',gap:7,paddingRight:18,paddingVertical:3},
  workKindChip:{flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:9,paddingVertical:7,borderColor:'#8C6D35',borderWidth:1,borderRadius:19,backgroundColor:'#211B12'},
  workKindText:{color:GOLD,fontSize:10,fontWeight:'900'},
  peopleSelect:{backgroundColor:'#201B15',padding:9,borderRadius:12,gap:5,marginTop:8},
  selectPerson:{flexDirection:'row',alignItems:'center',gap:9,minHeight:43},
  personName:{color:TEXT,fontWeight:'700',flex:1},
  privacy:{flexDirection:'row',gap:8,backgroundColor:'#272014',padding:11,borderRadius:11,marginTop:17},
  privacyText:{color:'#D9C6A5',fontSize:11,lineHeight:17,flex:1},
  shareCrown:{width:25,height:21},
  shareFooter:{paddingTop:11,borderTopWidth:1,borderTopColor:'#6E512B',marginTop:6,backgroundColor:'#12100C'},
  publish:{backgroundColor:'#F1BF54',borderColor:'#FFE3A2',borderWidth:1.2,alignItems:'center',justifyContent:'center',padding:14,borderRadius:28,minHeight:52,flexDirection:'row',gap:10},
  publishDisabled:{opacity:.5},
  publishText:{color:'#141009',fontWeight:'900',fontSize:13,letterSpacing:.7},
  goalDropdown:{height:47,paddingHorizontal:12,backgroundColor:'#1C1811',borderColor:'#886B3C',borderWidth:1,borderRadius:12,flexDirection:'row',alignItems:'center',gap:11},
  goalDropdownText:{flex:1,color:'#F4E4C6',fontSize:13,fontWeight:'700'},
  goalChoices:{marginTop:6,borderRadius:12,backgroundColor:'#17140F',borderColor:'#6B532D',borderWidth:1,padding:8},
  goalSearch:{color:TEXT,fontSize:13,borderWidth:1,borderColor:'#76603B',borderRadius:9,minHeight:40,paddingHorizontal:11,marginBottom:4},
  goalList:{maxHeight:175},
  goalOption:{minHeight:43,paddingHorizontal:7,paddingVertical:9,flexDirection:'row',alignItems:'center',gap:9,borderBottomWidth:1,borderBottomColor:'#322B1C'},
  goalOptionText:{flex:1,color:TEXT,fontSize:12,fontWeight:'700'},
  cancel:{alignItems:'center',padding:13},
});
