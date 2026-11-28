import QuickErrands from '@/components/QuickErrands';
import { chooseTodayInsight, type TodayInsight } from '@/lib/todayInsight';
import EarnedMomentumCard from '@/components/EarnedMomentumCard';
import { coachAllowanceMessage } from '@/lib/coachAllowance';
import { readQuickRecords } from '@/lib/quickActivityHistory';
import { quickIntent, buildQuickWorkout } from '../packages/zoned-in-engine/core/quickWorkout';
import { encodeWorkout } from '../packages/zoned-in-engine/core/workoutTemplates';
import { KeyboardModalBody, DoneTyping } from '@/components/KeyboardModalBody';
import CheckinReceipt from '@/components/reporting/CheckinReceipt';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Vibration,
  Platform,
  Modal,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Alert
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Linking } from 'react-native';
import { getVerifiedPlusStatus } from '@/lib/plus/access';
import { clearWearableCoach, peekWearableCoach, wearableCoachContext, type PendingWearableCoach } from '@/lib/plus/wearableCoachBridge';
// GOALDIN_V43_PLUS_WEARABLE: one-time wearable context with user approval, no cache of raw readings.
// GOALDIN_V41_FREE_DAILY_REPORT — voluntary, self-reported context
// GOALDIN_V41_EVENING_REPORT — available at night without an extra check-in
// GOALDIN_V42_ALL_CHECKINS_COACH — equal coaching morning, midday, evening
import FreeDailyReportFields from '@/components/reporting/FreeDailyReportFields';
import { emptyFreeDailyReport, isValidRecoveryScore, parseFreeDailyReport, composeDailyCoachNote, freeReportCoachContext, freeDailyReportStorageKey, type FreeDailyReport } from '@/lib/freeDailyReport';
import { Action, Goal } from '@/types/models';
import {
  Capacity,
  getCapacityForDate,
  upsertCapacity,
} from '@/lib/capacity';
const GOLD = '#D6AA3F';
const GOLD_BRIGHT = '#F0D06A';
const energyLabels: Record<'high'|'medium'|'low',string> = { high: 'HIGH', medium: 'OKAY', low: 'LOW' };
const BG = '#0B0B0D';
const CARD = '#121214';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import WhatCanHelp from '@/components/WhatCanHelp';
import { prepareWorkout } from '@/lib/workoutPreparation';
import { prepareNextMoveLaunch } from '@/lib/workoutLaunch';
import { playGoalItFeedback } from '@/lib/goalItFeedback';
import { loadYouArt } from '@/lib/privatePhotos';
import CircleAvatar from '@/components/CircleAvatar';
import { useCircleUnreadCount } from '@/lib/circleNotifications';
import { loadDiscovery, selectedDiscovery, saveSelectedDiscovery, requestDiscovery, discoveryImageKind, type CoachDiscovery } from '@/lib/discoveryCoach';
import { dateKey, dayOfPlan, evaluatePlan, fmt12, mealCalories, normalizePlan } from '@/lib/smartPlan';
import { ownDisplayName, repairOwnPublicName } from '@/lib/profileName';
import DisplayNamePrompt from '@/components/DisplayNamePrompt';

// TODAY is not a list of every goal. It shows only commitments that belong
// to the current local day, plus user-chosen additions. No synthetic percent.
type TodayMilestone = { id: string; goal_id: string; status: string; position: number; title?: string };
type GoalDayTimes = { day: number; times: string[] };
type TodaySchedule = { times: string[] };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// A read-only peek at the user's saved Nutrition Plan. Never use starter/mock meals
// as if they were a saved plan, and never mutate a plan from TODAY.
type NextMealPreview = {
  goalId: string | null;
  title: string | null;
  time: string | null;
  protein: number | null;
  calories: number | null;
  needsReview: boolean;
  allDone: boolean;
  late: boolean;
};

type CheckinKind = 'morning' | 'midday' | 'evening';
type CheckinCoachTurn = { role: 'user' | 'coach'; text: string };
type CheckinCoachResult = {
  reply: string;
  suggestion: string;
  draftSteps: string[];
  action: { type: 'OPEN_MOVE' | 'OPEN_GOALS' | 'NONE'; goalId: string | null };
};
const CHECKINS: CheckinKind[] = ['morning', 'midday', 'evening'];
const DEFAULT_CHECKIN_HOURS: Record<CheckinKind, number> = { morning: 7, midday: 12, evening: 20 };
const CHECKIN_MESSAGES: Record<CheckinKind, { title: string; body: string }> = {
  morning: {
    title: 'Today is full of opportunity.',
    body: 'What would make today worth remembering? Find your next move when you are ready.',
  },
  midday: {
    title: 'A moment to reset.',
    body: 'Take a moment to see what you have done and choose what matters next.',
  },
  evening: {
    title: 'Look what today became.',
    body: 'A win, a lesson, or a moment worth remembering. Your day is yours to reflect on.',
  },
};
function checkinTime(hour: number): string {
  return `${hour % 12 || 12}:00 ${hour >= 12 ? 'PM' : 'AM'}`;
}
function checkinStorageKey(kind: CheckinKind, userId: string): string {
  // Reuse legacy evening keys so existing opt-in choices do not get lost.
  return `goaldin-${kind}-reminder-${userId}`;
}


function localDayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function happenedToday(isoValue: unknown): boolean {
  if (typeof isoValue !== 'string' || !isoValue) return false;
  const date = new Date(isoValue);
  return !Number.isNaN(date.getTime()) && localDayKey(date) === localDayKey();
}
function clockLabel(raw: string): string {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw);
  if (!match) return raw;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
}
function scheduleForToday(raw: string | null, weekday: number): TodaySchedule | null {
  if (!raw) return null;
  try {
    const schedule: { dayTimes?: GoalDayTimes[]; schedule_days?: GoalDayTimes[]; days?: number[]; times?: string[] } = JSON.parse(raw);
    const dayTimes = Array.isArray(schedule.dayTimes) ? schedule.dayTimes
      : Array.isArray(schedule.schedule_days) ? schedule.schedule_days
      : Array.isArray(schedule.days) && Array.isArray(schedule.times)
        ? schedule.days.map((day) => ({ day, times: schedule.times ?? [] })) : [];
    const times = dayTimes.filter((x) => x.day === weekday && Array.isArray(x.times))
      .flatMap((x) => x.times).filter((x): x is string => typeof x === 'string')
      .sort();
    return times.length ? { times: [...new Set(times)] } : null;
  } catch {
    return null;
  }
}
// Reuse the same bundled illustrative artwork as Discover. These are category
// images, not user progress photos or verified instructional examples.
function discoveryArtwork(kind: string) {
  switch (kind) {
    case 'restoration': return require('../assets/images/discovery-restoration.jpg');
    case 'music': return require('../assets/images/discovery-music.jpg');
    case 'adventure': return require('../assets/images/discovery-adventure.jpg');
    case 'learning': return require('../assets/images/discovery-learning.jpg');
    default: return require('../assets/images/discovery-connection.jpg');
  }
}
function goalArtwork(title: string) {
  const text = title.toLowerCase();
  if (/guitar|song|music|piano|sing|instrument/.test(text)) return discoveryArtwork('music');
  if (/run|walk|5k|fitness|hike|travel|adventure|exercise/.test(text)) return discoveryArtwork('adventure');
  if (/car|truck|vehicle|engine|garage|restore|mechanic/.test(text)) return discoveryArtwork('restoration');
  // Avoid suggesting a car restoration photo represents an unrelated home project.
  if (/organizer|kitchen|wood|build|make|fix|repair|cook|cake|home/.test(text)) return null;
  if (/learn|read|study|save|budget|money|school/.test(text)) return discoveryArtwork('learning');
  return null;
}

function goalIcon(title: string): ComponentProps<typeof Ionicons>['name'] {
  const text = title.toLowerCase();
  if (/run|walk|5k|marathon|fitness|workout|exercise|training/.test(text)) return 'footsteps-outline';
  if (/truck|car|restore|garage|fix|repair|build|house/.test(text)) return 'construct-outline';
  if (/wife|husband|date|family|relationship|friend/.test(text)) return 'heart-outline';
  if (/cook|food|meal|recipe|nutrition/.test(text)) return 'restaurant-outline';
  if (/business|launch|job|career|work/.test(text)) return 'briefcase-outline';
  if (/read|learn|study|school/.test(text)) return 'book-outline';
  return 'flag-outline';
}

export default function Today() {
  const routeParams = useLocalSearchParams<{ checkin?: string; evening?: string }>();
  const routeSeenRef = useRef<string | null>(null);
  const [quickRecoveryDue,setQuickRecoveryDue]=useState(false);
  useFocusEffect(useCallback(()=>{let alive=true;let epoch=0;const sub=supabase.auth.onAuthStateChange((_event,session)=>{const mine=++epoch;setQuickRecoveryDue(false);const id=session?.user.id;if(!id)return;setTimeout(()=>{if(!alive||mine!==epoch)return;void readQuickRecords(id).then(rows=>{const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);if(alive&&mine===epoch)setQuickRecoveryDue(rows.some(r=>r.kind==='workout'&&!r.recovery&&new Date(r.savedAt).toDateString()===yesterday.toDateString()));}).catch(()=>{});},0);});return()=>{alive=false;epoch++;sub.data.subscription.unsubscribe();};},[]));
  const [capacityOpen, setCapacityOpen] = useState(false);
  const [portraitUri, setPortraitUri] = useState<string | null>(null);
  const [innerPeople, setInnerPeople] = useState<{ member_id: string; display_name: string; status: string }[]>([]);
  const [featuredIdea, setFeaturedIdea] = useState<CoachDiscovery | null>(null);
  const discoveryPulse = useRef(new Animated.Value(1)).current;
  const discoveryGlow = useRef(new Animated.Value(0)).current;
  const [dailyIdea,setDailyIdea] = useState<CoachDiscovery|null>(null);
  const [reduceMotion,setReduceMotion] = useState(true);
  const unreadCircle = useCircleUnreadCount();
  const [needsName, setNeedsName] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user || cancelled) return;
      const real = await repairOwnPublicName(user).catch(() => ownDisplayName(
        typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '',
        user.email,
      ));
      if (!cancelled) setNeedsName(!real);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(()=>{
    let active=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(active)setReduceMotion(v);}).catch(()=>{});
    const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduceMotion);
    return()=>{active=false;sub.remove();};
  },[]);
  useFocusEffect(useCallback(()=>{
    let active=true;
    setDailyIdea(null);
    void supabase.auth.getUser().then(async ({data:{user}})=>{
      if(!user||!active)return;
      const idea=await loadDiscovery(user.id);
      const choice=await AsyncStorage.getItem(`goaldin-checkin-discovery-${user.id}-${localDayKey()}`).catch(()=>null);
      let reviewed=false;
      try { const c=JSON.parse(choice||'null'); reviewed=c?.title===idea?.title && ['explore','skip'].includes(c?.decision); } catch {}
      if(active&&!reviewed&&idea?.title?.trim()&&idea.idea?.trim()&&idea.explore?.trim())setDailyIdea(idea);
    }).catch(()=>{});
    return()=>{active=false;discoveryGlow.stopAnimation();discoveryGlow.setValue(0);};
  },[discoveryGlow]));
  useFocusEffect(useCallback(()=>{
    if(!dailyIdea||reduceMotion)return;
    const beat=()=>Animated.sequence([Animated.timing(discoveryGlow,{toValue:1,duration:850,useNativeDriver:true}),Animated.timing(discoveryGlow,{toValue:0,duration:850,useNativeDriver:true})]);
    const motion=Animated.sequence([beat(),beat()]);
    motion.start();
    return()=>{motion.stop();discoveryGlow.setValue(0);};
  },[dailyIdea,reduceMotion,discoveryGlow]));
  // A check-in is a private invitation, not an automatic goal or recorded win.
  // We remember a person's response to today's specific idea only on this device.
  const discoveryUserIdRef = useRef<string | null>(null);
  const [discoveryDecision, setDiscoveryDecision] = useState<'explore' | 'skip' | null>(null);
  const [discoveryBusy, setDiscoveryBusy] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [helpRequests, setHelpRequests] = useState<{ invite_id: string; person_name: string; goal_title: string; status: string; incoming: boolean }[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [achievedGoals, setAchievedGoals] = useState<Goal[]>([]);
  const [showAchievedGoals, setShowAchievedGoals] = useState(false);
  // Earned Moments never invent progress, apply points, or punish missed days.
  const [earnedMoment, setEarnedMoment] = useState<{ id: string; title: string; goalId: string } | null>(null);
  const [lookbackIndex, setLookbackIndex] = useState(0);
  const [eveningOpen, setEveningOpen] = useState(false);
  const [eveningPathsExpanded, setEveningPathsExpanded] = useState(false);
  const [clockNow, setClockNow] = useState(() => new Date());
  const [eveningFeeling, setEveningFeeling] = useState<'progress' | 'partial' | 'adapt' | 'rest' | null>(null);
  const [eveningNote, setEveningNote] = useState('');
  const [eveningSaved, setEveningSaved] = useState(false);
  const [savedCheckinTimes, setSavedCheckinTimes] = useState<Partial<Record<CheckinKind,string>>>({});
  const [morningOpen, setMorningOpen] = useState(false);
  const [middayOpen, setMiddayOpen] = useState(false);
  const [showAlternateCheckins, setShowAlternateCheckins] = useState(false);
  const [morningNote, setMorningNote] = useState('');
  const [freeDailyReport, setFreeDailyReport] = useState<FreeDailyReport>(emptyFreeDailyReport());
  const [wearablePending,setWearablePending] = useState<PendingWearableCoach|null>(peekWearableCoach());
  const [wearableUsed,setWearableUsed] = useState<Record<CheckinKind,boolean>>({morning:false,midday:false,evening:false});
  useFocusEffect(useCallback(()=>{setWearablePending(peekWearableCoach());},[]));
  const [morningSaved, setMorningSaved] = useState(false);
  const [morningSaving, setMorningSaving] = useState(false);
  const [middayNote, setMiddayNote] = useState('');
  const [middaySaved, setMiddaySaved] = useState(false);
  const [middaySaving, setMiddaySaving] = useState(false);
  const [showMiddayDiscovery, setShowMiddayDiscovery] = useState(false);
  const [eveningSaving, setEveningSaving] = useState(false);
  const [insightOwner, setInsightOwner] = useState<string | null>(null);
  const insightOwnerRef = useRef<string | null>(null);
  const [insightEntries, setInsightEntries] = useState<Partial<Record<CheckinKind, TodayInsight>>>({});
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const owner=session?.user.id??null;
      if(owner!==insightOwnerRef.current){insightOwnerRef.current=owner;setInsightOwner(owner);setInsightEntries({});setCheckinCoachResult({morning:null,midday:null,evening:null});setCheckinCoachTurns({morning:[],midday:[],evening:[]});setCheckinCoachError({morning:null,midday:null,evening:null});}
    });
    return()=>{insightOwnerRef.current=null;subscription.unsubscribe();};
  },[]);
  const [checkinCoachBusy, setCheckinCoachBusy] = useState<CheckinKind | null>(null);
  const [checkinCoachResult, setCheckinCoachResult] = useState<Record<CheckinKind, CheckinCoachResult | null>>({ morning: null, midday: null, evening: null });
  const [checkinCoachError, setCheckinCoachError] = useState<Record<CheckinKind, string | null>>({ morning: null, midday: null, evening: null });
  const [checkinCoachTurns, setCheckinCoachTurns] = useState<Record<CheckinKind, CheckinCoachTurn[]>>({ morning: [], midday: [], evening: [] });
  const [checkinFollowUp, setCheckinFollowUp] = useState<Record<CheckinKind, string>>({ morning: '', midday: '', evening: '' });
  const [reflectionCoachOptIn, setReflectionCoachOptIn] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderHours, setReminderHours] = useState<Record<CheckinKind, number | null>>({
    morning: null, midday: null, evening: null,
  });
  const [reminderDrafts, setReminderDrafts] = useState<Record<CheckinKind, number>>({
    ...DEFAULT_CHECKIN_HOURS,
  });
  const reminderHour = reminderHours.evening;
  const [reminderBusy, setReminderBusy] = useState(false);
  const [actions, setActions] = useState<Action[]>([]);
  const [milestones, setMilestones] = useState<TodayMilestone[]>([]);
  const [capacity, setCapacity] = useState<Capacity | null>(null);
  const [dailyMetric, setDailyMetric] = useState<{goalId:string; name:string; unit:string; latest:number|null; loggedToday:boolean}|null>(null);

  const [scheduleToday, setScheduleToday] = useState<Record<string, TodaySchedule>>({});
  const [chosenToday, setChosenToday] = useState<string[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showOtherGoals, setShowOtherGoals] = useState(false);
  const [showGoalPicker, setShowGoalPicker] = useState(false);
  const [showTodayTools, setShowTodayTools] = useState(false);
  const [showTodayPlanDetails, setShowTodayPlanDetails] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mealPreview, setMealPreview] = useState<NextMealPreview | null>(null);
  const mealOwnerRef = useRef<string | null>(null);
  const loadCapacity = useCallback(async () => {
    const current = await getCapacityForDate();
    setCapacity(current);
    return current;
  }, []);
const showCapacityPrompt = useCallback(() => {
  setCapacityOpen(true);
}, []);
const chooseCapacity = useCallback(
  async (level: 'high' | 'medium' | 'low') => {
    const updated = await upsertCapacity({
      date: new Date().toISOString().slice(0, 10),
      level,
      source: 'manual',
      metadata: null,
    });

    if (updated) {
      setCapacity(updated);
    }

    setCapacityOpen(false);
  },
  []
);

  // Same Supabase record as the Nutrition screen. A goal-linked nutrition plan
  // opens with its own goalId; an unlinked plan opens normally.
  const refreshNextMeal = useCallback(async (userId: string) => {
    try {
      const { data, error: nutritionError } = await supabase
        .from('goal_support_plans_v2')
        .select('data,goal_id')
        .eq('user_id', userId)
        .eq('kind', 'nutrition')
        .order('updated_at', { ascending: false })
        .limit(20);
      if (mealOwnerRef.current !== userId) return;
      if (nutritionError) { setMealPreview(null); return; }
      const rows = data || [];
      const record = rows.find((row) => row.goal_id === null) || rows[0];
      if (!record) { setMealPreview(null); return; }
      const saved = normalizePlan(record.data);
      const time = new Date();
      const key = dateKey(time);
      const current = evaluatePlan(saved, dayOfPlan(saved.startDate, key), key,
        time.getHours() * 60 + time.getMinutes());
      const next = current.next;
      const edited = next as typeof next & { nutritionReviewNeeded?: boolean; prepReviewNeeded?: boolean };
      const needsReview = !!edited && (edited.nutritionReviewNeeded === true || edited.prepReviewNeeded === true);
      if (mealOwnerRef.current !== userId) return;
      setMealPreview({
        goalId: typeof record.goal_id === 'string' ? record.goal_id : null,
        title: next?.title || null,
        time: next?.time || null,
        protein: next && !needsReview ? next.protein : null,
        calories: next && !needsReview ? mealCalories(next) : null,
        needsReview, allDone: current.allDone, late: current.late,
      });
    } catch (error) {
      console.warn('Optional TODAY meal preview unavailable:', error);
      if (mealOwnerRef.current === userId) setMealPreview(null);
    }
  }, []);

  const openMealPlan = () => {
    router.push({ pathname: '/nutrition-plan-v2',
      params: mealPreview?.goalId ? { goalId: mealPreview.goalId } : {} } as any);
  };

  const load = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!silent) setLoading(true);
      setError(null);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace('/');
        return;
      }
      discoveryUserIdRef.current = user.id;

      // A refresh or return from Food Prep updates the compact NEXT MEAL strip.
      // This optional query never blocks the rest of TODAY.
      if (mealOwnerRef.current !== user.id) setMealPreview(null);
      mealOwnerRef.current = user.id;
      void refreshNextMeal(user.id);

       // Optional, read-only personalization. Failure must never block today's goals.
       void Promise.allSettled([
         loadYouArt(user.id).then(art => setPortraitUri(art.portraitUri || null)),
         supabase.rpc('circle_members').then(result => {
           if (!result.error) setInnerPeople(((result.data || []) as {member_id:string;display_name:string;status:string}[]).filter(p => p.status === 'accepted').slice(0,5));
         }),
         selectedDiscovery(user.id).then(async idea => {
           setFeaturedIdea(idea || null);
           const saved = await AsyncStorage.getItem(`goaldin-checkin-discovery-${user.id}-${localDayKey()}`).catch(() => null);
           try {
             const parsed = saved ? JSON.parse(saved) as { title?: string; decision?: string } : null;
             setDiscoveryDecision(idea && parsed?.title === idea.title &&
               (parsed.decision === 'skip' || parsed.decision === 'explore') ? parsed.decision : null);
           } catch { setDiscoveryDecision(null); }
         }),
         supabase.rpc('my_goal_team').then(result => {
           if (!result.error) setHelpRequests(((result.data || []) as {invite_id:string;person_name:string;goal_title:string;status:string;incoming:boolean}[])
             .filter(item => item.status === 'accepted').slice(0,3));
         }),
       ]);

      const [gRes, aRes, mRes, achievedRes] = await Promise.all([
        supabase
          .from('goals')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .order('created_at', { ascending: false }),

        supabase
          .from('actions')
          .select('*')
          .eq('user_id', user.id)
          .order('position'),

        supabase
          .from('milestones')
          .select('id, goal_id, status, position, title')
          .eq('user_id', user.id)
           .order('position', { ascending: true }),
        supabase.from('goals').select('*').eq('user_id', user.id)
          .eq('status', 'completed').order('completed_at', { ascending: false }).limit(30),
      ]);

       // A verified completion is the only trigger for the on-return Gold Moment.
       // On first use, establish a baseline instead of celebrating old records as new.
       // The reward is device-local; completed actions themselves stay in Supabase.
       if (!aRes.error) {
         const latestCompleted = ((aRes.data ?? []) as Array<Action & { completed_at?: string | null }>)
           .filter(item => item.status === 'completed' &&
             typeof item.completed_at === 'string' &&
             !Number.isNaN(new Date(item.completed_at).getTime()))
           .sort((a,b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime())[0];
         const momentKey = `goaldin-earned-last-${user.id}`;
         if (latestCompleted?.completed_at) {
           try {
             const priorRaw = await AsyncStorage.getItem(momentKey);
             const prior = priorRaw ? JSON.parse(priorRaw) as {id?: string; completedAt?: string} : null;
             const latestTime = new Date(latestCompleted.completed_at).getTime();
             const priorTime = prior?.completedAt ? new Date(prior.completedAt).getTime() : NaN;
             // Only a recently completed real Move triggers a new celebration.
             if (prior?.id && latestCompleted.id !== prior.id &&
                 Number.isFinite(priorTime) && latestTime > priorTime &&
                 Date.now() - latestTime >= 0 && Date.now() - latestTime < 15 * 60_000) {
               setEarnedMoment({
                 id: latestCompleted.id,
                 title: latestCompleted.title,
                 goalId: latestCompleted.goal_id,
               });
             }
             await AsyncStorage.setItem(momentKey, JSON.stringify({
               id: latestCompleted.id, completedAt: latestCompleted.completed_at,
             }));
           } catch (momentError) {
             console.warn('Earned Moment history unavailable:', momentError);
           }
         }
       }
       if (!achievedRes.error) setAchievedGoals((achievedRes.data ?? []) as Goal[]);
       else console.warn('Could not load achieved goals:', achievedRes.error.message);
      if (gRes.error || aRes.error || mRes.error) {
        setError(
          gRes.error?.message ||
            aRes.error?.message ||
            mRes.error?.message ||
            'Could not load your goals.'
        );
        setGoals([]);
        setActions([]);
        setMilestones([]);
      } else {
        const activeGoals = (gRes.data || []) as Goal[];
        const activeIds = new Set(activeGoals.map(g => g.id));

        setGoals(activeGoals);

        setActions(
          ((aRes.data || []) as Action[]).filter(a =>
            activeIds.has(a.goal_id)
          )
        );
        setMilestones(
          ((mRes.data || []) as TodayMilestone[]).filter(m =>
            activeIds.has(m.goal_id)
          )
        );

        // Load the current local day's commitments. A schedule is read from
        // existing goal-specific storage; no new reminders are created.
        const dateKey = localDayKey();
        const weekday = new Date().getDay() + 1; // Expo weekday: Sunday=1
        const stored = await Promise.all(activeGoals.map((g) =>
          AsyncStorage.getItem(`goal-schedule-${g.id}`).catch(() => null)
        ));
        const scheduleMap: Record<string, TodaySchedule> = {};
        activeGoals.forEach((g, i) => {
          const today = scheduleForToday(stored[i], weekday);
          if (today) scheduleMap[g.id] = today;
        });
        // Legacy goal-creation schedules can be stored only in event history.
        // Read these only for goals without a device-local schedule. This
        // reflects a saved user choice, not permission to create a reminder.
        const missingScheduleIds = activeGoals
          .filter((g) => !stored[activeGoals.indexOf(g)])
          .map((g) => g.id);
        if (missingScheduleIds.length > 0) {
          const { data: events, error: eventError } = await supabase.from('events')
            .select('object_id, event_type, metadata, created_at')
            .in('object_id', missingScheduleIds)
            .in('event_type', ['goal_created', 'goal_schedule_updated'])
            .order('created_at', { ascending: false })
            .limit(250);
          if (eventError) {
            console.warn('TODAY could not read older schedule history:', eventError.message);
          } else {
            const checked = new Set<string>();
            for (const event of events ?? []) {
              const id = String(event.object_id ?? '');
              if (!id || checked.has(id)) continue;
              const content = event.event_type === 'goal_created'
                ? event.metadata?.when_context : event.metadata;
              const possibleDays = content?.dayTimes ?? content?.schedule_days ?? content?.scheduleDays;
              const today = scheduleForToday(JSON.stringify({ dayTimes: possibleDays,
                days: content?.days, times: content?.times }), weekday);
              if (today) {
                scheduleMap[id] = today;
                checked.add(id);
              }
            }
          }
        }
        const manualRaw = await AsyncStorage.getItem(`goaldin-today-chosen-${dateKey}`)
          .catch(() => null);
        let manual: string[] = [];
        try {
          const parsed: unknown = manualRaw ? JSON.parse(manualRaw) : [];
          if (Array.isArray(parsed)) manual = parsed.filter((id): id is string => typeof id === 'string');
        } catch { /* Ignore invalid old local selection. */ }
        setChosenToday(manual.filter((id) => activeIds.has(id)));
        setScheduleToday(scheduleMap);
                 await loadCapacity();
         // User-authored morning and midday entries remain private on-device.
         // Only the explicit Save & Ask Coach action transmits the current note.
         const rawFreeReport = await AsyncStorage.getItem(freeDailyReportStorageKey(user.id, dateKey)).catch(() => null);
         const savedFreeReport = parseFreeDailyReport(rawFreeReport);
         setFreeDailyReport(savedFreeReport);
         const receipts: Partial<Record<CheckinKind,string>> = {};
         for (const kind of ['morning','midday','evening'] as const) {
           const value = await AsyncStorage.getItem(`goaldin-checkin-receipt-${kind}-${user.id}-${dateKey}`).catch(() => null);
           if (value && !isNaN(Date.parse(value))) receipts[kind] = value;
         }
         setSavedCheckinTimes(receipts);
         const previousMorning = await AsyncStorage.getItem(`goaldin-morning-${user.id}-${dateKey}`).catch(() => null);
         setMorningNote(previousMorning ?? '');
         setMorningSaved(previousMorning !== null || !!receipts.morning);
         // User-authored midday progress is private, device-local, and per-day.
         // Never infer completion of a Move or give it to Coach automatically.
         const priorMiddayNote = await AsyncStorage.getItem(`goaldin-midday-${user.id}-${dateKey}`).catch(() => null);
         setMiddayNote(priorMiddayNote ?? '');
         setMiddaySaved(priorMiddayNote !== null || !!receipts.midday);
         // Private, device-local evening note. No goal is completed by this review.
         const reflection = await AsyncStorage.getItem(`goaldin-evening-${user.id}-${dateKey}`).catch(() => null);
         setEveningNote(reflection ?? '');
         setEveningSaved(reflection !== null || !!receipts.evening);
          const storedFeeling = await AsyncStorage.getItem(`goaldin-evening-feeling-${user.id}-${dateKey}`).catch(() => null);
          setEveningFeeling(['progress','partial','adapt','rest'].includes(storedFeeling || '') ? storedFeeling as 'progress' | 'partial' | 'adapt' | 'rest' : null);
          const savedOptIn = await AsyncStorage.getItem(`goaldin-reflection-coach-opt-in-${user.id}`).catch(() => null);
          setReflectionCoachOptIn(savedOptIn === 'true');
          // Account-backed reflections take precedence when present; local notes remain available offline.
          const cloudReflection = await supabase.from('evening_reflections')
            .select('note,feeling').eq('user_id', user.id).eq('reflection_date', dateKey).maybeSingle();
          if (!cloudReflection.error && cloudReflection.data) {
            setEveningNote(cloudReflection.data.note ?? '');
            setEveningFeeling((['progress','partial','adapt','rest'].includes(cloudReflection.data.feeling || '')
              ? cloudReflection.data.feeling : null) as 'progress' | 'partial' | 'adapt' | 'rest' | null);
            setEveningSaved(true);
          }
          // Keep a useful Coach response when the same note is reopened later.
          // Cached replies stay on this device and are tied to the exact note.
          const visibleNotes: Record<CheckinKind, string> = {
            morning: composeDailyCoachNote(previousMorning ?? '', savedFreeReport),
            midday: composeDailyCoachNote(priorMiddayNote ?? '', savedFreeReport, 'midday'),
            evening: composeDailyCoachNote(!cloudReflection.error && cloudReflection.data
              ? (cloudReflection.data.note ?? '') : (reflection ?? ''), savedFreeReport, 'evening'),
          };
          const savedCoachReplies = await Promise.all(CHECKINS.map(kind =>
            AsyncStorage.getItem(`goaldin-${kind}-coach-${user.id}-${dateKey}`).catch(() => null)));
          CHECKINS.forEach((kind, index) => {
            try {
              const saved = savedCoachReplies[index] ? JSON.parse(savedCoachReplies[index]!) : null;
              if (saved?.note !== visibleNotes[kind] || !visibleNotes[kind] ||
                  typeof saved.result?.reply !== 'string' || !saved.result.reply.trim()) return;
              if (insightOwnerRef.current !== user.id || dateKey !== localDayKey()) return;
              setCheckinCoachResult(prev => prev[kind] ? prev : ({ ...prev, [kind]: saved.result as CheckinCoachResult }));
              if (insightOwnerRef.current === user.id && dateKey === localDayKey()) {
                const entry: TodayInsight = {owner:user.id, day:dateKey, kind, note:visibleNotes[kind].trim(), reply:saved.result.reply};
                setInsightEntries(prev => prev[kind]?.owner===user.id && prev[kind]?.day===dateKey && prev[kind]?.note===entry.note ? prev : ({...prev,[kind]:entry}));
              }
              if (Array.isArray(saved.turns)) {
                const safeTurns = saved.turns.slice(-10).filter((turn: any) =>
                  (turn?.role === 'user' || turn?.role === 'coach') && typeof turn.text === 'string'
                ).map((turn: any) => ({ role: turn.role as 'user' | 'coach', text: turn.text.slice(0, 1200) }));
                setCheckinCoachTurns(prev => prev[kind].length ? prev : ({ ...prev, [kind]: safeTurns }));
              }
            } catch { /* Ignore stale or malformed replies. */ }
          });

           const storedCheckins = await Promise.all(CHECKINS.map(kind =>
             AsyncStorage.getItem(checkinStorageKey(kind, user.id)).catch(() => null)));
           const hours = {} as Record<CheckinKind, number | null>;
           const drafts = { ...DEFAULT_CHECKIN_HOURS };
           CHECKINS.forEach((kind, index) => {
             const stored = storedCheckins[index];
             const parsed = stored !== null && stored !== 'off' ? Number(stored) : NaN;
             const enabled = Number.isInteger(parsed) && parsed >= 0 && parsed <= 23 ? parsed : null;
             hours[kind] = enabled;
             if (enabled !== null) drafts[kind] = enabled;
           });
           setReminderHours(hours);
           setReminderDrafts(drafts);

        // TODAY reads existing Moves. It never creates a new one while the
        // user may be reviewing a completed milestone. Coach preparation is
        // handled by the explicit per-goal flow after user approval.

      }

      if (!silent) setLoading(false);
      setRefreshing(false);
    },
    [loadCapacity, refreshNextMeal]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the home screen in sync with the day without a restart.
  useEffect(() => {
    const timer = setInterval(() => setClockNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useFocusEffect(
    useCallback(() => {
      setClockNow(new Date());
      void load({ silent: true });
      return undefined;
    }, [load])
  );

  // An opt-in private number check-in. This is NOT a scheduled commitment,
  // notification, shared Circle update, or automatic goal completion.
  useFocusEffect(useCallback(() => {
    let mounted = true;
    const peek = async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) return;
        const { data: all, error: metricError } = await supabase.from('goal_metrics')
          .select('id,goal_id,metric_key,name,unit,created_at')
          .order('created_at',{ascending:true}).limit(30);
        if (metricError || !mounted) return; // SQL not installed yet.
        const goalIds = [...new Set((all ?? []).map(m => String(m.goal_id)))];
        if (goalIds.length === 0) { if (mounted) setDailyMetric(null); return; }
        const { data: activeGoals } = await supabase.from('goals').select('id').in('id',goalIds).eq('status','active');
        const activeIds = new Set((activeGoals ?? []).map(g => g.id));
        const eligible = (all ?? []).filter(m => activeIds.has(m.goal_id));
        const preferred = eligible.find(m => m.metric_key === 'weight') ?? eligible[0];
        if (!preferred) { if (mounted) setDailyMetric(null); return; }
        const { data: entries } = await supabase.from('goal_measurements')
          .select('entry_date,value').eq('metric_id', preferred.id).order('entry_date',{ascending:false}).limit(1);
        const latest = entries?.[0] ?? null;
        if (mounted) setDailyMetric({ goalId:preferred.goal_id, name:preferred.name, unit:preferred.unit,
          latest:latest ? Number(latest.value) : null, loggedToday:latest?.entry_date === localDayKey() });
      } catch (error) { console.warn('Optional daily tracker preview unavailable:',error); }
    };
    void peek();
    return () => { mounted = false; };
  }, []));

  // Notification deep links can open a check-in directly when TODAY mounts.
  // Also recognize the pre-existing evening=1 link from earlier app versions.
  useEffect(() => {
    const requested = routeParams.checkin || (routeParams.evening === '1' ? 'evening' : '');
    if (!requested || routeSeenRef.current === requested || !CHECKINS.includes(requested as CheckinKind)) return;
    routeSeenRef.current = requested;
    if (requested === 'morning') setMorningOpen(true);
    if (requested === 'midday') setMiddayOpen(true);
    if (requested === 'evening') setEveningOpen(true);
  }, [routeParams.checkin, routeParams.evening]);

  useEffect(() => {
    // Listen only while TODAY is mounted. For guaranteed cold-start routing
    // from any screen, the root layout must also handle the notification URL.
    try {
      const Notifications: typeof import('expo-notifications') = require('expo-notifications');
      let active = true;
      const openResponse = (response: any) => {
        if (!active || !response) return;
        const data = response.notification?.request?.content?.data ?? {};
        const requested = data.checkin;
        if (!CHECKINS.includes(requested as CheckinKind)) return;
        if (requested === 'morning') setMorningOpen(true);
        if (requested === 'midday') setMiddayOpen(true);
        if (requested === 'evening') setEveningOpen(true);
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      };
      const subscription = Notifications.addNotificationResponseReceivedListener(openResponse);
      void Notifications.getLastNotificationResponseAsync().then((response) => {
        const sent = Number(response?.notification?.date ?? 0) * 1000;
        // Do not reopen a stale check-in merely because TODAY refreshed.
        if (sent > 0 && Date.now() - sent < 6 * 60 * 60 * 1000) openResponse(response);
      }).catch(() => {});
      return () => { active = false; subscription.remove(); };
    } catch (error) {
      console.warn('Notification response listener unavailable:', error);
      return undefined;
    }
  }, []);

  // A manual TODAY selection does not alter recurring schedules or reminders.
  const chooseForToday = async (goalId: string, selected: boolean) => {
    const updated = selected
      ? [...new Set([...chosenToday, goalId])]
      : chosenToday.filter((id) => id !== goalId);
    try {
      await AsyncStorage.setItem(`goaldin-today-chosen-${localDayKey()}`, JSON.stringify(updated));
      setChosenToday(updated);
    } catch {
      Alert.alert('Could not save', 'Your choice for today was not saved. Try again.');
    }
  };

  if (loading) {
    return (
      <View style={s.loading}>
        <ActivityIndicator color={GOLD} />
      </View>
    );
  }

  const hour = clockNow.getHours();
  const dayPhase: 'morning' | 'day' | 'evening' = hour < 11 ? 'morning' : hour < 18 ? 'day' : 'evening';
  const greeting =
    hour < 12
      ? 'Good morning'
      : hour < 18
        ? 'Good afternoon'
        : 'Good evening';

  // Only a scheduled or intentionally selected commitment belongs in TODAY.
  // A finished Next Move disappears from active TODAY even when another move
  // is already prepared for the next session. Completed history stays visible.
  const goalData = goals.map((goal) => {
    const stages = milestones.filter((m) => m.goal_id === goal.id)
      .sort((a, b) => a.position - b.position);
    const active = stages.find((m) => m.status === 'active');
    const goalActions = actions.filter((a) => a.goal_id === goal.id)
      .sort((a, b) => a.position - b.position);
    const nextMove = active
      ? goalActions.find((a) => a.status === 'pending' && a.milestone_id === active.id)
      : stages.length === 0
        ? goalActions.find((a) => a.status === 'pending') : undefined;
    const doneActions = goalActions.filter((a) => a.status === 'completed'
      && happenedToday((a as Action & { completed_at?: string | null }).completed_at));
    const lastDone = doneActions[doneActions.length - 1];
    const todaySchedule = scheduleToday[goal.id] ?? null;
    // Each completed action can satisfy one scheduled occurrence today. This
    // preserves a later session instead of hiding the entire goal after one.
    const remainingTimes = todaySchedule?.times.slice(doneActions.length) ?? [];
    const workout = nextMove ? prepareWorkout(Array.isArray(nextMove.steps) ? nextMove.steps : []) : null;
    return {
      goal, nextMove, activeStage: active?.title ?? null,
      stagesCompleted: stages.filter((m) => m.status === 'completed').length,
      todaySchedule: todaySchedule ? {times: remainingTimes} : null,
      chosen: chosenToday.includes(goal.id),
      completedCountToday: doneActions.length,
      workout,
      lastDone,
    };
  });
  const dueToday = goalData.filter((item) =>
    ((item.todaySchedule?.times.length ?? 0) > 0 || item.chosen)
  ).sort((a, b) =>
    (a.todaySchedule?.times[0] ?? '99:99').localeCompare(b.todaySchedule?.times[0] ?? '99:99')
  );
  const completedToday = goalData.filter((item) => !!item.lastDone);
  // Private, confirmed Path history only. We use saved completion timestamps,
  // not implied activity, check-in prose, checkboxes or unverified workouts.
  type PathMemory = { id: string; title: string; goalId: string; when: string; kind: 'move'|'outcome' };
  const pathMemories: PathMemory[] = [
    ...actions.flatMap(action => {
      const saved = action as Action & { completed_at?: string | null };
      return action.status === 'completed' && saved.completed_at &&
        !Number.isNaN(new Date(saved.completed_at).getTime())
        ? [{ id: `move:${action.id}`, title: action.title, goalId: action.goal_id,
            when: saved.completed_at, kind: 'move' as const }] : [];
    }),
    ...achievedGoals.flatMap(goal => {
      const saved = goal as Goal & { completed_at?: string | null };
      return saved.completed_at && !Number.isNaN(new Date(saved.completed_at).getTime())
        ? [{ id: `outcome:${goal.id}`, title: goal.title, goalId: goal.id,
            when: saved.completed_at, kind: 'outcome' as const }] : [];
    }),
  ].sort((a,b) => new Date(b.when).getTime() - new Date(a.when).getTime());
  const earlierMemories = pathMemories.filter(item => !happenedToday(item.when));
  const memoryPool = earlierMemories.length ? earlierMemories : pathMemories;
  // A different documented moment can appear each calendar day when history exists.
  const dailyLookbackSeed = Math.floor(new Date(clockNow.getFullYear(), clockNow.getMonth(), clockNow.getDate()).getTime() / 86_400_000);
  const chosenMemory = memoryPool.length ? memoryPool[(dailyLookbackSeed + lookbackIndex) % memoryPool.length] : null;
  const lastSevenDaysMoves = pathMemories.filter(item => item.kind === 'move' &&
    Date.now() - new Date(item.when).getTime() >= 0 &&
    Date.now() - new Date(item.when).getTime() <= 7 * 86_400_000).length;

  // Offer one existing move when nothing is scheduled, without adding it to TODAY.
  const suggestedMove = dueToday.length === 0 ? goalData.find(item => !!item.nextMove) : undefined;
  // Every active goal remains accessible even after today's Move is done.
  const otherGoals = goalData;
  const weekdayName = WEEKDAYS[new Date().getDay()];

  const openReadyMove = async (goal: Goal, nextMove?: Action) => {
    if (!nextMove?.milestone_id) {
      router.push(`/goal/${goal.id}`);
      return;
    }
    try {
      await prepareNextMoveLaunch({
        goalId: goal.id, milestoneId: nextMove.milestone_id,
        actionId: nextMove.id, actionTitle: nextMove.title,
        steps: Array.isArray(nextMove.steps) ? nextMove.steps : [],
      });
    } catch (error) {console.warn('Workout preview unavailable:', error);}
    // No sensor, timer, or session starts until the user acts in Workspace.
    router.push(`/goal/milestone/${nextMove.milestone_id}`);
  };

  // Discovery's small reveal lives beside the Circle. The check-in still
  // offers the richer Coach details, while Discover contains the full experience.
  const discoveryPicture = discoveryArtwork(discoveryImageKind(featuredIdea, 'learning'));
  const paceContext = !capacity ? 'You can explore without answering the energy check-in.'
    : capacity.level === 'high' ? 'You chose PUSH. Your Coach can look for an energizing possibility that fits your goals.'
    : capacity.level === 'low' ? 'You chose LIGHT. Your Coach can suggest something gentle and genuinely optional.'
    : 'You chose STEADY. Your Coach can suggest something meaningful without piling on tasks.';

  const saveCheckinDiscoveryChoice = async (decision: 'explore' | 'skip') => {
    if (!featuredIdea) return;
    setDiscoveryDecision(decision);
    const userId = discoveryUserIdRef.current;
    if (!userId) return;
    try {
      await AsyncStorage.setItem(`goaldin-checkin-discovery-${userId}-${localDayKey()}`,
        JSON.stringify({ title: featuredIdea.title, decision }));
    } catch (error) { console.warn('Could not save Discovery choice on this device:', error); }
  };
  const undoCheckinDiscoverySkip = async () => {
    setDiscoveryDecision(null);
    const userId = discoveryUserIdRef.current;
    if (userId) {
      await AsyncStorage.removeItem(`goaldin-checkin-discovery-${userId}-${localDayKey()}`).catch(() => {});
    }
  };
  const acceptCheckinDiscovery = async () => {
    if (!featuredIdea) return;
    const userId = discoveryUserIdRef.current;
    if (!userId) return;
    try {
      // Discover?ai=1 reads this selection; nothing is marked complete or shared.
      await saveSelectedDiscovery(userId, featuredIdea);
      await saveCheckinDiscoveryChoice('explore');
      setMorningOpen(false); setMiddayOpen(false); setEveningOpen(false);
      router.push('/discover?ai=1');
    } catch {
      Alert.alert('Could not open Discovery', 'Your idea is still here. Try again.');
    }
  };
  // No automatic AI calls on app open. Explicitly ask when a fresh idea would
  // be useful; share only chosen pace + goal titles/milestones, never private
  // reflections, health readings, WHY notes, photos or Circle relationships.
  const askCoachForDiscovery = async () => {
    if (discoveryBusy) return;
    const userId = discoveryUserIdRef.current;
    if (!userId) { Alert.alert('Sign in needed', 'Sign in to ask your Coach for a discovery.'); return; }
    setDiscoveryBusy(true); setDiscoveryError(null);
    try {
      const currentPace = capacity?.level ?? 'medium'; // Neutral guidance when user skips energy check-in.
      // Assign first to avoid excess-property rejection by older DiscoveryContext typings.
      const coachContext = {
        // Pace changes difficulty, never locks the Discovery topic. Fresh requests rotate across directions.
        activeGoals: goalData.slice(0, 6).map(({ goal, activeStage }) => ({ title: goal.title, milestone: activeStage || undefined })),
        achievements: achievedGoals.slice(0, 5).map(goal => goal.title),
        interests: [],
        // Additional context may be used by upgraded Coach functions; older
        // goal-coach handlers can ignore these optional fields.
        checkinPace: currentPace,
        checkinTime: dayPhase,
        dueToday: dueToday.slice(0, 4).map(({ goal }) => goal.title),
      };
      const idea = await requestDiscovery(userId, coachContext, true);
      await saveSelectedDiscovery(userId, idea);
      setFeaturedIdea(idea);
      setDiscoveryDecision(null);
      await AsyncStorage.removeItem(`goaldin-checkin-discovery-${userId}-${localDayKey()}`).catch(() => {});
    } catch (error: any) {
      setDiscoveryError(error?.message || 'Coach is unavailable. Your existing Discovery is still here.');
    } finally { setDiscoveryBusy(false); }
  };

  // One intentional reveal per day: a tap requests a fresh, surprising idea.
  // Do not generate on home load, reset the user's goals, or send private notes.
  const revealTodayDiscovery = async () => {
    if (discoveryBusy) return;
    if (discoveryDecision === 'explore' && featuredIdea && !dailyIdea) {
      await acceptCheckinDiscovery();
      return;
    }
    const userId = discoveryUserIdRef.current;
    if (!userId) { Alert.alert('Sign in needed', 'Sign in to see your Discovery.'); return; }
    setDiscoveryBusy(true); setDiscoveryError(null);
    try {
      const coachContext = {
        activeGoals: goalData.slice(0, 6).map(({goal, activeStage}) => ({title: goal.title, milestone: activeStage || undefined})),
        achievements: achievedGoals.slice(0, 5).map(goal => goal.title),
        interests: [],
        checkinPace: capacity?.level ?? 'medium',
        checkinTime: dayPhase,
        dueToday: dueToday.slice(0, 4).map(({goal}) => goal.title),
      };
      const idea = dailyIdea || await requestDiscovery(userId, coachContext, true);
      await saveSelectedDiscovery(userId, idea);
      setFeaturedIdea(idea);
      setDailyIdea(null);
      await AsyncStorage.setItem(`goaldin-checkin-discovery-${userId}-${localDayKey()}`,
        JSON.stringify({title: idea.title, decision: 'explore'}));
      setDiscoveryDecision('explore');
      router.push('/discover?ai=1');
    } catch (error: any) {
      setDiscoveryError(error?.message || 'Discovery is unavailable right now. Try again.');
    } finally { setDiscoveryBusy(false); }
  };

  // Small, rewarding button press: one brief physical cue and a restrained gold pulse.
  // The reward is the real experience, not an endless series of spins.
  const openMysteryDiscovery = () => {
    if (discoveryBusy) return;
    if (Platform.OS !== 'web') {
      try { Vibration.vibrate(16); } catch { /* Haptic is optional. */ }
    }
    if (!reduceMotion) Animated.sequence([
      Animated.timing(discoveryPulse, { toValue: 0.96, duration: 90, useNativeDriver: true }),
      Animated.timing(discoveryPulse, { toValue: 1.045, duration: 130, useNativeDriver: true }),
      Animated.timing(discoveryPulse, { toValue: 1, duration: 140, useNativeDriver: true }),
    ]).start();
    void revealTodayDiscovery();
  };

  // This is the discovery page *within* all three check-in sheets. The visual,
  // Coach's idea, pace context, yes/no choice and fresh-idea action stay here.
  const checkinDiscoveryDetail = (
    <View style={n.discoveryDetail}>
      <Text style={n.discoveryDetailEyebrow}>YOUR COACH · A POSSIBILITY FOR YOU</Text>
      <Image source={discoveryPicture} resizeMode="cover" style={n.discoveryDetailPhoto}/>
      <Text style={n.discoveryDetailTitle}>{featuredIdea?.title || 'Something new might be closer than you think.'}</Text>
      <Text style={n.discoveryDetailHook}>{featuredIdea?.hook || 'Your Coach can suggest a discovery that fits the day you actually have.'}</Text>
      <Text style={n.discoveryPaceNote}>{paceContext}</Text>
      {featuredIdea && discoveryDecision !== 'skip' ? (
        <>
          {!!featuredIdea.idea && <Text style={n.discoveryDetailBody}>{featuredIdea.idea}</Text>}
          {!!featuredIdea.explore && <Text style={n.discoveryDetailBody}>{featuredIdea.explore}</Text>}
          <View style={n.discoveryChoiceRow}>
            <Pressable accessibilityRole="button" onPress={() => void acceptCheckinDiscovery()} style={n.discoveryYes}>
              <Text style={n.discoveryYesText}>YES · EXPLORE  →</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void saveCheckinDiscoveryChoice('skip')} style={n.discoveryNo}>
              <Text style={n.discoveryNoText}>NOT TODAY</Text>
            </Pressable>
          </View>
          <Text style={n.discoveryChoiceHint}>Saying yes opens the experience. It does not create a goal or record a Win.</Text>
        </>
      ) : discoveryDecision === 'skip' ? (
        <View style={n.discoverySkipped}>
          <Ionicons name="checkmark-circle-outline" color={GOLD_BRIGHT} size={18}/>
          <Text style={n.discoverySkippedText}>Not today. This idea stays optional. Your plans are unchanged.</Text>
          <Pressable accessibilityRole="button" onPress={() => void undoCheckinDiscoverySkip()}><Text style={n.discoveryUndo}>UNDO</Text></Pressable>
        </View>
      ) : <Text style={n.discoveryChoiceHint}>Choose a pace and ask your Coach for one idea. No commitments needed.</Text>}
      <Pressable accessibilityRole="button" disabled={discoveryBusy} onPress={() => void askCoachForDiscovery()}
        style={[n.discoveryAnother, discoveryBusy && { opacity: 0.5 }]}>
        {discoveryBusy ? <ActivityIndicator color={GOLD_BRIGHT} size="small"/> : <Ionicons name="sparkles-outline" color={GOLD_BRIGHT} size={16}/>} 
        <Text style={n.discoveryAnotherText}>{discoveryBusy ? 'COACH IS FINDING AN IDEA...' : featuredIdea ? 'ASK COACH FOR ANOTHER IDEA' : 'ASK COACH FOR A DISCOVERY'}</Text>
      </Pressable>
      {discoveryError ? <Text style={n.discoveryError}>{discoveryError}</Text> : null}
    </View>
  );
  // Opt-in, device-local DAILY notifications. No account push token is created.
  // Each reminder has its own identifier so editing one never cancels the others.
  const setDailyCheckinReminder = async (kind: CheckinKind, hourChoice: number | null) => {
    if (reminderBusy) return;
    setReminderBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in before choosing reminders.');
      const Notifications: typeof import('expo-notifications') = require('expo-notifications');
      const key = checkinStorageKey(kind, user.id);
      const idKey = `goaldin-${kind}-reminder-id-${user.id}`;
      const previousId = await AsyncStorage.getItem(idKey);
      if (hourChoice === null) {
        if (previousId) await Notifications.cancelScheduledNotificationAsync(previousId);
        await AsyncStorage.multiSet([[key, 'off'], [idKey, '']]);
        setReminderHours(prev => ({ ...prev, [kind]: null }));
        return;
      }
      if (!Number.isInteger(hourChoice) || hourChoice < 0 || hourChoice > 23) return;
      // Android 13 requires a channel before prompting for notification permission.
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('goaldin-daily-checkins', {
          name: 'GOAL’D IN daily check-ins',
          importance: Notifications.AndroidImportance.DEFAULT,
          sound: 'default',
        });
      }
      const existing = await Notifications.getPermissionsAsync();
      const permission = existing.granted ? existing : await Notifications.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Notifications are off', 'Enable notifications in your device settings to receive these optional check-ins.');
        return;
      }
      const message = CHECKIN_MESSAGES[kind];
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: message.title,
          body: message.body,
          sound: 'default',
          data: { url: `/today?checkin=${kind}`, kind: 'goaldin-daily-checkin', checkin: kind },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: hourChoice,
          minute: 0,
          ...(Platform.OS === 'android' ? { channelId: 'goaldin-daily-checkins' } : {}),
        },
      });
      try {
        await AsyncStorage.multiSet([[key, String(hourChoice)], [idKey, notificationId]]);
      } catch (error) {
        await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => {});
        throw error;
      }
      if (previousId && previousId !== notificationId) {
        await Notifications.cancelScheduledNotificationAsync(previousId).catch((error) => {
          console.warn('Old check-in notification could not be removed:', error);
        });
      }
      setReminderHours(prev => ({ ...prev, [kind]: hourChoice }));
      setReminderDrafts(prev => ({ ...prev, [kind]: hourChoice }));
    } catch (error: any) {
      console.warn('Daily check-in reminder unavailable:', error);
      Alert.alert('Reminder unavailable', 'This build could not schedule the reminder. Your goals and check-ins still work.');
    } finally {
      setReminderBusy(false);
    }
  };

  // One compact check-in above TODAY's goals, at every time of day.
  // The same section works even when no goal is scheduled. Sunrise is retained
  // as an accent instead of a second full-height banner.
  const checkinHeading = dayPhase === 'morning' ? 'How are you starting today?'
    : dayPhase === 'day' ? 'How is your day going?'
    : eveningSaved ? 'Your reflection is saved.' : 'What mattered today?';
  const middayCompletedCount = completedToday.reduce((count, item) => count + item.completedCountToday, 0);
  // Keep the TODAY invitation light: the deeper Coach/reflection content opens on tap.
  // Read only real saved responses and scheduled Paths; never invent a completed day.
  const checkinSaved = dayPhase === 'morning' ? morningSaved
    : dayPhase === 'day' ? middaySaved : eveningSaved;
  const checkinSubtext = dayPhase === 'evening'
    ? (eveningSaved ? 'Your reflection is here whenever you want it.' : 'A win, a lesson, or a moment worth remembering.')
    : dayPhase === 'day'
      ? (middayCompletedCount
          ? `${middayCompletedCount} Move${middayCompletedCount === 1 ? '' : 's'} recorded today.`
          : 'A moment to notice what matters next.')
      : dueToday.length
        ? `${dueToday.length} ${dueToday.length === 1 ? 'Path' : 'Paths'} on your day ahead.`
        : 'A new day. Your pace. Your possibilities.';
  const checkinMomentLabel = dayPhase === 'morning' ? 'MORNING CHECK-IN'
    : dayPhase === 'day' ? 'MIDDAY CHECK-IN' : 'EVENING CHECK-IN';
  const checkinMomentIcon: ComponentProps<typeof Ionicons>['name'] = dayPhase === 'morning'
    ? 'sunny-outline' : dayPhase === 'day' ? 'partly-sunny-outline' : 'moon-outline';
  // These are already-used assets in this same screen; no additional images to install.
  const checkinScene = dayPhase === 'evening'
    ? require('../assets/images/evening-check-in.jpg')
    : require('../assets/images/morning-check-in.jpg');
  // Check-in coaching is a one-time, explicit request. Reflections are NOT
  // shared with Circle, and no draft action is silently written to a Path.
  const askCheckinCoach = async (kind: CheckinKind, note: string, followUp = '') => {
    if (checkinCoachBusy || !note.trim()) return;
    const insightOwnerAtStart = insightOwnerRef.current;
    const insightDayAtStart = localDayKey();
    if (!insightOwnerAtStart || discoveryUserIdRef.current !== insightOwnerAtStart) { Alert.alert('Account not ready','Reopen TODAY and try again.'); return; }
    setCheckinCoachBusy(kind);
    setCheckinCoachError(prev => ({ ...prev, [kind]: null }));
    if (!followUp) {
      setCheckinCoachResult(prev => ({ ...prev, [kind]: null }));
      setInsightEntries(prev=>({...prev,[kind]:undefined}));
      setCheckinCoachTurns(prev => ({ ...prev, [kind]: [] }));
    }
    try {
      // Health readings travel only on this explicitly requested first Coach reply.
      // No raw measurements go in AsyncStorage check-in notes or follow-up history.
      const selectedWearable = !followUp.trim() ? peekWearableCoach() : null;
      if (selectedWearable) {
        const plus = await getVerifiedPlusStatus();
        if (!plus.active) throw new Error('PLUS could not be verified. No wearable readings were sent.');
      }
      const writtenUpdate = (kind === 'morning' ? morningNote : kind === 'midday' ? middayNote : eveningNote).trim();
      const requestNote = selectedWearable
        ? [note.trim().slice(0,1700),wearableCoachContext(selectedWearable)].join('\n\n') : note.trim();
      const candidates = (dueToday.length ? [...dueToday, ...goalData.filter(item => !dueToday.some(due => due.goal.id === item.goal.id))] : goalData)
        .slice(0, 6).map(({ goal, nextMove, activeStage, todaySchedule }) => ({
          id: goal.id,
          title: goal.title,
          milestone: activeStage ?? '',
          move: nextMove?.title ?? '',
          steps: Array.isArray(nextMove?.steps) ? nextMove.steps.slice(0, 5) : [],
          scheduledTimes: (todaySchedule?.times ?? []).map(clockLabel),
        }));
      if (insightOwnerRef.current !== insightOwnerAtStart || discoveryUserIdRef.current !== insightOwnerAtStart) return;
      const { data, error: coachError } = await supabase.functions.invoke('goal-coach', {
        body: {
          mode: 'checkin-coach', moment: kind, note: requestNote,
          reportedNote: kind === 'morning' ? morningNote : kind === 'midday' ? middayNote : eveningNote,
          dailyReportContext: freeReportCoachContext(freeDailyReport),
          wearableContext: selectedWearable ? wearableCoachContext(selectedWearable).split('\n').filter(line => !line.startsWith('Treat readings as estimates')).join('\n') : '',
          followUp: followUp.trim() || null,
          history: followUp ? checkinCoachTurns[kind].slice(-8) : [],
          energy: capacity ? energyLabels[capacity.level] : null,
          completedMovesToday: middayCompletedCount,
          activeGoals: candidates,
        },
      });
      if (insightOwnerRef.current !== insightOwnerAtStart || insightDayAtStart !== localDayKey()) return;
      if (coachError || data?.error) throw new Error((await coachAllowanceMessage(coachError)) || data?.error || coachError?.message || 'Coach is unavailable.');
      if (typeof data?.reply !== 'string' || !data.reply.trim()) throw new Error('Coach could not prepare a useful reply.');
      const response: CheckinCoachResult = {
        reply: data.reply.trim(),
        suggestion: typeof data.suggestion === 'string' ? data.suggestion : '',
        draftSteps: Array.isArray(data.draftSteps) ? data.draftSteps.filter((step: unknown): step is string => typeof step === 'string').slice(0, 4) : [],
        action: data.action?.type === 'OPEN_MOVE' || data.action?.type === 'OPEN_GOALS'
          ? { type: data.action.type, goalId: typeof data.action.goalId === 'string' ? data.action.goalId : null }
          : { type: 'NONE', goalId: null },
      };
      setCheckinCoachResult(prev => ({ ...prev, [kind]: response }));
      if (insightOwnerAtStart && insightOwnerAtStart === insightOwnerRef.current && insightDayAtStart === localDayKey()) {
        setInsightEntries(prev=>({...prev,[kind]:{owner:insightOwnerAtStart,day:insightDayAtStart,kind,note:note.trim(),reply:response.reply}}));
      }
      if (selectedWearable) {
        clearWearableCoach(); setWearablePending(null);
        setWearableUsed(prev=>({...prev,[kind]:true}));
      }
      const turns: CheckinCoachTurn[] = followUp.trim()
        ? [...checkinCoachTurns[kind], { role: 'user' as const, text: followUp.trim() }, { role: 'coach' as const, text: response.reply }].slice(-10)
        : [{ role: 'user' as const, text: writtenUpdate || 'Check-in without a written update' }, { role: 'coach' as const, text: response.reply }];
      setCheckinCoachTurns(prev => ({ ...prev, [kind]: turns }));
      setCheckinFollowUp(prev => ({ ...prev, [kind]: '' }));
      const userId = insightOwnerAtStart;
      if (userId && insightOwnerRef.current === userId && insightDayAtStart === localDayKey()) void AsyncStorage.setItem(`goaldin-${kind}-coach-${userId}-${insightDayAtStart}`,
        JSON.stringify({ note: note.trim(), result: response, turns })).catch(() => {});
    } catch (error: any) {
      if (insightOwnerRef.current !== insightOwnerAtStart || insightDayAtStart !== localDayKey()) return;
      setCheckinCoachError(prev => ({ ...prev, [kind]: error?.message || 'Coach is unavailable. Your update is still saved. Try again.' }));
    } finally {
      setCheckinCoachBusy(null);
    }
  };

  const confirmCheckinSaved = async (kind: CheckinKind, userId: string, day: string) => {
    const savedAt = new Date().toISOString();
    // Receipt is auxiliary; a receipt failure does not undo an already saved note.
    await AsyncStorage.setItem(`goaldin-checkin-receipt-${kind}-${userId}-${day}`, savedAt).catch(() => {});
    setSavedCheckinTimes(prev => ({...prev,[kind]:savedAt}));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const saveMorningNote = async (askCoach = false) => {
    if (morningSaving || checkinCoachBusy) return;
    setMorningSaving(true);
    try {
      const saveDay = localDayKey();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in first.');
      const note = morningNote.trim();
      if (!isValidRecoveryScore(freeDailyReport.recoveryScore)) { Alert.alert('Check recovery score', 'Use a number from 0 to 100, or leave it blank.'); return; }
      await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, saveDay), JSON.stringify(freeDailyReport));
      const coachNote = composeDailyCoachNote(note, freeDailyReport);
      const key = `goaldin-morning-${user.id}-${saveDay}`;
      if (note) await AsyncStorage.setItem(key, note);
      else await AsyncStorage.removeItem(key);
      setMorningSaved(true);
      await confirmCheckinSaved('morning', user.id, saveDay);
      if (askCoach && coachNote) await askCheckinCoach('morning', coachNote);
    } catch {
      Alert.alert('Not saved', 'Could not save your morning note on this device.');
    } finally { setMorningSaving(false); }
  };

  const saveMiddayNote = async (askCoach = false) => {
    if (middaySaving || checkinCoachBusy) return;
    setMiddaySaving(true);
    try {
      const saveDay = localDayKey();
      const {data:{user}} = await supabase.auth.getUser();
      if (!user) throw new Error('Not signed in');
      const key = `goaldin-midday-${user.id}-${saveDay}`;
      const note = middayNote.trim();
      if (!isValidRecoveryScore(freeDailyReport.recoveryScore)) { Alert.alert('Check recovery score', 'Use a number from 0 to 100, or leave it blank.'); return; }
      await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, saveDay), JSON.stringify(freeDailyReport));
      const coachNote = composeDailyCoachNote(note, freeDailyReport, 'midday');
      if (note) await AsyncStorage.setItem(key, note);
      else await AsyncStorage.removeItem(key);
      setMiddaySaved(true);
      await confirmCheckinSaved('midday', user.id, saveDay);
      if (askCoach && coachNote) await askCheckinCoach('midday', coachNote);
      // No cloud reflection upload, Circle sharing, or action completion.
    } catch {
      Alert.alert('Update not saved', 'We could not save your midday note on this device. Please try again.');
    } finally { setMiddaySaving(false); }
  };

  const saveEveningNote = async (askCoach = false) => {
    if (eveningSaving || checkinCoachBusy) return;
    setEveningSaving(true);
    try {
      const saveDay = localDayKey();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in to save your reflection.');
      const note = eveningNote.trim();
      if (!isValidRecoveryScore(freeDailyReport.recoveryScore)) {
        Alert.alert('Check recovery score', 'Use a number from 0 to 100, or leave it blank.');
        return;
      }
      await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, saveDay), JSON.stringify(freeDailyReport));
      const coachNote = composeDailyCoachNote(note, freeDailyReport, 'evening');
      await AsyncStorage.setItem(`goaldin-evening-${user.id}-${saveDay}`, note);
      if (eveningFeeling) await AsyncStorage.setItem(`goaldin-evening-feeling-${user.id}-${saveDay}`, eveningFeeling);
      else await AsyncStorage.removeItem(`goaldin-evening-feeling-${user.id}-${saveDay}`);
      setEveningSaved(true);
      await confirmCheckinSaved('evening', user.id, saveDay);
      const cloudSave = await supabase.from('evening_reflections').upsert({
        user_id: user.id, reflection_date: saveDay, note,
        feeling: eveningFeeling, coach_opt_in: reflectionCoachOptIn,
      }, { onConflict: 'user_id,reflection_date' });
      if (cloudSave.error) {
        Alert.alert('Saved on this device', 'Your reflection is saved locally, but account sync is unavailable. You may still ask Coach for a one-time response.');
      }
      if (askCoach && coachNote) await askCheckinCoach('evening', coachNote);
      // Leave the receipt visible; user can close when ready.
    } catch {
      Alert.alert('Not saved', 'Could not save your reflection on this device.');
    } finally { setEveningSaving(false); }
  };

  const clearCheckinCoach = (kind: CheckinKind) => {
    setInsightEntries(prev=>({...prev,[kind]:undefined}));
    setCheckinCoachResult(prev => ({ ...prev, [kind]: null }));
    setCheckinCoachError(prev => ({ ...prev, [kind]: null }));
    setCheckinCoachTurns(prev => ({ ...prev, [kind]: [] }));
    setCheckinFollowUp(prev => ({ ...prev, [kind]: '' }));
  };
  const wearableCoachSelection = wearablePending ? <View style={{backgroundColor:'#1E1A13',borderColor:'#8C6A30',borderWidth:1,borderRadius:12,padding:12,marginTop:10,gap:6}}>
    <Text style={{color:GOLD_BRIGHT,fontWeight:'900',fontSize:11}}>♛ PLUS · SELECTED WEARABLE READINGS</Text>
    {wearablePending.readings.map(r=><Text key={r.id} style={{color:'#F3E5CD',fontSize:12}}>{r.label}: {r.value} · {r.source} · {r.recordedAt || 'time unknown'}</Text>)}
    <Text style={{color:'#CDBE9F',fontSize:11,lineHeight:17}}>These stay on this device until you tap ASK COACH. The selected readings and your relevant goal details are then sent for one response. No automatic sharing, no invented recovery score, no changes without your approval.</Text>
    <Pressable accessibilityRole="button" onPress={()=>{clearWearableCoach();setWearablePending(null);}} style={{padding:6,alignSelf:'flex-start'}}><Text style={{color:GOLD_BRIGHT,fontSize:11,fontWeight:'800'}}>DON'T SHARE THESE READINGS</Text></Pressable>
  </View> : null;
  const checkinCoachCard = (kind: CheckinKind) => {
    const result = checkinCoachResult[kind];
    const busy = checkinCoachBusy === kind;
    const err = checkinCoachError[kind];
    const turns = checkinCoachTurns[kind];
    const earlierTurns = turns.length > 2 ? turns.slice(1, -1) : [];
    const currentNote = kind === 'morning' ? composeDailyCoachNote(morningNote, freeDailyReport)
      : kind === 'midday' ? composeDailyCoachNote(middayNote, freeDailyReport, 'midday')
      : composeDailyCoachNote(eveningNote, freeDailyReport, 'evening');
    if (!busy && !result && !err) return null;
    // Only a clear user-authored request can directly prepare a template. Never parse Coach prose as executable instructions.
    const lastUserText=turns.length>2?(turns.filter(t=>t.role==='user').slice(-1)[0]?.text||''):(kind==='morning'?morningNote:kind==='midday'?middayNote:eveningNote);
    const quickMatch=quickIntent(lastUserText);
    const directWorkout=quickMatch?buildQuickWorkout(quickMatch.kind,quickMatch.minutes):null;
    const matchingGoalId = result?.action.type === 'OPEN_MOVE' ? result.action.goalId : null;
    const matched = matchingGoalId
      ? goalData.find(item => item.goal.id === matchingGoalId && !!item.nextMove) : null;
    return <View style={{ backgroundColor: '#221B11', borderWidth: 1, borderColor: '#A78141', borderRadius: 14, marginTop: 12, padding: 13 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 }}>
        <Ionicons name="sparkles-outline" color={GOLD_BRIGHT} size={18}/>
        <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', fontSize: 11, letterSpacing: 0.6 }}>YOUR COACH · RIGHT NOW</Text>
      </View>
      {busy ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
        <ActivityIndicator color={GOLD_BRIGHT}/>
        <Text style={{ color: '#E6D6B9', flex: 1, fontSize: 12 }}>Listening to your update…</Text>
      </View> : null}
      {err ? <>
        <Text style={{ color: '#EAD0A0', lineHeight: 19, fontSize: 12 }}>Your note is saved. Coach could not respond: {err}</Text>
        <Pressable accessibilityRole="button" onPress={() => void (kind === 'morning' ? saveMorningNote(true) : kind === 'midday' ? saveMiddayNote(true) : saveEveningNote(true))}
          style={n.checkinSecondaryButton}><Text style={n.checkinSecondaryText}>TRY COACH AGAIN</Text></Pressable>
      </> : null}
      {result ? <> 
        {wearableUsed[kind] ? <View style={{marginTop:8,gap:6}}>
          <Text style={{color:'#CAB68D',fontSize:11,fontWeight:'700'}}>MORE ABOUT RECOVERY · RESEARCH SOURCES</Text>
          {([
            ['Sleep guidance · CDC','https://www.cdc.gov/sleep/about/'],
            ['Nutrition and training · ACSM','https://pubmed.ncbi.nlm.nih.gov/26891166/'],
            ['Hydration for active people · NATA','https://pmc.ncbi.nlm.nih.gov/articles/PMC5634236/'],
          ] as const).map(([label,url])=><Pressable key={url} accessibilityRole="link" onPress={()=>void Linking.openURL(url)}>
            <Text style={{color:GOLD_BRIGHT,fontSize:11,paddingVertical:4}}>{label} ↗</Text>
          </Pressable>)}
          <Text style={{color:'#AFA390',fontSize:10}}>General research background, not proof that one wearable score determines readiness.</Text>
        </View> : null}
        {earlierTurns.map((turn, index) => <View key={`${kind}-history-${index}`} style={{
          backgroundColor: turn.role === 'user' ? '#382A19' : '#211F1B',
          borderRadius: 9, padding: 9, marginBottom: 8,
        }}>
          <Text style={{ color: turn.role === 'user' ? GOLD_BRIGHT : '#D9CBB7', fontSize: 10, fontWeight: '900', marginBottom: 3 }}>{turn.role === 'user' ? 'YOU' : 'COACH'}</Text>
          <Text style={{ color: '#EEE0CB', fontSize: 12, lineHeight: 18 }}>{turn.text}</Text>
        </View>)}
        <Text style={{ color: '#FFF3DC', fontSize: 13, lineHeight: 20 }}>{result.reply}</Text>
        {result.suggestion ? <Text style={{ color: GOLD_BRIGHT, fontWeight: '700', fontSize: 12, lineHeight: 18, marginTop: 11 }}>{result.suggestion}</Text> : null}
        {result.draftSteps.length ? <View style={{ marginTop: 10, padding: 10, backgroundColor: '#302619', borderRadius: 9 }}>
          <Text style={{ color: '#D8BB80', fontSize: 10, fontWeight: '900', marginBottom: 5 }}>OPTION TO REVIEW · NOT SAVED TO YOUR PATH</Text>
          {result.draftSteps.map((step, i) => <Text key={`${kind}-draft-${i}`} style={{ color: '#F1E5D0', fontSize: 12, lineHeight: 18, marginTop: 4 }}>• {step}</Text>)}
        </View> : null}
        {matched ? <Pressable accessibilityRole="button" onPress={() => {
          setMorningOpen(false); setMiddayOpen(false); setEveningOpen(false);
          void openReadyMove(matched.goal, matched.nextMove);
        }} style={n.checkinPrimaryButton}><Text style={n.checkinPrimaryText}>OPEN MY CURRENT MOVE →</Text></Pressable> : null}
        {result.action.type === 'OPEN_GOALS' ? <Pressable accessibilityRole="button" onPress={() => {
          setMorningOpen(false); setMiddayOpen(false); setEveningOpen(false); setShowGoalPicker(true);
        }} style={n.checkinPrimaryButton}><Text style={n.checkinPrimaryText}>VIEW MY GOALS →</Text></Pressable> : null}
        {directWorkout ? <Pressable accessibilityRole="button" onPress={()=>{setMorningOpen(false);setMiddayOpen(false);setEveningOpen(false);router.push({pathname:'/workout-live',params:{quickWorkout:encodeWorkout(directWorkout)}} as any);}} style={n.checkinSecondaryButton}><Text style={n.checkinSecondaryText}>REVIEW MY WORKOUT →</Text></Pressable> : null}
        <View style={{ marginTop: 16, gap: 8 }}>
          <Text style={{ color: GOLD_BRIGHT, fontSize: 11, fontWeight: '900' }}>KEEP TALKING WITH YOUR COACH</Text>
          <TextInput accessibilityLabel="Follow up with Coach"
            placeholder="What would you like help with right now?" placeholderTextColor="#A69883"
            value={checkinFollowUp[kind]}
            onChangeText={value => setCheckinFollowUp(prev => ({ ...prev, [kind]: value }))}
            multiline maxLength={600} editable={!checkinCoachBusy}
            style={[n.middayNoteInput, { minHeight: 55, fontSize: 13 }]} />
          <Pressable accessibilityRole="button"
            disabled={!!checkinCoachBusy || !checkinFollowUp[kind].trim()}
            onPress={() => void askCheckinCoach(kind, currentNote, checkinFollowUp[kind])}
            style={[n.checkinPrimaryButton, (!checkinFollowUp[kind].trim() || !!checkinCoachBusy) && { opacity: 0.5 }]}>
            <Text style={n.checkinPrimaryText}>SEND FOLLOW-UP →</Text>
          </Pressable>
        </View>
        <Text style={{ color: '#AEA087', fontSize: 10, lineHeight: 15, marginTop: 10 }}>Suggestions are optional. No Move, timer, schedule, or goal has been changed.</Text>
      </> : null}
    </View>;
  };
  function openCurrentCheckin() {
    if (dayPhase === 'morning') setMorningOpen(true);
    else if (dayPhase === 'day') setMiddayOpen(true);
    else setEveningOpen(true);
  }
  // No new API request, raw health measurement or inferred readiness score.
  const todayInsight = chooseTodayInsight(insightEntries, insightOwner, localDayKey(clockNow),
    dayPhase==='day'?'midday':dayPhase, {
      morning:composeDailyCoachNote(morningNote,freeDailyReport),
      midday:composeDailyCoachNote(middayNote,freeDailyReport,'midday'),
      evening:composeDailyCoachNote(eveningNote,freeDailyReport,'evening'),
    });
  const checkinPacePicker = (
    <View style={n.checkinPaceBlock}>
      <Text style={n.checkinPaceTitle}>HOW MUCH ENERGY DO YOU HAVE RIGHT NOW?</Text>
      <View style={n.checkinPaceChoices}>
        {([['high','HIGH'], ['medium','OKAY'], ['low','LOW']] as const).map(([level,label]) => (
          <Pressable key={level} accessibilityRole="button" accessibilityState={{ selected: capacity?.level === level }}
            onPress={() => void chooseCapacity(level)}
            style={[n.checkinPaceChip, capacity?.level === level && n.checkinPaceChipActive]}>
            <Text style={[n.checkinPaceChipText, capacity?.level === level && n.checkinPaceChipTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={n.checkinPaceHelp}>Optional. This helps Coach tailor suggestions when you ask. It never changes your schedule or marks work complete.</Text>
    </View>
  );

  return (
    <View style={s.page}>
      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load({ silent: true });
            }}
            tintColor={GOLD}
            colors={[GOLD]}
          />
        }
      >
        {/* BRAND */}
        <View style={s.brandRow}>
          <View style={s.brandLeft}>
            <Image
              source={require('../assets/images/goaldin-crown.png')}
              style={s.brandCrown}
              resizeMode="contain"
            />

            <Text style={s.brand}>GOAL'D IN</Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="YOU, open your profile"
            style={({ pressed }) => [
              s.profileButton,
              pressed && s.pressed,
            ]}
            onPress={() => router.push('/you')}
          >
            <View style={s.profileIconCircle}>
              <Ionicons name="person-outline" size={15} color={GOLD_BRIGHT} />
            </View>
            <Text style={s.profileText}>YOU</Text>
          </Pressable>
        </View>

        {/* GOALDIN_V52_TODAY_VISUAL — the original two entry points stay above the fold. */}
        <Text accessibilityRole="header" style={n.v52Motto}>TODAY IS FULL OF OPPORTUNITY</Text>
        <View style={n.v52GoalActions}>
          <View style={n.homeGoalsHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="GOAL IT, create a goal"
              onPress={() => {playGoalItFeedback();router.push('/goal-it');}}
              style={({pressed}) => [n.homeGoalsPill, pressed && s.pressed]}>
              <Image source={require('../assets/images/goaldin-goal-it-pill.png')}
                style={n.homeGoalsPillArt} resizeMode="stretch" accessible={false}/>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open My Goals, ${goalData.length} active`}
              onPress={() => setShowGoalPicker(true)} style={({pressed}) => [n.homeGoalsPill, pressed && s.pressed]}>
              <Image source={require('../assets/images/goaldin-my-goals-pill.png')}
                style={n.homeGoalsPillArt} resizeMode="stretch" accessible={false}/>
            </Pressable>
          </View>
        </View>

        {/* Show only the check-in relevant to the time of day. All three notes and
            their reminder/Coach features remain accessible through the existing flows. */}
        <View style={[n.homeCheckinCard,!checkinSaved && n.homeCheckinReady]}>
          <Image source={checkinScene} resizeMode="cover" style={n.homeCheckinScene} accessible={false}/>
          <View pointerEvents="none" style={[n.homeCheckinShade,
            dayPhase === 'evening' ? n.homeCheckinShadeEvening :
            dayPhase === 'day' ? n.homeCheckinShadeMidday : n.homeCheckinShadeMorning]} />
          <View pointerEvents="none" style={n.homeCheckinGoldEdge}/>
          <Pressable accessibilityRole="button"
            accessibilityLabel={`${checkinMomentLabel}. ${checkinHeading}. Open check-in.`}
            onPress={openCurrentCheckin} style={({pressed}) => [n.homeCheckinMain, pressed && s.pressed]}>
            <View style={{flex:1,minWidth:0}}>
              <View style={n.homeCheckinLabelRow}>
                <View style={n.homeCheckinMomentIcon}>
                  <Ionicons name={checkinMomentIcon} size={15} color="#FFE3A2"/>
                </View>
                <Text style={n.homeDailyEyebrow}>{checkinMomentLabel}</Text>
                {checkinSaved ? <View style={n.homeCheckinSaved}>
                  <Ionicons name="checkmark" size={11} color="#FFE3A2"/>
                  <Text style={n.homeCheckinSavedText}>SAVED{savedCheckinTimes[dayPhase === 'day' ? 'midday' : dayPhase] ? ` · ${new Date(savedCheckinTimes[dayPhase === 'day' ? 'midday' : dayPhase]!).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}` : ''}</Text>
                </View> : null}
              </View>
              <Text style={n.homeDailyTitle} numberOfLines={2}>{checkinHeading}</Text>
              <Text style={n.homeDailyHint} numberOfLines={2}>{checkinSubtext}</Text>
            </View>
            <View style={[n.homeCheckinArrow,!checkinSaved && n.homeCheckinArrowReady]}>
              <Ionicons name={checkinSaved ? "checkmark" : "arrow-forward"} size={22} color="#231704"/>
            </View>
          </Pressable>
          <View style={n.homeCheckinUtilities}>
            <Pressable accessibilityRole="button" accessibilityLabel="Change your energy"
              onPress={showCapacityPrompt} style={n.homeDailyEnergy}>
              <Ionicons name="flash-outline" size={14} color={GOLD_BRIGHT}/>
              <Text style={n.homeDailyEnergyText}>ENERGY · {capacity ? energyLabels[capacity.level] : 'SET'}</Text>
              <Ionicons name="chevron-down" size={12} color={GOLD_BRIGHT}/>
            </Pressable>
            <View style={n.homeCheckinUtilityRight}>
              <Text style={n.homeCheckinInvitation}>{checkinSaved ? "VIEW CHECK-IN" : "OPEN CHECK-IN"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Set check-in reminders"
                onPress={() => setReminderOpen(true)} hitSlop={8} style={n.homeDailyReminder}>
                <Ionicons name="notifications-outline" size={19} color={GOLD_BRIGHT}/>
              </Pressable>
            </View>
          </View>
        </View>
        <View style={n.v52InsightRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Review check-in and Coach response" onPress={openCurrentCheckin} style={n.v52InsightButton}>
            <Ionicons name="sparkles-outline" size={18} color={GOLD_BRIGHT}/>
            <View style={{flex:1,minWidth:0}}><Text style={n.v52SmallTitle}>YOUR COACH</Text><Text style={n.v52SmallCopy}>{checkinSaved ? 'Review your check-in' : 'Tell Coach how you feel'}</Text></View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Review wearable readings" onPress={()=>router.push('/health-data' as any)} style={n.v52InsightButton}>
            <Ionicons name="watch-outline" size={19} color={GOLD_BRIGHT}/>
            <View style={{flex:1,minWidth:0}}><Text style={n.v52SmallTitle}>WEARABLES</Text><Text style={n.v52SmallCopy}>{wearablePending ? 'Review selected readings' : 'Review health data'}</Text></View>
          </Pressable>
        </View>
        {todayInsight && <Pressable accessibilityRole="button" accessibilityLabel={`Read full ${todayInsight.kind} check-in`} onPress={()=>{setMorningOpen(todayInsight.kind==='morning');setMiddayOpen(todayInsight.kind==='midday');setEveningOpen(todayInsight.kind==='evening');}} style={n.v52PrivateInsight}>
          <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Ionicons name="lock-closed-outline" size={13} color={GOLD_BRIGHT}/><Text style={n.v52SmallTitle}>TODAY’S INSIGHT · {todayInsight.kind.toUpperCase()}</Text></View>
          <Text numberOfLines={3} style={n.v52InsightCopy}>{todayInsight.reply}</Text>
          <Text style={n.v52Link}>READ FULL CHECK-IN →</Text>
        </Pressable>}
        {/* Optional access to any check-in; only one full check-in is displayed at a time. */}
        <View style={{ marginHorizontal: 18, marginBottom: 8 }}>
          <Pressable accessibilityRole="button" accessibilityState={{expanded: showAlternateCheckins}}
            onPress={() => setShowAlternateCheckins(open => !open)}
            style={{ alignSelf: 'flex-end', minHeight: 32, paddingHorizontal: 5, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ color: '#C8B891', fontSize: 10, fontWeight: '800' }}>OTHER CHECK-INS</Text>
            <Ionicons name={showAlternateCheckins ? 'chevron-up' : 'chevron-down'} size={14} color={GOLD_BRIGHT}/>
          </Pressable>
          {showAlternateCheckins ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 7 }}>
            {CHECKINS.map(kind => <Pressable key={kind} accessibilityRole="button"
              accessibilityLabel={`Open ${kind} check-in with Coach`}
              onPress={() => {
                setShowAlternateCheckins(false);
                setMorningOpen(kind === 'morning'); setMiddayOpen(kind === 'midday'); setEveningOpen(kind === 'evening');
              }}
              style={{ borderColor: '#7B6338', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#211C16' }}>
              <Text style={{ color: '#F4D68D', fontSize: 11, fontWeight: '800' }}>{kind.toUpperCase()}</Text>
            </Pressable>)}
          </View> : null}
        </View>
        {discoveryError ? <Text style={[n.discoveryError,{marginHorizontal:22,marginTop:7}]}>{discoveryError}</Text> : null}

        {/* V52: put the real Current Move first, with a direct workspace shortcut. */}
        <View style={n.v52MoveSection}>
          {(dueToday[0] || suggestedMove) ? (() => {
            const item = dueToday[0] || suggestedMove!;
            const art = goalArtwork(item.goal.title);
            return <Pressable accessibilityRole="button" accessibilityLabel={`Open Current Move, ${item.nextMove?.title || item.goal.title}`}
              onPress={() => void openReadyMove(item.goal,item.nextMove)} style={({pressed})=>[n.v52VisualCard,pressed&&s.pressed]}>
              <View style={n.v52VisualCopy}>
                <Text style={n.homeCurrentMoveEyebrow}>{dueToday.length ? 'YOUR CURRENT MOVE' : 'READY WHEN YOU ARE · OPTIONAL'}</Text>
                <Text numberOfLines={1} style={n.homeCurrentMoveGoal}>{item.goal.title}</Text>
                <Text numberOfLines={2} style={n.homeCurrentMoveTitle}>{item.nextMove?.title || 'Open this Path'}</Text>
                <View style={n.v52ActionPill}><Ionicons name="play" size={13} color="#18140C"/><Text style={n.v52ActionText}>OPEN MOVE</Text></View>
              </View>
              {art ? <Image source={art} resizeMode="cover" accessible={false} style={n.v52CardPhoto}/> : <View style={n.v52IconArt}><Ionicons name={goalIcon(item.goal.title)} size={38} color={GOLD_BRIGHT}/></View>}
            </Pressable>;
          })() : <Pressable accessibilityRole="button" onPress={()=>router.push('/goal-it')} style={n.v52VisualCard}><View style={n.v52VisualCopy}><Text style={n.homeCurrentMoveEyebrow}>YOUR DAY, YOUR WAY</Text><Text style={n.v52CardTitle}>What would you like to do?</Text><Text style={n.v52CardBody}>Start something now or plan a goal.</Text><Text style={n.v52Link}>GOAL IT →</Text></View><View style={n.v52IconArt}><Ionicons name="flag-outline" size={36} color={GOLD_BRIGHT}/></View></Pressable>}
          {!!dueToday.length && <Pressable accessibilityRole="button"
            onPress={() => setShowTodayPlanDetails(v => !v)} style={n.homeAllTodayLink}>
            <Text style={n.homeAllTodayText}>{showTodayPlanDetails ? 'HIDE TODAY’S PLANS' : `VIEW TODAY’S PLANS · ${dueToday.length}`}</Text>
            <Ionicons name={showTodayPlanDetails ? 'chevron-up' : 'chevron-down'} size={15} color={GOLD_BRIGHT}/>
          </Pressable>}
        </View>
        {showTodayPlanDetails && (<>
        <View style={n.sectionRow}>
          <View>
            <Text style={n.sectionEyebrow}>YOUR TODAY PLANS</Text>
            <Text style={n.sectionSub}>{dayPhase === 'evening' ? 'What is still open? Your Path is here when you need it.' : dueToday.length ? `${dueToday.length} to focus on today` : 'A little progress is always possible.'}</Text>
          </View>
          <Ionicons name="sunny-outline" size={22} color={GOLD_BRIGHT} />
        </View>
        {dueToday.length === 0 && suggestedMove ? (
          <View style={n.focusCard}>
            {goalArtwork(suggestedMove.goal.title) ? <Image source={goalArtwork(suggestedMove.goal.title)!} resizeMode="cover" style={n.focusArtwork} /> : <View style={[n.focusArtwork,{alignItems:'center',justifyContent:'center',backgroundColor:'#252015'}]}><Ionicons name={goalIcon(suggestedMove.goal.title)} size={58} color={GOLD_BRIGHT}/></View>}
            <Text style={n.focusKicker}>READY WHEN YOU ARE · NOT SCHEDULED</Text>
            <Text style={n.focusGoal}>{suggestedMove.goal.title}</Text>
            <Text style={n.focusAction}>{suggestedMove.nextMove?.title}</Text>
            <Pressable accessibilityRole="button" style={n.focusButton}
              onPress={() => void openReadyMove(suggestedMove.goal, suggestedMove.nextMove)}>
              <Text style={n.focusButtonText}>CONTINUE THIS PATH  →</Text>
            </Pressable>
            <Text style={n.focusStage}>An invitation, not another commitment for today.</Text>
          </View>
        ) : dueToday.length === 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setShowGoalPicker(true)} style={n.compactEmpty}>
            <Text style={n.quietBody}>Nothing scheduled. Your day is yours.</Text>
            <Text style={n.quietLinkText}>EXPLORE MY GOALS  →</Text>
          </Pressable>
        ) : dueToday.map(({ goal, nextMove, activeStage, todaySchedule, chosen, workout }) => (
          <View key={goal.id} style={n.focusCard}>
            {goalArtwork(goal.title) ? <Image source={goalArtwork(goal.title)!} resizeMode="cover" style={n.focusArtwork} /> : <View style={[n.focusArtwork,{alignItems:'center',justifyContent:'center',backgroundColor:'#252015'}]}><Ionicons name={goalIcon(goal.title)} size={58} color={GOLD_BRIGHT}/></View>}
            <View style={n.focusTop}>
              <View style={n.purposeIcon}><Ionicons name={goalIcon(goal.title)} size={23} color={GOLD_BRIGHT} /></View>
              <View style={{flex:1}}>
                <Text style={n.focusKicker}>{todaySchedule ? 'SCHEDULED FOR TODAY' : 'CHOSEN FOR TODAY'}</Text>
                <Text style={n.focusGoal} numberOfLines={2}>{goal.title}</Text>
              </View>
              {todaySchedule ? <Text style={n.focusTime}>{todaySchedule.times.map(clockLabel).join(' · ')}</Text> : null}
            </View>
            <Text style={n.focusAction}>{nextMove?.title ?? 'Open your Path and find your Current Move'}</Text>
            {activeStage ? <Text style={n.focusStage}>Current milestone · {activeStage}</Text> : null}
            {workout ? <Text style={n.focusStage}>{Math.round(workout.totalSeconds / 60)} min guided timer ready · heart rate optional</Text> : null}
            <Pressable accessibilityRole="button" style={n.focusButton} onPress={() => void openReadyMove(goal, nextMove)}>
              <Text style={n.focusButtonText}>{nextMove?.milestone_id ? (workout ? 'START MY WORKOUT' : 'CONTINUE MY MOVE') : 'OPEN MY PATH'}  →</Text>
            </Pressable>
            <View style={n.focusLinks}>
              <Pressable onPress={() => router.push(`/goal/${goal.id}`)}><Text style={n.linkText}>VIEW PATH ↗</Text></Pressable>
              {chosen && !todaySchedule ? <Pressable onPress={() => void chooseForToday(goal.id, false)}><Text style={n.mutedLink}>REMOVE FROM TODAY</Text></Pressable> : null}
            </View>
          </View>
        ))}


        </>)}

        {/* One intentional Discovery reveal; nearby is a browse doorway, not an automatic search. */}
        <View style={n.v52Opportunity}>
          <View style={n.v52VisualCardInner}>
            <View style={n.v52VisualCopy}>
              <Text style={n.homeCurrentMoveEyebrow}>DISCOVERY</Text>
              <Text style={n.v52CardTitle}>Right outside your door</Text>
              <Text style={n.v52CardBody}>Explore a new possibility, alone or with a friend.</Text>
            </View>
            <Image source={require('../assets/images/discovery-adventure.jpg')} resizeMode="cover" accessible={false} style={n.v52CardPhoto}/>
          </View>
          <View style={n.v52CardActions}>
            <Animated.View style={{flex:1,transform:[{scale:discoveryPulse}]}}>
              <Pressable accessibilityRole="button" accessibilityLabel="Reveal your Coach Discovery" disabled={discoveryBusy} onPress={openMysteryDiscovery} style={[n.v52Primary,discoveryBusy&&{opacity:.6}]}>
                {discoveryBusy ? <ActivityIndicator size="small" color="#18140C"/> : <><Ionicons name="sparkles" size={15} color="#18140C"/><Text style={n.v52ActionText}>{!dailyIdea&&discoveryDecision==='explore'&&featuredIdea?'EXPLORE IDEA':'REVEAL IDEA'}</Text></>}
                {!!dailyIdea && <Animated.View pointerEvents="none" style={[n.homeRevealGlow,{opacity:discoveryGlow}]}/>}
              </Pressable>
            </Animated.View>
            <Pressable accessibilityRole="button" accessibilityLabel="Explore nearby places and invite a friend" onPress={()=>router.push({pathname:'/discover',params:{nearby:'1',title:'Explore a nearby trail',body:'Find somewhere new to enjoy the outdoors.',detail:'Look for a park, walking trail or nature area that fits your time and ability. Check access and conditions before going.',kind:'adventure'}})} style={n.v52Secondary}>
              <Ionicons name="location-outline" size={16} color={GOLD_BRIGHT}/><Text style={n.v52SecondaryText}>FIND NEARBY</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" onPress={()=>router.push('/discover')} style={[n.v52Secondary,{marginTop:8,minHeight:44}]}><Ionicons name="compass-outline" size={17} color={GOLD_BRIGHT}/><Text style={n.v52SecondaryText}>EXPLORE MORE POSSIBILITIES</Text></Pressable>
          <Text style={n.v52Footnote}>Illustrative scenery · actual places are found when you search.</Text>
        </View>
        {/* A real, saved next meal at a glance. Never pretend a sample meal was planned. */}
        <View style={n.nextMealStrip}>
          <View style={n.v52MealRow}>
          {mealPreview?.title || mealPreview?.allDone ? <View style={n.v52IconArt}><Ionicons name="restaurant-outline" size={34} color={GOLD_BRIGHT}/></View> : <Image source={require('../assets/images/today-meal-inspiration.jpg')} resizeMode="cover" accessible={false} style={n.v52MealPhoto}/>}
          <Pressable accessibilityRole="button" accessibilityLabel="View next meal details"
            onPress={openMealPlan} style={n.nextMealTextArea}>
            <Text style={n.nextMealEyebrow} numberOfLines={1}>
              {mealPreview?.title
                ? `${mealPreview.late ? 'UP NEXT · CHECK SCHEDULE' : 'NEXT MEAL'}${mealPreview.time ? `  ·  ${fmt12(mealPreview.time)}` : ''}`
                : 'MEAL PLAN · YOUR WAY'}
            </Text>
            <Text style={n.nextMealTitle} numberOfLines={2}>
              {mealPreview?.title || (mealPreview?.allDone ? 'Today’s meals are complete' : 'Make something delicious')}
            </Text>
            {mealPreview?.needsReview ? (
              <Text style={n.nextMealMeta} numberOfLines={1}>Recipe changed · nutrition / prep needs review</Text>
            ) : mealPreview?.protein != null && mealPreview?.calories != null ? (
              <Text style={n.nextMealMeta} numberOfLines={1}>{Math.round(mealPreview.protein * 10) / 10}g protein · ~{Math.round(mealPreview.calories).toLocaleString()} cal</Text>
            ) : !mealPreview?.title && !mealPreview?.allDone ? <Text style={n.nextMealMeta}>Meal inspiration · plan what fits your day</Text> : null}
          </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Open Meal Plan"
            onPress={openMealPlan} style={({pressed}) => [n.v52MealAction,pressed&&s.pressed]}>
            <Text style={n.nextMealOpenText}>OPEN MEAL PLANNER</Text>
            <Ionicons name="chevron-forward" size={14} color={GOLD_BRIGHT}/>
          </Pressable>
        </View>

        {/* Compact Circle doorway; the actual feed and permissions remain in V51 Circle. */}
        <Pressable accessibilityRole="button" accessibilityLabel={`Open your Circle of Strength, ${innerPeople.length} accepted people${unreadCircle ? `, ${unreadCircle} unread notifications` : ''}`} onPress={()=>router.push('/circle')} style={[n.v52Circle,unreadCircle>0&&{borderColor:'#D7AF59'}]}>
          <View style={{flex:1,minWidth:0}}>
            <Text style={n.homeCurrentMoveEyebrow}>YOUR CIRCLE</Text>
            <Text style={n.v52CardTitle}>{unreadCircle ? `${unreadCircle} new update${unreadCircle===1?'':'s'}` : 'Do life together'}</Text>
            <Text style={n.v52CardBody}>{innerPeople.length?'Support · share · invite':'Connect with people you trust'}</Text>
          </View>
          <View style={n.v52AvatarRow}>
            {portraitUri ? <Image source={{uri:portraitUri}} style={n.v52SelfPhoto} accessible={false}/> : <View style={n.v52SelfPhoto}><Ionicons name="person" color={GOLD_BRIGHT} size={18}/></View>}
            {innerPeople.slice(0,3).map(person=><View key={person.member_id} style={n.v52FriendPhoto}><CircleAvatar memberId={person.member_id} name={person.display_name||'Friend'} size={28}/></View>)}
            <Ionicons name="chevron-forward" color={GOLD_BRIGHT} size={17}/>
          </View>
        </Pressable>
        {/* Existing practical tools are retained below the main opportunities. */}
        <View style={n.v52UtilityPanel}>
          <QuickErrands/>
          <Pressable accessibilityRole="button" onPress={()=>router.push('/quick-history' as any)} style={n.homeAllTodayLink}><Text style={n.homeAllTodayText}>{quickRecoveryDue?'HOW WAS YOUR RECOVERY?':'QUICK ACTIVITIES · RECOVERY'}</Text><Ionicons name="chevron-forward" size={15} color={GOLD_BRIGHT}/></Pressable>
        </View>
        <View style={{ marginHorizontal: 16, marginBottom: 12 }}>
          <WhatCanHelp contextKind="todo" allowQuickEntry compact />
        </View>
        {/* Earned Moments: one compact card, only when backed by confirmed work.
            No artificial currency, random prizes, punitive streaks, or fabricated praise. */}
        {(earnedMoment || chosenMemory) && (
          <View style={{marginHorizontal:24,marginTop:12,marginBottom:8,padding:15,
            backgroundColor:'#19160F',borderRadius:16,borderColor:earnedMoment?'#E9C46F':'#60502D',borderWidth:1,gap:9}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
              <Ionicons name={earnedMoment?'sparkles-outline':'ribbon-outline'} color={GOLD_BRIGHT} size={20}/>
              <Text style={{color:GOLD_BRIGHT,fontWeight:'900',letterSpacing:1,fontSize:11}}>
                {earnedMoment ? 'A GOLD MOMENT · EARNED' : 'LOOK HOW FAR YOU HAVE COME'}
              </Text>
              {earnedMoment && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss earned moment"
                onPress={() => setEarnedMoment(null)} style={{marginLeft:'auto',padding:4}}>
                <Ionicons name="close" size={18} color="#B7A98D"/>
              </Pressable>}
            </View>
            <Text style={{color:'#F7EDD6',fontSize:16,fontWeight:'800',lineHeight:22}}>
              {earnedMoment ? earnedMoment.title : chosenMemory?.title}
            </Text>
            <Text style={{color:'#C5BAA3',fontSize:12,lineHeight:18}}>
              {earnedMoment
                ? 'That Move is recorded in your Path. Your effort is real, and your history keeps it.'
                : chosenMemory
                  ? `${chosenMemory.kind === 'outcome' ? 'Outcome confirmed' : 'Move completed'} · ${new Date(chosenMemory.when).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}${lastSevenDaysMoves > 0 ? ` · ${lastSevenDaysMoves} completed Move${lastSevenDaysMoves === 1 ? '' : 's'} in your active Paths this past week` : ''}`
                  : ''}
            </Text>
            <View style={{flexDirection:'row',alignItems:'center',gap:16,flexWrap:'wrap'}}>
              <Pressable accessibilityRole="button" onPress={() => router.push(`/goal/${(earnedMoment?.goalId ?? chosenMemory?.goalId)!}`)}>
                <Text style={{color:GOLD_BRIGHT,fontWeight:'900',fontSize:12}}>SEE THIS PATH  →</Text>
              </Pressable>
              {!earnedMoment && memoryPool.length > 1 && (
                <Pressable accessibilityRole="button" onPress={() => setLookbackIndex(index => index + 1)}>
                  <Text style={{color:'#C9BEA7',fontWeight:'700',fontSize:11}}>ANOTHER REAL MOMENT  ↻</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        <EarnedMomentumCard/>

        <View style={n.bottomActions}>
          <View style={n.toolsPanel}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More tools"
              accessibilityState={{ expanded: showTodayTools }}
              style={({ pressed }) => [n.toolsHeader, pressed && s.pressed]}
              onPress={() => setShowTodayTools((open) => !open)}
            >
              <View style={n.toolsIconWrap}>
                <Ionicons name="grid-outline" size={19} color={GOLD_BRIGHT} />
              </View>
              <View style={n.toolsHeaderText}>
                <Text style={n.toolsTitle}>SMART TOOLS</Text>
                <Text style={n.toolsSubtitle}>Useful tools, one tap away</Text>
              </View>
              <Ionicons
                name={showTodayTools ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={GOLD_BRIGHT}
              />
            </Pressable>
            <View style={n.quickToolRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Open standalone Workout Live"
                onPress={() => router.push('/workout-live' as any)} style={n.quickToolButton}>
                <Ionicons name="pulse-outline" color={GOLD_BRIGHT} size={22}/>
                <Text style={n.quickToolLabel}>LIVE</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Open meal planning and food preparation"
                onPress={openMealPlan} style={n.quickToolButton}>
                <Ionicons name="restaurant-outline" color={GOLD_BRIGHT} size={22}/>
                <Text style={n.quickToolLabel}>FOOD</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Open Money Moves"
                onPress={() => router.push('/money-moves' as any)} style={n.quickToolButton}>
                <Ionicons name="wallet-outline" color={GOLD_BRIGHT} size={22}/>
                <Text style={n.quickToolLabel}>MONEY</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Open Health Data"
                onPress={() => router.push('/health-data' as any)} style={n.quickToolButton}>
                <Ionicons name="heart-outline" color={GOLD_BRIGHT} size={22}/>
                <Text style={n.quickToolLabel}>HEALTH</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Show all smart tools"
                accessibilityState={{expanded:showTodayTools}}
                onPress={() => setShowTodayTools(open => !open)} style={n.quickToolButton}>
                <Ionicons name="grid-outline" color={GOLD_BRIGHT} size={22}/>
                <Text style={n.quickToolLabel}>MORE</Text>
              </Pressable>
            </View>
            {showTodayTools && (
              <View style={n.toolsExpanded}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Heart-rate zones, connect a compatible Bluetooth monitor or preview zones"
                  style={({ pressed }) => [n.toolItem, pressed && s.pressed]}
                  onPress={() => router.push('/workout-live' as any)}
                >
                  <View style={n.toolItemIcon}>
                    <Ionicons name="pulse-outline" size={19} color={GOLD_BRIGHT} />
                  </View>
                  <View style={n.toolItemCopy}>
                    <Text style={n.toolItemTitle}>Workout Live</Text>
                    <Text style={n.toolItemDetail}>Timer · live HR · color zones</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={17} color={GOLD_BRIGHT} />
                </Pressable>
                <View style={n.toolDivider} />
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [n.toolItem, pressed && s.pressed]}
                  onPress={() => router.push('/nutrition-plan-v2' as any)}
                >
                  <View style={n.toolItemIcon}>
                    <Ionicons name="restaurant-outline" size={19} color={GOLD_BRIGHT} />
                  </View>
                  <View style={n.toolItemCopy}>
                    <Text style={n.toolItemTitle}>Meal Plan</Text>
                    <Text style={n.toolItemDetail}>Plan meals around your goals</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={17} color={GOLD_BRIGHT} />
                </Pressable>
                <View style={n.toolDivider} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Money Moves, track income and savings"
                  style={({ pressed }) => [n.toolItem, pressed && s.pressed]}
                  onPress={() => router.push('/money-moves' as any)}
                >
                  <View style={n.toolItemIcon}>
                    <Ionicons name="wallet-outline" size={19} color={GOLD_BRIGHT} />
                  </View>
                  <View style={n.toolItemCopy}>
                    <Text style={n.toolItemTitle}>Money Moves</Text>
                    <Text style={n.toolItemDetail}>Earn more · save more · take action</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={17} color={GOLD_BRIGHT} />
                </Pressable>
                <View style={n.toolDivider} />
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [n.toolItem, pressed && s.pressed]}
                  onPress={() => router.push('/health-data' as any)}
                >
                  <View style={n.toolItemIcon}>
                    <Ionicons name="heart-outline" size={19} color={GOLD_BRIGHT} />
                  </View>
                  <View style={n.toolItemCopy}>
                    <Text style={n.toolItemTitle}>Health Data</Text>
                    <Text style={n.toolItemDetail}>Connect a wearable · optional</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={17} color={GOLD_BRIGHT} />
                </Pressable>
                <View style={n.toolDivider} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Camera, save a private progress photo"
                  style={({ pressed }) => [n.toolItem, pressed && s.pressed]}
                  onPress={() => router.push('/camera' as any)}
                >
                  <View style={n.toolItemIcon}>
                    <Ionicons name="camera-outline" size={19} color={GOLD_BRIGHT} />
                  </View>
                  <View style={n.toolItemCopy}>
                    <Text style={n.toolItemTitle}>Camera</Text>
                    <Text style={n.toolItemDetail}>Capture a moment of progress · private</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={17} color={GOLD_BRIGHT} />
                </Pressable>
              </View>
            )}
          </View>
        </View>


        {helpRequests.length ? <Pressable accessibilityRole="button" onPress={() => router.push('/circle')}
          style={{marginHorizontal:24,marginTop:10,marginBottom:8,flexDirection:'row',gap:9,alignItems:'center',padding:10,borderWidth:1,borderColor:'#4A3B23',borderRadius:12}}>
          <Ionicons name="heart-outline" color={GOLD_BRIGHT} size={18}/>
          <Text style={{color:'#E8E2D7',fontSize:12,flex:1}} numberOfLines={2}>{helpRequests[0].incoming ? `${helpRequests[0].person_name} joined ${helpRequests[0].goal_title}` : `You joined ${helpRequests[0].person_name}'s ${helpRequests[0].goal_title}`}</Text>
          <Ionicons name="chevron-forward" color={GOLD} size={17}/>
        </Pressable> : null}

        {dailyMetric && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Open daily ${dailyMetric.name} tracker`}
            onPress={() => router.push({ pathname:'/goal/measure/[id]', params:{id:dailyMetric.goalId} } as any)}
            style={{ marginHorizontal:24, marginBottom:10, padding:13, borderWidth:1,
              borderColor:'#5B4B2F', backgroundColor:'#17150F', borderRadius:13,
              flexDirection:'row', alignItems:'center', gap:12 }}>
            <Ionicons name="stats-chart-outline" size={20} color={GOLD_BRIGHT}/>
            <View style={{flex:1}}>
              <Text style={{color:GOLD_BRIGHT,fontWeight:'900',fontSize:11,letterSpacing:1}}>YOUR DAILY NUMBER</Text>
              <Text style={{color:'#F2EADC',fontWeight:'700',fontSize:14,marginTop:3}}>
                {dailyMetric.loggedToday ? `${dailyMetric.name} recorded today ✓` : `Log today's ${dailyMetric.name.toLowerCase()}`}
              </Text>
              {dailyMetric.latest != null && <Text style={{color:'#BFB4A0',fontSize:11}}>Latest: {dailyMetric.latest} {dailyMetric.unit} · Private</Text>}
            </View>
            <Ionicons name="chevron-forward" size={17} color={GOLD_BRIGHT}/>
          </Pressable>
        )}


        {completedToday.length > 0 ? (
          <View style={n.secondarySection}>
            <Pressable style={n.disclosure} onPress={() => setShowCompleted((open) => !open)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                <Ionicons name="checkmark-circle-outline" size={20} color={GOLD_BRIGHT} />
                <Text style={n.disclosureLabel}>COMPLETED TODAY · {completedToday.length}</Text>
              </View>
              <Ionicons name={showCompleted ? 'chevron-up' : 'chevron-down'} size={17} color={GOLD_BRIGHT} />
            </Pressable>
            {showCompleted && completedToday.map(({goal, lastDone}) => (
              <Pressable key={goal.id} style={n.completedRow} onPress={() => router.push(`/goal/${goal.id}`)}>
                <Ionicons name={goalIcon(goal.title)} size={22} color={GOLD_BRIGHT} />
                <View style={{flex: 1}}>
                  <Text style={n.completedTitle} numberOfLines={1}>{goal.title}</Text>
                  <Text style={n.completedSubtitle} numberOfLines={2}>{lastDone?.title ?? 'Progress recorded'} · View Journey / Reflect</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#A8A8A8" />
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={n.secondarySection}>
          <Pressable style={n.disclosure} onPress={() => setShowOtherGoals((open) => !open)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <Ionicons name="albums-outline" size={20} color={GOLD_BRIGHT} />
              <Text style={n.disclosureLabel}>YOUR GOALS · {otherGoals.length}</Text>
            </View>
            <Ionicons name={showOtherGoals ? 'chevron-up' : 'chevron-down'} size={17} color={GOLD_BRIGHT} />
          </Pressable>
          {showOtherGoals && (otherGoals.length ? otherGoals.map(({goal, nextMove, stagesCompleted}) => (
            <View key={goal.id} style={n.otherRow}>
              <Pressable onPress={() => router.push(`/goal/${goal.id}`)} style={{flex: 1}}>
                <Text style={n.otherTitle} numberOfLines={2}>{goal.title}</Text>
                <Text style={n.otherSubtitle} numberOfLines={2}>
                  {stagesCompleted > 0 ? `${stagesCompleted} completed stage${stagesCompleted > 1 ? 's' : ''} · ` : ''}{nextMove?.title ?? 'Your Journey is ready to explore'}
                </Text>
              </Pressable>
              <Pressable style={n.choosePill} onPress={() => void chooseForToday(goal.id, !chosenToday.includes(goal.id))}>
                <Text style={n.chooseText}>{chosenToday.includes(goal.id) ? 'ADDED ✓' : 'TODAY +'}</Text>
              </Pressable>
            </View>
          )) : <Text style={n.emptyOther}>All your active goals are already accounted for.</Text>)}
        </View>

        <Modal visible={showGoalPicker} transparent animationType="fade" onRequestClose={() => setShowGoalPicker(false)}>
          <View style={{ flex: 1, justifyContent: 'center', padding: 22, backgroundColor: '#000000CC' }}>
            <View style={{ backgroundColor: CARD, borderColor: '#66512A', borderWidth: 1, borderRadius: 18, padding: 18, maxHeight: '75%' }}>
              <Text style={{ color: GOLD_BRIGHT, fontSize: 19, fontWeight: '900', marginBottom: 5 }}>CHOOSE A GOAL</Text>
              <Text style={{ color: '#BBBBBB', marginBottom: 14 }}>Open a Journey or add it to TODAY. Your schedule stays unchanged.</Text>
              <ScrollView>
                {goalData.map(({ goal, nextMove }) => (
                  <View key={goal.id} style={{ borderTopColor: '#36312A', borderTopWidth: 1, paddingVertical: 12, gap: 8 }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{goal.title}</Text>
                    <Text style={{ color: '#AAAAAA', fontSize: 12 }}>{nextMove?.title ?? 'Open Journey to review your Path'}</Text>
                    <View style={{ flexDirection: 'row', gap: 16 }}>
                      <Pressable accessibilityRole="button" onPress={() => { setShowGoalPicker(false); router.push(`/goal/${goal.id}`); }}>
                        <Text style={{ color: GOLD_BRIGHT, fontWeight: '800' }}>OPEN JOURNEY ↗</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" onPress={() => { void chooseForToday(goal.id, true); setShowGoalPicker(false); }}>
                        <Text style={{ color: GOLD_BRIGHT, fontWeight: '800' }}>ADD TO TODAY +</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </ScrollView>
              <Pressable onPress={() => setShowGoalPicker(false)} style={{ paddingTop: 16, alignItems: 'center' }}>
                <Text style={{ color: '#DDDDDD', fontWeight: '800' }}>CLOSE</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {achievedGoals.length > 0 && (
          <View style={{ marginTop: 16, borderTopWidth: 1, borderTopColor: '#403726', paddingTop: 12 }}>
            <Pressable accessibilityRole="button" onPress={() => setShowAchievedGoals(value => !value)}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', fontSize: 12 }}>ACHIEVED GOALS · {achievedGoals.length}</Text>
              <Ionicons name={showAchievedGoals ? 'chevron-up' : 'chevron-down'} size={17} color={GOLD_BRIGHT}/>
            </Pressable>
            {showAchievedGoals && achievedGoals.map(item => (
              <Pressable key={item.id} accessibilityRole="button" onPress={() => router.push(`/goal/${item.id}`)}
                style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 11 }}>
                <Ionicons name="trophy-outline" color={GOLD_BRIGHT} size={20}/>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{item.title}</Text>
                  <Text style={{ color: '#AAAAAA', fontSize: 12 }}>Outcome confirmed · Open your Path</Text>
                </View>
                <Ionicons name="chevron-forward" color={GOLD_BRIGHT} size={16}/>
              </Pressable>
            ))}
          </View>
        )}

        {error ? (
          <View style={s.errorCard}>
            <Text style={s.errorTitle}>Couldn't refresh</Text>
            <Text style={s.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>

            <BottomNav />

      <Modal visible={middayOpen} transparent animationType="fade" onRequestClose={() => setMiddayOpen(false)}>
        <KeyboardModalBody typingBar>
        <View style={n.checkinBackdrop}>
          <ScrollView style={n.middaySheet} contentContainerStyle={{paddingBottom: 12}} keyboardShouldPersistTaps="handled">
            <View style={n.middayCinematicHeader}>
              <Image source={require('../assets/images/morning-check-in.jpg')}
                resizeMode="cover" accessible={false} style={n.middayCinematicImage}/>
              <View pointerEvents="none" style={n.middayCinematicShade}/>
              <View style={n.middayCinematicTop}>
                <View style={n.middayCinematicBadge}>
                  <Ionicons name="partly-sunny-outline" size={15} color="#FFE3A2"/>
                  <Text style={n.middayCinematicEyebrow}>GOAL'D IN · MIDDAY</Text>
                </View>
                {portraitUri ? <Image source={{uri:portraitUri}}
                  style={n.middayCinematicPortrait} resizeMode="cover"/> : null}
              </View>
              <View>
                <Text style={n.middayCinematicTitle}>The day isn't over yet.</Text>
                <Text style={n.middayCinematicSub}>Notice what you've done. Choose what matters next.</Text>
              </View>
            </View>
            <View style={n.middaySummary}>
              <Text style={n.middaySummaryValue}>{middayCompletedCount} <Text style={{fontSize:12}}>recorded Move{middayCompletedCount === 1 ? '' : 's'} today</Text></Text>
              {completedToday.slice(0, 3).map(({goal,lastDone}) => (
                <Text key={goal.id} numberOfLines={2} style={n.middayDoneItem}>✓ {lastDone?.title ?? goal.title}</Text>
              ))}
              {!middayCompletedCount && <Text style={n.middaySummaryHint}>Nothing marked completed in your Paths yet. You may still have made real progress elsewhere.</Text>}
            </View>
            <FreeDailyReportFields value={freeDailyReport}
              onChange={report => { setFreeDailyReport(report); setMorningSaved(false); setMiddaySaved(false); setEveningSaved(false); clearCheckinCoach('morning'); clearCheckinCoach('midday'); clearCheckinCoach('evening'); }}
              onOpenWearable={() => { setMiddayOpen(false); router.push('/health-data'); }} />
              {wearableCoachSelection}
            <Text style={n.middayWriteTitle}>WHAT HAVE YOU DONE SO FAR?</Text>
            <Text style={n.middayWriteHint}>Optional. You can ask Coach about today even without writing a note.</Text>
            <Text style={n.middayWriteHint}>A conversation, an errand, practice, a problem solved, or something you're proud of. Write it in your own words.</Text>
            <TextInput
              accessibilityLabel="What I have done today"
              multiline
              value={middayNote}
              onChangeText={value => {setMiddayNote(value);setMiddaySaved(false);clearCheckinCoach('midday');}}
              placeholder="I made progress on… / I helped… / I changed my plan because…"
              placeholderTextColor="#9E9587"
              textAlignVertical="top"
              style={n.middayNoteInput}
            />
            <DoneTyping/>
              <Pressable accessibilityRole="button" disabled={middaySaving || !!checkinCoachBusy}
              onPress={() => void saveMiddayNote(true)} style={n.checkinPrimaryButton}>
              <Text style={n.checkinPrimaryText}>{middaySaving || checkinCoachBusy === 'midday' ? 'COACH IS RESPONDING…' : 'SAVE & ASK MY COACH →'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={middaySaving || !!checkinCoachBusy}
              onPress={() => void saveMiddayNote(false)} style={n.checkinSecondaryButton}>
              <Text style={n.checkinSecondaryText}>SAVE ONLY TO MY PRIVATE NOTES</Text>
            </Pressable>
            <Text style={n.middayPrivacy}>Save privately, or tap Ask Coach for midday recovery and goal suggestions. Only that tap sends your report and note (if entered), selected energy, recorded Move count and relevant goal details. Nothing changes automatically; never shared with Circle.</Text>
            {middaySaved && <CheckinReceipt savedAt={savedCheckinTimes.midday}/>}
              {checkinCoachCard('midday')}
            <View style={n.middayNextBlock}>
              <Text style={n.middayWriteTitle}>WHAT'S STILL POSSIBLE TODAY</Text>
              <Text style={n.checkinNextMove}>{dueToday[0]?.nextMove?.title
                ? dueToday[0].nextMove.title : 'Nothing scheduled right now. You can choose a Path or give yourself room to adapt.'}</Text>
              {dueToday[0]?.todaySchedule?.times?.[0] ? <Text style={n.middaySummaryHint}>On your schedule: {clockLabel(dueToday[0].todaySchedule.times[0])}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" onPress={() => {setMiddayOpen(false);setCapacityOpen(true);}} style={n.middayPaceButton}>
              <Ionicons name="options-outline" color={GOLD_BRIGHT} size={15}/>
              <Text style={n.middayPaceText}>Energy: {capacity ? energyLabels[capacity.level] : 'not selected'} · Change</Text>
              <Ionicons name="chevron-forward" color={GOLD_BRIGHT} size={15}/>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => { setMiddayOpen(false); setShowGoalPicker(true); }} style={n.checkinSecondaryButton}>
              <Text style={n.checkinSecondaryText}>OPEN MY GOALS</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{expanded: showMiddayDiscovery}}
              onPress={() => setShowMiddayDiscovery(open => !open)} style={n.middayPaceButton}>
              <Ionicons name="sparkles-outline" color={GOLD_BRIGHT} size={16}/>
              <Text style={n.middayPaceText}>Want a different possibility for today?</Text>
              <Ionicons name={showMiddayDiscovery ? 'chevron-up' : 'chevron-down'} color={GOLD_BRIGHT} size={15}/>
            </Pressable>
            {showMiddayDiscovery ? checkinDiscoveryDetail : null}
            <Pressable accessibilityRole="button" onPress={() => setMiddayOpen(false)} style={{alignItems:'center',padding:12}}>
              <Text style={{color:'#B5AC9E',fontSize:12,fontWeight:'700'}}>CONTINUE MY DAY</Text>
            </Pressable>
          </ScrollView>
        </View>
              </KeyboardModalBody>
</Modal>

      <Modal visible={morningOpen} transparent animationType="fade" onRequestClose={() => setMorningOpen(false)}>
        <KeyboardModalBody typingBar>
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#000000DD' }}>
          <View style={{ backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: '#69552D', padding: 18, maxHeight: '85%' }}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Image source={require('../assets/images/morning-check-in.jpg')} resizeMode="cover" style={{ width: '100%', height: 108, borderRadius: 12, marginBottom: 12 }} />
              <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', fontSize: 11, letterSpacing: 1.2 }}>GOAL'D IN · YOUR MORNING</Text>
              <Text style={{ color: '#FFF5DD', fontSize: 25, fontWeight: '900', marginTop: 8 }}>Today is full of opportunity.</Text>
              <Text style={{ color: '#D0C8B9', marginTop: 8, lineHeight: 20 }}>Your Path is here when you're ready. Start with how you feel, then choose what matters.</Text>
              {checkinPacePicker}
              <FreeDailyReportFields value={freeDailyReport}
                onChange={report => { setFreeDailyReport(report); setMorningSaved(false); setMiddaySaved(false); setEveningSaved(false); clearCheckinCoach('morning'); clearCheckinCoach('midday'); clearCheckinCoach('evening'); }}
                onOpenWearable={() => { setMorningOpen(false); router.push('/health-data'); }} />
              {wearableCoachSelection}
              <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', fontSize: 11, letterSpacing: 0.7, marginTop: 17 }}>WHAT'S ON YOUR MIND TODAY?</Text>
              <TextInput multiline value={morningNote} editable={checkinCoachBusy !== 'morning'}
                onChangeText={value => { setMorningNote(value); setMorningSaved(false); clearCheckinCoach('morning'); }}
                placeholder="Tell Coach what you need, what's different, or what you're looking forward to…"
                placeholderTextColor="#A1988A" textAlignVertical="top" style={[n.middayNoteInput, { minHeight: 75 }]} />
              <DoneTyping/>
              <Pressable accessibilityRole="button" disabled={morningSaving || !!checkinCoachBusy}
                onPress={() => void saveMorningNote(true)} style={n.checkinPrimaryButton}>
                <Text style={n.checkinPrimaryText}>{morningSaving || checkinCoachBusy === 'morning' ? 'COACH IS RESPONDING…' : 'SAVE & ASK MY COACH →'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={morningSaving || !!checkinCoachBusy}
                onPress={() => void saveMorningNote(false)} style={n.checkinSecondaryButton}>
                <Text style={n.checkinSecondaryText}>SAVE ONLY TO MY PRIVATE NOTES</Text>
              </Pressable>
              <Text style={n.middayPrivacy}>Your self-reported sleep and recovery stay on this device until you choose Ask Coach. Coach can suggest recovery habits and how to approach your goals today. Nothing changes automatically. Never shared with Circle.</Text>
              {morningSaved && <CheckinReceipt savedAt={savedCheckinTimes.morning}/>}
              {checkinCoachCard('morning')}
              <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', marginTop: 20, marginBottom: 7 }}>WHAT'S AHEAD</Text>
              {(dueToday.length ? dueToday : suggestedMove ? [suggestedMove] : []).map(({goal,nextMove,todaySchedule}) => (
                <Pressable key={goal.id} accessibilityRole="button" onPress={() => {setMorningOpen(false);void openReadyMove(goal,nextMove);}} style={{paddingVertical:12,borderBottomWidth:1,borderBottomColor:'#3C3529'}}>
                  <Text style={{color:'#FFF5DD',fontWeight:'800'}}>{goal.title}</Text>
                  <Text style={{color:'#C4BBAA',fontSize:12,marginTop:4}}>{nextMove?.title ?? 'Explore your Path'}{todaySchedule?.times.length ? ` · ${todaySchedule.times.map(clockLabel).join(' · ')}` : ''}</Text>
                </Pressable>
              ))}
              {!dueToday.length && !suggestedMove ? <Text style={{color:'#C4BBAA',marginTop:10}}>Nothing is scheduled. Choose a Path or explore a new possibility whenever you like.</Text> : null}
              {checkinDiscoveryDetail}
              <Pressable onPress={() => setMorningOpen(false)} style={{backgroundColor:GOLD_BRIGHT,padding:14,borderRadius:12,alignItems:'center',marginTop:22}}><Text style={{color:'#21180A',fontWeight:'900'}}>LET'S MAKE TODAY COUNT</Text></Pressable>
            </ScrollView>
          </View>
        </View>
              </KeyboardModalBody>
</Modal>

      <Modal visible={eveningOpen} transparent animationType="fade" onRequestClose={() => setEveningOpen(false)}>
        <KeyboardModalBody typingBar>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 26, backgroundColor: '#000000E8' }}>
          <View style={{ backgroundColor: '#151412', borderRadius: 22, borderWidth: 1, borderColor: '#765D34', maxHeight: '94%', overflow: 'hidden' }}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 20 }}>
              <View style={{ borderRadius: 13, overflow: 'hidden', height: 112, marginBottom: 12 }}>
                <Image source={require('../assets/images/evening-check-in.jpg')} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
                <View style={{ position: 'absolute', left: 12, right: 12, bottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: '#FFF1D2', fontSize: 11, fontWeight: '900', letterSpacing: 1.1, textShadowColor: '#000', textShadowRadius: 6 }}>GOAL'D IN · YOUR EVENING</Text>
                  <Ionicons name="moon-outline" size={19} color="#FFF1D2" />
                </View>
              </View>
              <Text style={{ color: '#FFF8E9', fontSize: 23, fontWeight: '900' }}>Look what today became.</Text>
              <Text style={{ color: '#CFC5B5', fontSize: 12, lineHeight: 18, marginTop: 5 }}>What you did. What changed. What's possible next.</Text>
              <View style={{ flexDirection: 'row', gap: 9, marginTop: 13 }}>
                <View style={{ flex: 1, padding: 11, backgroundColor: '#28231B', borderRadius: 12, borderWidth: 1, borderColor: '#423522' }}>
                  <Text style={{ color: GOLD_BRIGHT, fontSize: 22, fontWeight: '900' }}>{completedToday.reduce((count, item) => count + item.completedCountToday, 0)}</Text>
                  <Text style={{ color: '#D5CDBF', fontSize: 11 }}>Moves completed today</Text>
                </View>
                <View style={{ flex: 1, padding: 11, backgroundColor: '#28231B', borderRadius: 12, borderWidth: 1, borderColor: '#423522' }}>
                  <Text style={{ color: GOLD_BRIGHT, fontSize: 22, fontWeight: '900' }}>{goalData.filter(item => !!item.nextMove).length}</Text>
                  <Text style={{ color: '#D5CDBF', fontSize: 11 }}>Paths with a Move ready</Text>
                </View>
              </View>
              {completedToday.length ? (
                <View style={{ marginTop: 12, padding: 11, borderRadius: 11, backgroundColor: '#211E18' }}>
                  <Text style={{ color: GOLD_BRIGHT, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>WHAT YOU ACCOMPLISHED</Text>
                  {completedToday.slice(0, 2).map(({goal,lastDone}) => (
                    <Text key={goal.id} numberOfLines={1} style={{ color: '#F2E9D9', fontSize: 12, marginTop: 5 }}>✓ {lastDone?.title ?? goal.title}</Text>
                  ))}
                  {completedToday.length > 2 ? <Text style={{ color: '#B9AB94', fontSize: 11, marginTop: 5 }}>And {completedToday.length - 2} more Paths with progress.</Text> : null}
                </View>
              ) : <Text style={{ color: '#BEB3A3', fontSize: 11, marginTop: 12 }}>No Moves were marked complete today. Other moments may still be worth remembering.</Text>}
              <Text style={{ color: GOLD_BRIGHT, fontSize: 11, fontWeight: '900', marginTop: 15, letterSpacing: 0.8 }}>HOW DID IT FEEL?</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 }}>
                {([['progress', 'Made progress'], ['partial', 'Still working'], ['adapt', 'Plans changed'], ['rest', 'Needed rest']] as const).map(([value, label]) => (
                  <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: eveningFeeling === value }}
                    onPress={() => { setEveningFeeling(value); setEveningSaved(false); }}
                    style={{ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, borderColor: eveningFeeling === value ? GOLD_BRIGHT : '#695633', backgroundColor: eveningFeeling === value ? '#493719' : '#211E19' }}>
                    <Text style={{ color: eveningFeeling === value ? '#FFE7AA' : '#D9D1C5', fontSize: 11, fontWeight: '700' }}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <FreeDailyReportFields value={freeDailyReport}
                onChange={report => {
                  setFreeDailyReport(report);
                  setMorningSaved(false); setMiddaySaved(false); setEveningSaved(false);
                  clearCheckinCoach('morning'); clearCheckinCoach('midday'); clearCheckinCoach('evening');
                }}
                onOpenWearable={() => { setEveningOpen(false); router.push('/health-data'); }} />
              {wearableCoachSelection}
              <TextInput value={eveningNote} onChangeText={value => { setEveningNote(value); setEveningSaved(false); clearCheckinCoach('evening'); }}
                multiline placeholder="A win, a challenge, something you enjoyed, or what you'd change tomorrow..."
                placeholderTextColor="#A1988A" style={{ color: '#FFF7E9', backgroundColor: '#27231D', borderWidth: 1, borderColor: '#675332', borderRadius: 11, padding: 11, marginTop: 12, minHeight: 67, maxHeight: 130, textAlignVertical: 'top', fontSize: 12 }} />
              <View style={{ backgroundColor: '#28231A', borderRadius: 12, padding: 11, marginTop: 12 }}>
                <Text style={{ color: GOLD_BRIGHT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 }}>LOOKING TOWARD TOMORROW</Text>
                <Text style={{ color: '#F0E7D7', fontSize: 12, lineHeight: 18, marginTop: 5 }}>
                  {goalData.find(item => !!item.nextMove)?.nextMove?.title
                    ? `${goalData.find(item => !!item.nextMove)?.nextMove?.title} is ready whenever you are.`
                    : 'A new day, with room for new possibilities.'}
                </Text>
                <Text style={{ color: '#AFA28D', fontSize: 10, marginTop: 4 }}>An available Move, not a promise that it is scheduled tomorrow.</Text>
              </View>
              {checkinDiscoveryDetail}
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: eveningPathsExpanded }} onPress={() => setEveningPathsExpanded(open => !open)}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 }}>
                <Text style={{ color: '#E4C98C', fontSize: 11, fontWeight: '900' }}>REVIEW YOUR PATHS · OPTIONAL</Text>
                <Ionicons name={eveningPathsExpanded ? 'chevron-up' : 'chevron-down'} color={GOLD_BRIGHT} size={17} />
              </Pressable>
              {eveningPathsExpanded && goalData.filter(item => !!item.nextMove).map(({goal,nextMove}) => (
                <Pressable key={goal.id} accessibilityRole="button" onPress={() => { setEveningOpen(false); void openReadyMove(goal,nextMove); }} style={{ borderTopWidth: 1, borderTopColor: '#3C3529', paddingVertical: 10 }}>
                  <Text style={{ color: '#FFF5E3', fontWeight: '800', fontSize: 12 }}>{goal.title}</Text>
                  <Text style={{ color: '#BFB5A6', fontSize: 11, marginTop: 3 }}>{nextMove?.title} · Open Move</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: reflectionCoachOptIn }}
                onPress={async () => {
                  const next = !reflectionCoachOptIn;
                  setReflectionCoachOptIn(next);
                  const { data: { user } } = await supabase.auth.getUser();
                  if (user) {
                    await AsyncStorage.setItem(`goaldin-reflection-coach-opt-in-${user.id}`, String(next));
                    // Opting out also revokes permission on previously saved reflections.
                    if (!next) {
                      const revoked = await supabase.from('evening_reflections').update({ coach_opt_in: false }).eq('user_id', user.id);
                      if (revoked.error) Alert.alert('Privacy setting not synced', 'Your device setting changed, but server permission could not be updated. Check your connection and try again.');
                    }
                  }
                }} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 9 }}>
                <Ionicons name={reflectionCoachOptIn ? 'checkbox' : 'square-outline'} color={GOLD_BRIGHT} size={19} />
                <Text style={{ color: '#E1D5BF', fontSize: 11, flex: 1 }}>Let my private Coach use reflections to personalize future suggestions. Never share with Circle.</Text>
              </Pressable>
              <DoneTyping/>
              <Pressable accessibilityRole="button" disabled={eveningSaving || !!checkinCoachBusy}
                onPress={() => void saveEveningNote(true)} style={{ backgroundColor: GOLD_BRIGHT, borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 8 }}>
                <Text style={{ color: '#1C160B', fontWeight: '900', fontSize: 12 }}>{eveningSaving || checkinCoachBusy === 'evening' ? 'COACH IS RESPONDING…' : 'SAVE & HEAR FROM MY COACH →'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={eveningSaving || !!checkinCoachBusy}
                onPress={() => void saveEveningNote(false)} style={n.checkinSecondaryButton}>
                <Text style={n.checkinSecondaryText}>{eveningSaved ? 'SAVE AGAIN' : 'SAVE WITHOUT A COACH REPLY'}</Text>
              </Pressable>
              <Text style={n.middayPrivacy}>Your optional sleep/recovery report stays on this device until you tap Ask Coach. Your written evening reflection may sync to your account; the checkbox above controls its use for future coaching. Coach does not change your goals automatically.</Text>
              {eveningSaved && <CheckinReceipt savedAt={savedCheckinTimes.evening}/>}
              {checkinCoachCard('evening')}
              <Pressable onPress={() => setEveningOpen(false)} style={{ alignItems: 'center', padding: 10 }}><Text style={{ color: '#C7BBA7', fontWeight: '700', fontSize: 11 }}>{eveningSaved ? 'CONTINUE' : 'SKIP THIS CHECK-IN'}</Text></Pressable>
              <Text style={{ color: '#8F877C', fontSize: 10, textAlign: 'center' }}>Your reflection is private to your account. Coach access is optional. No goals or Moves are completed automatically.</Text>
            </ScrollView>
          </View>
        </View>
              </KeyboardModalBody>
</Modal>

      <Modal visible={reminderOpen} transparent animationType="fade" onRequestClose={() => setReminderOpen(false)}>
        <View style={n.checkinBackdrop}>
          <View style={n.checkinSettingsSheet}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{alignItems:'center',marginBottom:9}}>
                <View style={n.checkinModalIcon}><Ionicons name="notifications-outline" size={25} color={GOLD_BRIGHT}/></View>
                <Text style={n.checkinEyebrow}>STAY READY · ON YOUR TERMS</Text>
                <Text style={n.checkinHeading}>Your daily rhythm.</Text>
                <Text style={[n.checkinDescription,{textAlign:'center'}]}>Choose the moments when GOAL'D IN checks in. All three reminders are optional and can be changed anytime.</Text>
              </View>
              {CHECKINS.map(kind => {
                const label = kind === 'morning' ? 'MORNING' : kind === 'midday' ? 'MIDDAY' : 'EVENING';
                const helper = kind === 'morning' ? 'Start ready for what matters.' : kind === 'midday' ? 'See what is still possible today.' : 'Reflect on what today became.';
                const enabledHour = reminderHours[kind];
                const hourChoice = reminderDrafts[kind];
                const changed = enabledHour !== hourChoice;
                return <View key={kind} style={n.checkinChoice}>
                  <View style={n.checkinChoiceHeading}>
                    <Ionicons name={kind === 'morning' ? 'sunny-outline' : kind === 'midday' ? 'partly-sunny-outline' : 'moon-outline'} size={20} color={GOLD_BRIGHT}/>
                    <View style={{flex:1}}>
                      <Text style={n.checkinChoiceTitle}>{label}</Text>
                      <Text style={n.checkinChoiceHelper}>{helper}</Text>
                    </View>
                    <View style={[n.checkinStatusBadge,enabledHour !== null && n.checkinStatusBadgeOn]}>
                      <Text style={[n.checkinBadgeText,enabledHour !== null && {color:'#231606'}]}>{enabledHour === null ? 'OFF' : 'ON'}</Text>
                    </View>
                  </View>
                  <View style={n.checkinTimeControls}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Earlier ${kind} check-in time`} disabled={reminderBusy}
                      onPress={() => setReminderDrafts(prev => ({...prev,[kind]:(prev[kind]+23)%24}))} style={n.checkinHourControl}>
                      <Ionicons name="remove" size={18} color={GOLD_BRIGHT}/>
                    </Pressable>
                    <Text style={n.checkinTimeText}>{checkinTime(hourChoice)}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Later ${kind} check-in time`} disabled={reminderBusy}
                      onPress={() => setReminderDrafts(prev => ({...prev,[kind]:(prev[kind]+1)%24}))} style={n.checkinHourControl}>
                      <Ionicons name="add" size={18} color={GOLD_BRIGHT}/>
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={reminderBusy}
                      onPress={() => void setDailyCheckinReminder(kind, hourChoice)} style={n.checkinEnable}>
                      <Text style={n.checkinEnableText}>{enabledHour === null ? 'ENABLE' : changed ? 'UPDATE' : 'SAVED ✓'}</Text>
                    </Pressable>
                    {enabledHour !== null && <Pressable accessibilityRole="button" disabled={reminderBusy}
                      onPress={() => void setDailyCheckinReminder(kind, null)} style={n.checkinDisable}>
                      <Text style={n.checkinDisableText}>OFF</Text>
                    </Pressable>}
                  </View>
                  <Pressable accessibilityRole="button" style={{alignSelf:'flex-start',paddingVertical:8}}
                    onPress={() => {setReminderOpen(false); if(kind==='morning')setMorningOpen(true); else if(kind==='midday')setMiddayOpen(true); else setEveningOpen(true);}}>
                    <Text style={{color:'#F1CB74',fontSize:11,fontWeight:'800'}}>CHECK IN NOW  →</Text>
                  </Pressable>
                </View>;
              })}
              <Text style={n.checkinFootnote}>Local scheduled notifications on this device, not cloud push messages. Nothing is enabled without your choice. Times follow the device's local clock.</Text>
              <Pressable accessibilityRole="button" onPress={() => setReminderOpen(false)} style={n.checkinDone}>
                <Text style={n.checkinDoneText}>DONE</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={capacityOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setCapacityOpen(false)}
      >
        {<View style={s.capacityOverlay}>
  <Pressable
    style={StyleSheet.absoluteFill}
    onPress={() => setCapacityOpen(false)}
  />

  <View style={s.capacitySheet}>
    <View style={s.capacityHandle} />

    <Text style={s.capacityEyebrow}>OPTIONAL ENERGY CHECK-IN</Text>

    <Text style={s.capacityTitle}>
      How much energy do you have?
    </Text>

    <Text style={s.capacityCopy}>
      Pick what fits right now. This helps Coach suggest a manageable pace; it won't change your plans.
    </Text>

    <Pressable
      style={({ pressed }) => [
        s.capacityChoice,
        pressed && s.capacityChoicePressed,
      ]}
      onPress={() => chooseCapacity('high')}
    >
      <View style={s.capacityChoiceIcon}>
        <Text style={s.capacityChoiceIconText}>⚡</Text>
      </View>

      <View style={s.capacityChoiceWords}>
        <Text style={s.capacityChoiceTitle}>HIGH ENERGY</Text>
        <Text style={s.capacityChoiceCopy}>
          I feel ready for a challenge.
        </Text>
      </View>

      <Text style={s.capacityChoiceArrow}>›</Text>
    </Pressable>

    <Pressable
      style={({ pressed }) => [
        s.capacityChoice,
        pressed && s.capacityChoicePressed,
      ]}
      onPress={() => chooseCapacity('medium')}
    >
      <View style={s.capacityChoiceIcon}>
        <Text style={s.capacityChoiceIconText}>◆</Text>
      </View>

      <View style={s.capacityChoiceWords}>
        <Text style={s.capacityChoiceTitle}>OKAY ENERGY</Text>
        <Text style={s.capacityChoiceCopy}>
          I can make some progress today.
        </Text>
      </View>

      <Text style={s.capacityChoiceArrow}>›</Text>
    </Pressable>

    <Pressable
      style={({ pressed }) => [
        s.capacityChoice,
        pressed && s.capacityChoicePressed,
      ]}
      onPress={() => chooseCapacity('low')}
    >
      <View style={s.capacityChoiceIcon}>
        <Text style={s.capacityChoiceIconText}>○</Text>
      </View>

      <View style={s.capacityChoiceWords}>
        <Text style={s.capacityChoiceTitle}>LOW ENERGY</Text>
        <Text style={s.capacityChoiceCopy}>
          Keep suggestions gentle and optional.
        </Text>
      </View>

      <Text style={s.capacityChoiceArrow}>›</Text>
    </Pressable>

    <Pressable
      style={s.capacityDismiss}
      onPress={() => setCapacityOpen(false)}
    >
      <Text style={s.capacityDismissText}>{eveningSaved ? 'CONTINUE' : 'SKIP THIS CHECK-IN'}</Text>
    </Pressable>
  </View>
</View>}
      </Modal>

      <DisplayNamePrompt visible={needsName} onSaved={() => setNeedsName(false)} />
    </View>
  );
}
function MiniRing({ progress }: { progress: number }) {
  const segments = 12;

  const complete = Math.round(
    (Math.max(0, Math.min(progress, 100)) / 100) * segments
  );

  return (
    <View style={s.ring}>
      {Array.from({ length: segments }).map((_, i) => {
        const angle = (360 / segments) * i;

        return (
          <View
            key={i}
            style={[
              s.ringSegment,
              {
                backgroundColor:
                  i < complete ? GOLD_BRIGHT : '#303030',

                transform: [
                  { rotate: `${angle}deg` },
                  { translateY: -25 },
                ],
              },
            ]}
          />
        );
      })}

      <Text style={s.ringText}>{progress}%</Text>
    </View>
  );
}

function BottomNav() {
  return (
    <View style={s.nav}>
      <Pressable
        style={s.navItem}
        onPress={() => router.replace('/today')}
      >
        <Text style={s.navIconActive}>◎</Text>
        <Text style={s.navActive}>HOME</Text>
      </Pressable>

      <Pressable
        style={s.navItem}
        onPress={() => router.push('/discover')}
      >
        <Text style={s.navIcon}>◇</Text>
        <Text style={s.navText}>DISCOVER</Text>
      </Pressable>

      <Pressable
        style={s.navItem}
        onPress={() => router.push('/wins')}
      >
        <Text style={s.navIcon}>♢</Text>
        <Text style={s.navText}>WINS</Text>
      </Pressable>

      <Pressable
        style={s.navItem}
        onPress={() => router.push('/you')}
      >
        <Text style={s.navIcon}>○</Text>
        <Text style={s.navText}>PROFILE</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: BG,
  },

  scroll: {
    paddingTop: 58,
    paddingBottom: 125,
  },

  loading: {
    flex: 1,
    backgroundColor: BG,
    justifyContent: 'center',
    alignItems: 'center',
  },

  brandRow: {
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  brandCrown: {
    width: 42,
    height: 42,
    marginRight: 10,
  },

  brand: {
    color: GOLD_BRIGHT,
    fontSize: 19,
    letterSpacing: 3,
    fontWeight: '900',
  },

  profileButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(214,170,63,0.50)',
    backgroundColor: '#191713',
    borderRadius: 24,
    paddingLeft: 6,
    paddingRight: 14,
    paddingVertical: 5,
  },

  profileIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(214,170,63,0.34)',
    backgroundColor: '#2A2317',
    alignItems: 'center',
    justifyContent: 'center',
  },

  profileText: {
    color: '#E8C36A',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },

  greeting: {
    color: '#A9A9A9',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 30,
    paddingHorizontal: 24,
  },

  hero: {
    color: '#E5E5E5',
    fontSize: 39,
    lineHeight: 44,
    fontWeight: '600',
    letterSpacing: -1.25,
    paddingHorizontal: 24,
    marginTop: 8,
  },

  heroGold: {
    color: GOLD,
  },

  sectionHeader: {
    paddingHorizontal: 24,
    marginTop: 38,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  sectionTitle: {
    color: '#E5E5E5',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },

  goalCount: {
    color: '#8D8D8D',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },

  goalRow: {
    paddingLeft: 24,
    paddingRight: 12,
    gap: 12,
  },

  /* intentionally short cards */
  goalCard: {
  width: '100%',
  minHeight: 132,
  padding: 15,
  backgroundColor: CARD,
  borderRadius: 22,
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.1)',
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.16,
  shadowRadius: 16,
  elevation: 6,
  marginBottom: 14,
},

  goalCardFirst: {
  borderColor: 'rgba(216,178,74,0.45)',
},
  goalTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  goalMark: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#242426',
    justifyContent: 'center',
    alignItems: 'center',
  },

  goalMarkText: {
    color: GOLD,
    fontSize: 17,
  },

  ring: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },

  ringSegment: {
    position: 'absolute',
    width: 5,
    height: 11,
    borderRadius: 5,
  },

  ringText: {
    color: '#E5E5E5',
    fontSize: 13,
    fontWeight: '700',
  },

  goalTitle: {
  color: '#E5E5E5',
  fontSize: 20,
  lineHeight: 24,
  fontWeight: '700',
  marginTop: 0,
  flexShrink: 1,
},

  progressTrack: {
    height: 4,
    backgroundColor: '#18181B',
    borderRadius: 99,
    
    marginTop: 18,
  },

  progressFill: {
    height: 4,
    backgroundColor: GOLD,
    borderRadius: 99,
  },

  nextRow: {
    marginTop: 8,
  },

  nextText: {
    color: '#8A8A8A',
    fontSize: 12,
    fontWeight: '600',
  },

  emptyGoal: {
    marginHorizontal: 24,
    padding: 22,
    backgroundColor: '#18181B',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },

  emptyGoalTitle: {
    color: '#E5E5E5',
    fontSize: 20,
    fontWeight: '700',
  },

  emptyGoalText: {
    color: '#8D8D8D',
    lineHeight: 20,
    marginTop: 6,
  },

  goalIt: {
    marginHorizontal: 24,
    marginTop: 28,
    minHeight: 126,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 25,
    backgroundColor: '#121214',
    borderWidth: 1,
    borderColor: 'rgba(214,170,63,0.15)',
    shadowColor: GOLD,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 7,
  },

  goalItCrownWrap: {
    width: 86,
    alignItems: 'center',
  },

  goalItGlow: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#4A3A16',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: GOLD_BRIGHT,
    shadowOpacity: 0.22,
    shadowRadius: 16,
  },

  goalItCrown: {
    width: 56,
    height: 56,
  },

  goalItWords: {
    flex: 1,
    marginLeft: 11,
  },

  goalItTitle: {
    color: GOLD_BRIGHT,
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: 1.3,
  },

  goalItSub: {
    color: '#7C7C7C',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
    paddingRight: 6,
  },

  goldChevron: {
    color: GOLD_BRIGHT,
    fontSize: 34,
    fontWeight: '300',
  },

  ideaCard: {
    marginHorizontal: 24,
    marginTop: 12,
    minHeight: 80,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121214',
    borderRadius: 23,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },

  ideaIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#242426',
    justifyContent: 'center',
    alignItems: 'center',
  },

  ideaSpark: {
    color: GOLD_BRIGHT,
    fontSize: 24,
  },

  ideaWords: {
    flex: 1,
    marginLeft: 12,
  },

  ideaTitle: {
    color: '#E5E5E5',
    fontSize: 17,
    fontWeight: '700',
  },

  ideaSub: {
    color: '#8D8D8D',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },

  chevron: {
    color: '#666666',
    fontSize: 28,
  },

  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.985 }],
  },

  errorCard: {
    marginHorizontal: 24,
    marginTop: 16,
    backgroundColor: '#121214',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 16,
  },

  errorTitle: {
    color: '#FFFFFF',
    fontWeight: '900',
  },

  errorText: {
    color: '#8D8D8D',
    marginTop: 5,
  },

  nav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 91,
    backgroundColor: BG,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 11,
    paddingBottom: 12,
  },

  navItem: {
    flex: 1,
    alignItems: 'center',
  },

  navIconActive: {
    color: GOLD,
    fontSize: 24,
  },

  navIcon: {
    color: '#666666',
    fontSize: 24,
  },

  navActive: {
    color: GOLD,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 3,
    letterSpacing: 1.5,
  },

  navText: {
    color: '#666666',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 3,
    letterSpacing: 1.5,
  },
mealPlanButton: {
  alignSelf: 'flex-end',
  width: 78,
  height: 78,
  borderRadius: 39,
  borderWidth: 1.5,
  borderColor: GOLD_BRIGHT,
  backgroundColor: '#0B0B0D',
  alignItems: 'center',
  justifyContent: 'center',

  marginTop: 14,
  marginRight: 24,
  marginBottom: 24,
},

mealPlanIcon: {
  fontSize: 18,
  marginBottom: 2,
},

mealPlanText: {
  color: GOLD_BRIGHT,
  fontSize: 10,
  fontWeight: '900',
  letterSpacing: 1,
  textAlign: 'center',
  lineHeight: 12,
},
  goalItButton: {
  height: 82,
  borderRadius: 22,
  backgroundColor: GOLD_BRIGHT,
  marginTop: 22,
  marginBottom: 18,

  borderWidth: 1,
  borderColor: '#F3D56B',

  shadowColor: GOLD_BRIGHT,
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0.5,
  shadowRadius: 22,
  elevation: 16,
},
goalItButtonText: {
  fontSize: 26,
  fontWeight: '900',
  letterSpacing: 3,
  color: '#090909',
},
  goalItButtonInner: {
  flex: 1,
  flexDirection: 'row',
  alignItems: 'center',
  paddingHorizontal: 22,
},

  capacityRow: {
    paddingHorizontal: 24,
    marginTop: 18,
  },

  capacityPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#121214',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },

  capacityPillText: {
    color: '#E5E5E5',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
capacityOverlay: {
  flex: 1,
  justifyContent: 'flex-end',
  backgroundColor: 'rgba(0,0,0,0.74)',
},

capacitySheet: {
  backgroundColor: '#121214',
  borderTopLeftRadius: 30,
  borderTopRightRadius: 30,
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.07)',
  paddingHorizontal: 24,
  paddingTop: 14,
  paddingBottom: 34,
  shadowColor: '#D6AA3F',
  shadowOpacity: 0.12,
  shadowRadius: 24,
  elevation: 14,
},

capacityHandle: {
  width: 42,
  height: 4,
  borderRadius: 2,
  backgroundColor: '#343438',
  alignSelf: 'center',
  marginBottom: 26,
},

capacityEyebrow: {
  color: '#D6AA3F',
  fontSize: 11,
  fontWeight: '800',
  letterSpacing: 2.2,
  marginBottom: 10,
},

capacityTitle: {
  color: '#F4F1EA',
  fontSize: 30,
  lineHeight: 36,
  fontWeight: '800',
},

capacityCopy: {
  color: '#858589',
  fontSize: 15,
  lineHeight: 22,
  marginTop: 8,
  marginBottom: 24,
},

capacityChoice: {
  minHeight: 82,
  borderRadius: 20,
  backgroundColor: '#18181B',
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.06)',
  paddingHorizontal: 16,
  marginBottom: 10,
  flexDirection: 'row',
  alignItems: 'center',
},

capacityChoicePressed: {
  transform: [{ scale: 0.985 }],
  borderColor: 'rgba(214,170,63,0.38)',
  backgroundColor: '#1C1B17',
},

capacityChoiceIcon: {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: '#111113',
  borderWidth: 1,
  borderColor: 'rgba(214,170,63,0.22)',
},

capacityChoiceIconText: {
  color: '#E7C45A',
  fontSize: 18,
  fontWeight: '800',
},

capacityChoiceWords: {
  flex: 1,
  marginLeft: 15,
},

capacityChoiceTitle: {
  color: '#E7C45A',
  fontSize: 14,
  fontWeight: '900',
  letterSpacing: 1.4,
},

capacityChoiceCopy: {
  color: '#8B8B8F',
  fontSize: 13,
  marginTop: 4,
},

capacityChoiceArrow: {
  color: '#8A6A2B',
  fontSize: 28,
  marginLeft: 10,
},

capacityDismiss: {
  minHeight: 48,
  alignItems: 'center',
  justifyContent: 'center',
  marginTop: 4,
},

capacityDismissText: {
  color: '#626267',
  fontSize: 11,
  fontWeight: '800',
  letterSpacing: 1.6,
},
  goalItPlus: {
  width: 48,
  height: 48,
  borderRadius: 24,
  borderWidth: 1.5,
  borderColor: '#090909',
  alignItems: 'center',
  justifyContent: 'center',
  marginRight: 18,
},

  goalItPlusText: {
  color: '#090909',
  fontSize: 28,
  fontWeight: '700',
},

  goalItChevron: {
  color: '#090909',
  fontSize: 30,
  fontWeight: '700',
},

  
  
});
// The action-first TODAY presentation is intentionally separate from legacy
// goal-card styles; it does not affect Goal Journey or Milestone Workspace.
const n = StyleSheet.create({
  v52PrivateInsight:{marginHorizontal:18,marginTop:8,borderRadius:13,borderWidth:1,borderColor:'#665638',padding:12,backgroundColor:'#1D1C19',gap:5},
  v52InsightCopy:{fontSize:13,lineHeight:19,color:'#ECE6DB'},
  v52Motto:{color:'#F5F0E7',fontSize:19,fontWeight:'900',lineHeight:24,marginHorizontal:18,marginTop:15,marginBottom:10,letterSpacing:.35},
  v52GoalActions:{marginHorizontal:18,marginBottom:5},
  v52InsightRow:{flexDirection:'row',gap:8,marginHorizontal:18,marginTop:8},
  v52InsightButton:{flex:1,minHeight:50,backgroundColor:'#19191B',borderRadius:12,borderWidth:1,borderColor:'#45413A',padding:8,flexDirection:'row',alignItems:'center',gap:7},
  v52SmallTitle:{color:GOLD_BRIGHT,fontWeight:'900',fontSize:10},v52SmallCopy:{color:'#E0DCD3',fontSize:12,lineHeight:16,marginTop:2},
  v52MoveSection:{marginHorizontal:18,marginTop:4},
  v52VisualCard:{backgroundColor:'#19191B',borderRadius:15,borderWidth:1,borderColor:'#47423A',overflow:'hidden',flexDirection:'row',alignItems:'stretch',minHeight:116},
  v52VisualCardInner:{flexDirection:'row',alignItems:'stretch',minHeight:104},
  v52VisualCopy:{padding:12,flex:1,minWidth:0,justifyContent:'center',gap:3},
  v52CardTitle:{fontWeight:'900',fontSize:17,lineHeight:22,color:'#F6F3EB'},v52CardBody:{fontSize:12,lineHeight:17,color:'#C9C5BC'},
  v52CardPhoto:{width:'38%',minHeight:104,alignSelf:'stretch',backgroundColor:'#28241B'},
  v52IconArt:{width:66,minHeight:78,justifyContent:'center',alignItems:'center',backgroundColor:'#25221C'},
  v52ActionPill:{backgroundColor:'#E2B653',alignSelf:'flex-start',borderRadius:20,paddingHorizontal:12,minHeight:35,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:6,marginTop:6},
  v52ActionText:{fontWeight:'900',fontSize:11,color:'#18140C'},v52Link:{fontSize:12,fontWeight:'900',color:GOLD_BRIGHT,marginTop:4},
  v52Opportunity:{marginHorizontal:18,marginTop:10,backgroundColor:'#19191B',borderRadius:15,borderWidth:1,borderColor:'#47423A',overflow:'hidden'},
  v52CardActions:{flexDirection:'row',gap:8,paddingHorizontal:10,paddingTop:9},
  v52Primary:{minHeight:44,backgroundColor:'#E2B653',borderRadius:11,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,overflow:'hidden'},
  v52Secondary:{flex:1,minHeight:44,borderRadius:11,borderWidth:1,borderColor:'#967641',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,paddingHorizontal:4},
  v52SecondaryText:{color:GOLD_BRIGHT,fontWeight:'900',fontSize:11},v52Footnote:{fontSize:10,color:'#A7A297',paddingHorizontal:12,paddingVertical:8},
  v52MealRow:{flexDirection:'row',alignItems:'center',gap:10},v52MealAction:{minHeight:44,borderWidth:1,borderColor:'#967641',borderRadius:10,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:5},
  v52MealPhoto:{width:112,height:86,borderRadius:9,backgroundColor:'#28241B'},
  v52Circle:{marginHorizontal:18,marginTop:10,minHeight:81,backgroundColor:'#19191B',borderRadius:15,borderWidth:1,borderColor:'#47423A',padding:11,flexDirection:'row',alignItems:'center',gap:8},
  v52AvatarRow:{flexDirection:'row',alignItems:'center',gap:2},v52SelfPhoto:{width:36,height:36,borderRadius:18,borderWidth:1.5,borderColor:GOLD_BRIGHT,backgroundColor:'#2B251A',alignItems:'center',justifyContent:'center'},v52FriendPhoto:{width:30,height:30,borderRadius:15,borderWidth:1,borderColor:'#A98D55',overflow:'hidden'},
  v52UtilityPanel:{marginHorizontal:18,marginTop:10,marginBottom:10},
  homeTopShowcase: {flexDirection:'row',alignItems:'stretch',gap:10,marginHorizontal:18,marginTop:8},
  homeVegasWrap: {flex:1,minWidth:0},
  homeDiscoveryReady:{borderColor:'#FFE49A',shadowOpacity:.5,elevation:5},
  homeRevealGlow:{position:'absolute',left:-5,right:-5,top:-5,bottom:-5,borderRadius:28,borderWidth:3,borderColor:'#FFF1BC'},
  homeCircleAttention:{borderColor:'#F2C76C',backgroundColor:'#251B10',shadowColor:'#E5B84F',shadowOpacity:.35,shadowRadius:10,elevation:3},
  homeCircleUpdates:{position:'absolute',top:7,right:7,borderRadius:9,backgroundColor:'#EBC25E',paddingHorizontal:6,paddingVertical:3},
  homeCircleUpdatesText:{color:'#241708',fontSize:9,fontWeight:'900'},
  homeCheckinReady:{borderColor:'#E9C66F',shadowOpacity:.38,elevation:4},
  homeCheckinArrowReady:{width:48,height:48,borderRadius:24,borderWidth:2,borderColor:'#FFE8AC',shadowOpacity:.65,shadowRadius:13,elevation:5},
  homeVegasButton: {borderWidth:1.5,borderColor:'#F3CC72',borderRadius:16,backgroundColor:'#0B0B0B',
    paddingVertical:12,paddingHorizontal:12,overflow:'hidden',height:145,justifyContent:'space-between',
    shadowColor:'#C38F31',shadowOpacity:0.26,shadowRadius:11,elevation:3},
  homeVegasEarthImage: {position:'absolute',top:0,left:0,right:0,bottom:0,width:'100%',height:'100%'},
  homeVegasShade: {position:'absolute',top:0,left:0,right:0,bottom:0,backgroundColor:'rgba(12,7,2,0.12)'},
  homeVegasRevealPill: {alignSelf:'center',minWidth:111,minHeight:36,backgroundColor:'#EBC25E',borderRadius:22,
    paddingHorizontal:16,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,
    borderWidth:1,borderColor:'#FFE49A'},
  homeVegasRevealText: {color:'#211709',fontSize:12,fontWeight:'900',letterSpacing:0.8},
  homeCircleTile: {width:127,height:145,borderRadius:16,borderWidth:1,borderColor:'#A78345',
    backgroundColor:'#16120E',alignItems:'center',justifyContent:'center'},
  homeCheckinMain: {flexDirection:'row',alignItems:'center',gap:10,minHeight:78,paddingTop:5},
  homeCheckinArrow: {width:38,height:38,borderRadius:20,backgroundColor:'#EDC46A',
    borderWidth:1,borderColor:'#FFDB8A',alignItems:'center',justifyContent:'center',
    shadowColor:'#F8C767',shadowOpacity:.35,shadowRadius:10,elevation:3},
  homeCheckinUtilities: {borderTopWidth:1,borderTopColor:'rgba(241,202,119,.35)',
    paddingTop:8,marginTop:7,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  homeCheckinUtilityRight: {flexDirection:'row',alignItems:'center',gap:7},
  homeCheckinInvitation: {fontSize:9,fontWeight:'900',color:'#F3D393',letterSpacing:.6},
  homeCheckinScene: {position:'absolute',left:0,top:0,width:'100%',height:'100%'},
  homeCheckinShade: {position:'absolute',left:0,top:0,right:0,bottom:0},
  homeCheckinShadeMorning: {backgroundColor:'rgba(15,10,6,.64)'},
  homeCheckinShadeMidday: {backgroundColor:'rgba(14,10,8,.69)'},
  homeCheckinShadeEvening: {backgroundColor:'rgba(11,9,12,.65)'},
  homeCheckinGoldEdge: {position:'absolute',left:0,top:12,bottom:12,width:3,
    backgroundColor:'#EBC266',borderRadius:3},
  homeCheckinLabelRow: {flexDirection:'row',alignItems:'center',gap:7,minHeight:24},
  homeCheckinMomentIcon: {width:27,height:27,borderRadius:14,borderWidth:1,
    borderColor:'rgba(242,207,122,.75)',backgroundColor:'rgba(35,25,15,.74)',
    alignItems:'center',justifyContent:'center'},
  homeCheckinSaved: {flexDirection:'row',alignItems:'center',gap:2,paddingHorizontal:6,
    minHeight:19,borderRadius:10,borderWidth:1,borderColor:'rgba(235,194,101,.50)',
    backgroundColor:'rgba(31,24,13,.75)'},
  homeCheckinSavedText: {fontSize:8,fontWeight:'900',color:'#F7DCA4',letterSpacing:.2},
  homeVegasTopLine: {flexDirection:'row',alignItems:'center',gap:6},
  homeVegasLabel: {color:'#FFF0BD',fontSize:11,fontWeight:'900',letterSpacing:2.2,
    textShadowColor:'#000000',textShadowRadius:7},
  homeVegasCenterRow: {flexDirection:'row',alignItems:'center',gap:10,marginTop:13},
  homeVegasSeal: {width:48,height:48,borderRadius:24,borderWidth:3,borderColor:'#FFF0B8',backgroundColor:'#E9B94F',
    alignItems:'center',justifyContent:'center'},
  homeVegasHeadline: {color:'#FFF8DF',fontSize:16,fontWeight:'900',lineHeight:19},
  homeVegasSubtext: {color:'#E1CDA5',fontSize:10,lineHeight:14,marginTop:3},
  homeVegasFooter: {flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7,
    borderTopWidth:1,borderTopColor:'#71532C',paddingTop:9,marginTop:10},
  homeVegasAction: {color:'#FFE8B0',fontSize:10,fontWeight:'900',letterSpacing:0.9},
  homeTopDivider: {height:1,backgroundColor:'#5B482C',marginTop:13,marginBottom:11},
  homeDailyRow: {flexDirection:'row',alignItems:'center',gap:8},
  homeDailyPress: {flex:1,minWidth:0,minHeight:70,justifyContent:'center'},
  homeDailyEyebrow: {color:'#F6D590',fontSize:9,fontWeight:'900',letterSpacing:1.1,
    textShadowColor:'#000000',textShadowRadius:6},
  homeDailyTitle: {color:'#FFF7E5',fontSize:18,lineHeight:24,fontWeight:'900',marginTop:5,
    textShadowColor:'#000000',textShadowRadius:8},
  homeDailyHint: {color:'#E2D2B5',fontSize:11,marginTop:4,
    textShadowColor:'#000000',textShadowRadius:7},
  homeDailyUtilities: {alignItems:'flex-end',gap:6},
  homeDailyReminder: {height:33,width:36,alignItems:'center',justifyContent:'center'},
  homeDailyEnergy: {minHeight:32,borderColor:'#BF964F',borderWidth:1,borderRadius:17,
    paddingHorizontal:10,backgroundColor:'rgba(18,13,9,.64)',
    flexDirection:'row',gap:5,alignItems:'center',justifyContent:'center'},
  homeDailyEnergyText: {color:'#F7D899',fontSize:9,fontWeight:'900'},
  homeEveningStrip: {marginHorizontal:18,marginTop:12,borderRadius:14,padding:9,
    backgroundColor:'#171510',borderColor:'#58462C',borderWidth:1,
    flexDirection:'row',gap:10,alignItems:'center'},
  homeEveningThumb: {width:51,height:51,borderRadius:10},
  homeEveningEyebrow: {fontSize:9,fontWeight:'900',color:'#E6BC6B'},
  homeEveningTitle: {fontSize:14,fontWeight:'800',color:'#FFF3DE',marginTop:2},
  homeEveningHint: {fontSize:11,color:'#C8BCAE',marginTop:3},
  homeCheckinSplit: {flexDirection:'row',alignItems:'center',gap:7},
  homeCheckinLeft: {flex:1,minWidth:0},
  homeReminderButton: {width:26,height:27,alignItems:'center',justifyContent:'center'},
  homeCircleButton: {width:94,minHeight:132,alignItems:'center',justifyContent:'center'},
  homeCircleOrbit: {width:86,height:86,alignItems:'center',justifyContent:'center'},
  homeCircleOrbitRing: {position:'absolute',height:60,width:60,borderRadius:30,borderWidth:1,borderColor:'#926C36'},
  homeCircleCenter: {height:34,width:34,borderRadius:17,borderColor:'#F1BF5D',borderWidth:2,
    backgroundColor:'#3C2A17',alignItems:'center',justifyContent:'center',overflow:'hidden'},
  homeCircleCaption: {color:'#E3BA6D',fontSize:10,fontWeight:'900',letterSpacing:0.4,marginTop:5},
  homeCheckinCard: {marginHorizontal:18,marginTop:12,borderWidth:1.3,borderColor:'#B18B4E',
    borderRadius:17,backgroundColor:'#17130E',paddingHorizontal:14,paddingVertical:11,
    overflow:'hidden',shadowColor:'#9A6E28',shadowOpacity:.18,shadowRadius:9,elevation:2},
  homeCheckinTop: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  homeCheckinEyebrow: {color:'#E4BF74',fontWeight:'900',fontSize:9,letterSpacing:0.55,flexShrink:1},
  homeCheckinAction: {flexDirection:'row',alignItems:'center',gap:9,marginTop:8,minHeight:66},
  homeCheckinTitle: {color:'#FFF6E6',fontWeight:'900',fontSize:18,lineHeight:23},
  homeCheckinSubtext: {color:'#C3B5A0',fontSize:12,lineHeight:18,marginTop:4},
  homeCheckinCapacity: {fontSize:10,fontWeight:'800',color:'#E8BE69',marginTop:5},
  homeDiscoveryCard: {marginHorizontal:18,marginTop:13,borderWidth:1,borderColor:'#A17B39',borderRadius:21,backgroundColor:'#17140F',padding:13,overflow:'hidden'},
  homeDiscoveryTop: {flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:10},
  homeDiscoveryEyebrow: {color:'#F0C46C',fontWeight:'900',fontSize:10,letterSpacing:0.5,flexShrink:1},
  homeDiscoveryDay: {color:'#AC9060',fontSize:8,fontWeight:'800'},
  homeDiscoveryImage: {width:'100%',height:155,borderRadius:14,backgroundColor:'#2B2118'},
  homeDiscoveryTitle: {color:'#FFF6E7',fontWeight:'900',fontSize:20,lineHeight:25,marginTop:10},
  homeDiscoverySubtext: {color:'#CABDAC',fontSize:12,lineHeight:18,marginTop:5},
  homeDiscoveryButton: {marginTop:12,backgroundColor:'#EBC15A',borderRadius:13,minHeight:49,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  homeDiscoveryButtonText: {fontWeight:'900',fontSize:12,color:'#1C160B',letterSpacing:0.4},
  homeGoalsCard: {marginHorizontal:18,marginTop:12,padding:13,backgroundColor:'#151412',borderRadius:17,borderWidth:1,borderColor:'#6D542F'},
  homeGoalsHeader: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:9},
  // The two brand-reference buttons are real Pressables with responsive, equal tap areas.
  // Artwork comes directly from the user's supplied metallic-gold button designs.
  homeGoalsPill: {flex:1,minWidth:0,minHeight:52,height:52,alignItems:'center',justifyContent:'center',borderRadius:27,overflow:'hidden'},
  homeGoalsPillArt: {width:'100%',height:'100%'},
  homeGoalsLink: {flex:1,minHeight:45,flexDirection:'row',alignItems:'center',gap:7},
  homeGoalsLabel: {fontSize:14,fontWeight:'900',color:'#F6D48C',flex:1},
  homeGoalItShortcut: {minHeight:44,borderRadius:12,backgroundColor:'#E4B752',flexDirection:'row',alignItems:'center',paddingHorizontal:11,gap:3},
  homeGoalItShortcutText: {fontWeight:'900',fontSize:12,color:'#1D1609'},
  homeCurrentMove: {borderTopWidth:1,borderTopColor:'#443822',paddingTop:11,marginTop:7,flexDirection:'row',alignItems:'center',gap:10,minHeight:67},
  homeCurrentMoveEyebrow: {fontSize:10,color:'#E9BD67',fontWeight:'900',letterSpacing:0.6},
  homeCurrentMoveGoal: {fontSize:12,fontWeight:'800',color:'#F4E9D1',marginTop:4},
  homeCurrentMoveTitle: {fontSize:14,lineHeight:20,fontWeight:'800',color:'#FFFFFF',marginTop:3},
  homeGoalsEmpty: {color:'#AFA79A',fontSize:12,paddingVertical:7},
  homeAllTodayLink: {borderTopWidth:1,borderTopColor:'#443822',marginTop:10,paddingTop:11,flexDirection:'row',justifyContent:'center',gap:7,alignItems:'center',minHeight:33},
  homeAllTodayText: {fontSize:10,fontWeight:'900',color:'#E4B855'},
  // All-day check-in + optional Discovery in one place above Today Plans.
  dailyCheckinCard: {marginHorizontal:19,marginTop:12,borderRadius:19,borderWidth:1,borderColor:'#795C31',backgroundColor:'#17140F',padding:12,overflow:'hidden'},
  dailyCheckinTop: {flexDirection:'row',alignItems:'center',gap:12},
  dailyCheckinArt: {width:96,height:96,borderRadius:13},
  dailyCheckinDayArt: {width:96,height:96,borderRadius:13,backgroundColor:'#292218',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#AE7D35'},
  dailyCheckinProgressNumber: {fontSize:28,fontWeight:'900',color:'#F9DD9C',lineHeight:31},
  dailyCheckinProgressLabel: {fontSize:8,fontWeight:'900',color:'#D8BD88',letterSpacing:0.4},
  dailyCheckinText: {flex:1,minWidth:0},
  dailyCheckinEyebrow: {color:'#DFB762',fontWeight:'900',fontSize:9,letterSpacing:0.75},
  dailyCheckinTitle: {color:'#FFF5DE',fontWeight:'900',fontSize:17,lineHeight:21,marginTop:5},
  dailyCheckinDetail: {color:'#BDB2A0',fontSize:11,lineHeight:15,marginTop:5},
  dailyCheckinButton: {marginTop:11,minHeight:43,borderRadius:12,backgroundColor:'#E9C46C',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  dailyCheckinButtonText: {color:'#261B0B',fontWeight:'900',fontSize:11,letterSpacing:0.5},
  checkinDiscoveryRow: {borderTopWidth:1,borderTopColor:'#564229',marginTop:9,paddingTop:9,flexDirection:'row',alignItems:'center',gap:10,paddingBottom:1,minHeight:65},
  checkinDiscoveryPhoto: {width:77,height:57,borderRadius:9,borderWidth:1,borderColor:'#8C6732'},
  discoveryDetail: {marginTop:16,borderRadius:16,borderWidth:1,borderColor:'#745831',backgroundColor:'#211B13',padding:13,overflow:'hidden'},
  discoveryDetailEyebrow: {color:'#E4B966',fontWeight:'900',fontSize:10,letterSpacing:0.9,marginBottom:10},
  discoveryDetailPhoto: {width:'100%',height:145,borderRadius:12},
  discoveryDetailTitle: {color:'#FFF3D8',fontSize:19,fontWeight:'900',lineHeight:24,marginTop:10},
  discoveryDetailHook: {color:'#E0D5C3',fontSize:12,lineHeight:18,marginTop:5},
  discoveryPaceNote: {color:'#EDC774',fontSize:11,lineHeight:17,marginTop:11},
  discoveryDetailBody: {color:'#C9C0B4',fontSize:12,lineHeight:19,marginTop:9},
  discoveryChoiceRow: {flexDirection:'row',gap:9,marginTop:14},
  discoveryYes: {flex:1,minHeight:43,borderRadius:12,backgroundColor:'#EAC467',alignItems:'center',justifyContent:'center'},
  discoveryYesText: {fontSize:11,fontWeight:'900',color:'#211606'},
  discoveryNo: {flex:0.8,minHeight:43,borderRadius:12,borderColor:'#927144',borderWidth:1,alignItems:'center',justifyContent:'center'},
  discoveryNoText: {fontSize:11,fontWeight:'800',color:'#F4D99E'},
  discoveryChoiceHint: {fontSize:10,color:'#AFA18B',lineHeight:15,marginTop:9},
  discoverySkipped: {flexDirection:'row',gap:7,alignItems:'center',padding:9,marginTop:12,backgroundColor:'#312618',borderRadius:12},
  discoverySkippedText: {fontSize:10,color:'#D7C9AF',lineHeight:15,flex:1},
  discoveryUndo: {fontSize:10,fontWeight:'800',color:'#EAC467'},
  discoveryAnother: {minHeight:40,marginTop:12,borderRadius:12,borderColor:'#7B5E32',borderWidth:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,padding:9},
  discoveryAnotherText: {fontSize:10,fontWeight:'900',color:'#F0D394'},
  discoveryError: {color:'#F09A81',fontSize:11,marginTop:8},
  checkinPaceBlock: {marginTop:16,borderWidth:1,borderColor:'#68522F',borderRadius:13,padding:11,backgroundColor:'#272116'},
  checkinPaceTitle: {fontWeight:'900',fontSize:11,color:'#E8C979',letterSpacing:0.5},
  checkinPaceChoices: {flexDirection:'row',gap:8,marginTop:10},
  checkinPaceChip: {flex:1,minHeight:39,borderRadius:11,borderWidth:1,borderColor:'#8F7041',alignItems:'center',justifyContent:'center'},
  checkinPaceChipActive: {backgroundColor:'#E9C46C',borderColor:'#F5D685'},
  checkinPaceChipText: {fontWeight:'900',fontSize:11,color:'#EED49C'},
  checkinPaceChipTextActive: {color:'#211708'},
  checkinPaceHelp: {fontSize:10,lineHeight:15,color:'#B7AA96',marginTop:9},
  checkinNextMove: {fontSize:11,color:'#F6E0B2',marginTop:12,lineHeight:16},
  checkinDiscoveryEyebrow: {color:'#D8B56A',fontWeight:'900',fontSize:9,letterSpacing:0.35},
  checkinDiscoveryTitle: {color:'#F5E9CE',fontWeight:'800',fontSize:12,marginTop:3},

  // Crown/gold hero. Modifies the TODAY landing only; Goal Creation stays intact.
  heroShell: {marginHorizontal:18,marginTop:7,borderWidth:1,borderColor:'#88642F',borderRadius:26,backgroundColor:'#17140F',paddingTop:17,paddingHorizontal:15,paddingBottom:12,overflow:'hidden',shadowColor:'#D4A748',shadowOpacity:0.2,shadowRadius:18,elevation:5},
  heroHalo: {position:'absolute',right:-73,top:-100,width:240,height:240,borderRadius:120,backgroundColor:'rgba(215,166,67,0.12)'},
  heroSheen: {position:'absolute',left:22,right:35,top:0,height:2,backgroundColor:'#DBAF58',opacity:0.7},
  heroTopRow: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:128},
  heroWords: {flex:1,paddingRight:5},
  heroGreeting: {color:'#CEB98B',fontSize:10,fontWeight:'900',letterSpacing:1.2},
  heroHeadline: {color:'#FCF7E9',fontSize:25,fontWeight:'900',lineHeight:31,letterSpacing:-0.75,marginTop:10},
  heroHeadlineGold: {color:'#F6CA62'},
  heroPromise: {color:'#B59C6B',fontSize:8.5,fontWeight:'900',letterSpacing:0.95,marginTop:10},
  heroCircle: {width:105,minHeight:120,alignItems:'center',justifyContent:'center'},
  heroOrbit: {width:100,height:100,alignItems:'center',justifyContent:'center'},
  heroOrbitRing: {position:'absolute',height:76,width:76,borderRadius:38,borderWidth:1,borderColor:'#926C36'},
  heroOrbitCenter: {height:38,width:38,borderRadius:19,borderColor:'#F1BF5D',borderWidth:2,backgroundColor:'#3C2A17',alignItems:'center',justifyContent:'center',overflow:'hidden'},
  heroCircleCaption: {color:'#E3BA6D',fontSize:9,fontWeight:'900',letterSpacing:0.6,marginTop:3},
  heroRule: {height:1,backgroundColor:'#574529',marginVertical:13},
  heroPaceRow: {paddingHorizontal:0,marginTop:0,gap:6,flexWrap:'nowrap'},
  heroPaceHint: {color:'#A8926C',fontSize:9,fontWeight:'800',letterSpacing:0.7},
  // Compact premium capsules: original GOAL IT image, matching Goals action.
  heroActionsCompact: {flexDirection:'row',alignItems:'center',gap:9,marginTop:13},
  // Twin gold-rim capsule, visually paired with the existing GOAL IT artwork.
  // The goal count remains real and the original picker stays untouched.
  heroGoalsCompact: {
    flex: 1, height: 49, padding: 2, borderRadius: 26,
    backgroundColor: '#E6BC62', borderWidth: 1, borderColor: '#FFE6AC',
    shadowColor: '#F1C768', shadowOpacity: 0.29, shadowRadius: 9,
    shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  heroGoalsInner: {
    flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: 5, paddingHorizontal: 6, borderRadius: 23, borderWidth: 1,
    borderColor: '#86642D', backgroundColor: '#11100D', overflow: 'hidden',
  },
  heroGoalsTopGlimmer: {
    position: 'absolute', top: 1, left: 12, right: 12,
    height: 1, backgroundColor: '#F4D590', opacity: 0.65,
  },
  heroGoalsCompactLabel: {
    fontWeight: '900', fontSize: 12.5, color: '#FFF5DE', letterSpacing: 0.35,
    flexShrink: 1, textAlign: 'center',
  },
  heroGoalsMiniCount: {
    minWidth: 21, height: 21, borderRadius: 11,
    backgroundColor: '#E4B857', borderWidth: 1, borderColor: '#FFE9AD',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  heroGoalsMiniCountText: {fontWeight: '900', fontSize: 11, color: '#201707'},
  heroGoalItCompact: {flex:1,height:49,justifyContent:'center',alignItems:'center'},
  heroGoalItCompactArt: {width:'100%',height:48},
  // Small, visible next meal directly below the hero; always accessible.
  nextMealStrip: {marginHorizontal:18,marginTop:10,borderRadius:15,borderWidth:1,borderColor:'#47423A',backgroundColor:'#19191B',paddingHorizontal:10,paddingVertical:9,gap:9,minHeight:69},
  nextMealIcon: {width:34,height:34,borderRadius:12,backgroundColor:'#2A2419',borderWidth:1,borderColor:'#67512F',alignItems:'center',justifyContent:'center'},
  nextMealTextArea: {flex:1,justifyContent:'center',minWidth:0},
  nextMealEyebrow: {color:'#E5BF72',fontSize:9,fontWeight:'900',letterSpacing:0.5},
  nextMealTitle: {color:'#FFF4DD',fontSize:13,fontWeight:'900',marginTop:3},
  nextMealMeta: {color:'#BDB29F',fontSize:10,marginTop:3},
  nextMealOpen: {borderRadius:14,borderWidth:1,borderColor:'#926F36',paddingHorizontal:8,minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:1},
  nextMealOpenText: {color:'#F0CB7A',fontSize:9,fontWeight:'900',letterSpacing:0.2},
  heroActions: {flexDirection:'row',gap:10,marginTop:15},
  heroGoalsButton: {flex:1,minHeight:112,borderWidth:1,borderColor:'#B4863F',borderRadius:17,backgroundColor:'#282118',padding:12,justifyContent:'center',alignItems:'flex-start'},
  heroGoalsIcon: {height:29,width:32,alignItems:'center',justifyContent:'center',marginBottom:5},
  heroGoalsLabel: {color:'#FFE6AA',fontSize:17,fontWeight:'900',letterSpacing:0.5},
  heroCount: {position:'absolute',top:11,right:12,backgroundColor:'#423015',borderWidth:1,borderColor:'#8B6833',paddingHorizontal:9,paddingVertical:4,borderRadius:18},
  heroCountText: {fontSize:12,color:'#FFE4A5',fontWeight:'900'},
  heroActionSub: {fontSize:9,color:'#C9AA6C',fontWeight:'900',letterSpacing:0.5,marginTop:6},
  heroGoalItButton: {flex:1,minHeight:112,borderWidth:1,borderColor:'#FFE9A7',borderRadius:17,backgroundColor:'#E2B64F',padding:10,alignItems:'center',justifyContent:'center',shadowColor:'#F4D486',shadowOpacity:0.25,shadowRadius:11,elevation:3},
  heroCrownMedallion: {width:38,height:38,borderRadius:20,backgroundColor:'#241B0E',borderWidth:1,borderColor:'#8D662B',alignItems:'center',justifyContent:'center',marginBottom:5},
  heroCrownImage: {width:31,height:31},
  heroGoalItLabel: {color:'#1B150A',fontSize:18,fontWeight:'900',letterSpacing:1.1},
  heroGoalItSub: {fontSize:8.5,color:'#3D2B0F',fontWeight:'900',letterSpacing:0.45,marginTop:4},
  heroCheckinLink: {flexDirection:'row',alignItems:'center',gap:8,borderTopWidth:1,borderTopColor:'#514027',paddingTop:12,marginTop:13,minHeight:34},
  heroCheckinText: {color:'#E5CCA0',fontSize:11,fontWeight:'900',letterSpacing:0.5,flex:1},
  heroCheckinStatus: {fontSize:10,color:'#F2CC78',fontWeight:'900'},
  checkinBackdrop: {flex:1,justifyContent:'center',padding:17,backgroundColor:'#000000DD'},
  checkinSettingsSheet: {backgroundColor:'#17140F',borderRadius:23,borderWidth:1,borderColor:'#916C38',padding:17,maxHeight:'89%'},
  middaySheet: {backgroundColor:'#17140F',borderRadius:23,borderWidth:1,borderColor:'#916C38',padding:17,maxHeight:'90%'},
  middayCinematicHeader: {height:137,borderRadius:15,borderWidth:1,
    borderColor:'#AF8643',backgroundColor:'#1A140D',overflow:'hidden',
    justifyContent:'space-between',padding:13,marginBottom:5},
  middayCinematicImage: {position:'absolute',top:0,left:0,width:'100%',height:'100%'},
  middayCinematicShade: {position:'absolute',top:0,left:0,right:0,bottom:0,
    backgroundColor:'rgba(9,7,6,.57)'},
  middayCinematicTop: {flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  middayCinematicBadge: {flexDirection:'row',alignItems:'center',gap:7,
    borderWidth:1,borderColor:'rgba(244,206,118,.7)',backgroundColor:'rgba(18,12,7,.55)',
    borderRadius:16,paddingHorizontal:9,minHeight:28},
  middayCinematicEyebrow: {color:'#FFE2A0',fontWeight:'900',letterSpacing:.8,fontSize:10},
  middayCinematicPortrait: {width:32,height:32,borderRadius:16,borderWidth:1.5,borderColor:'#E8C273'},
  middayCinematicTitle: {fontSize:21,lineHeight:25,fontWeight:'900',color:'#FFF5D9',
    textShadowColor:'#000',textShadowRadius:8},
  middayCinematicSub: {fontSize:11,color:'#F6E4C2',marginTop:4,
    textShadowColor:'#000',textShadowRadius:7},
  middayInMotion: {flexDirection:'row',gap:12,alignItems:'center',paddingBottom:10},
  middayInMotionIcon: {width:53,height:53,borderRadius:28,backgroundColor:'#392916',borderWidth:1,borderColor:'#C3954E',alignItems:'center',justifyContent:'center'},
  middayDoneItem: {color:'#F7E8C6',fontSize:12,marginTop:8,lineHeight:18},
  middaySummaryHint: {color:'#BEB29F',fontSize:11,lineHeight:17,marginTop:7},
  middayWriteTitle: {color:'#F2CB76',fontWeight:'900',fontSize:11,letterSpacing:0.7,marginTop:9},
  middayWriteHint: {color:'#C8BEAF',fontSize:12,lineHeight:19,marginTop:6},
  middayNoteInput: {minHeight:112,maxHeight:250,borderWidth:1,borderColor:'#99713A',borderRadius:13,backgroundColor:'#27221C',color:'#FFF5E1',fontSize:14,lineHeight:21,padding:12,marginTop:10},
  middayPrivacy: {color:'#AFA18B',fontSize:10,lineHeight:15,marginTop:8},
  middayNextBlock: {backgroundColor:'#222019',padding:12,borderRadius:12,marginTop:14},
  middayPaceButton: {flexDirection:'row',alignItems:'center',gap:8,paddingVertical:12,paddingHorizontal:8,marginTop:12},
  middayPaceText: {color:'#E2C389',fontSize:12,fontWeight:'800',flex:1},
  checkinModalIcon: {width:44,height:44,borderRadius:22,borderWidth:1,borderColor:'#7B602D',backgroundColor:'#292117',alignItems:'center',justifyContent:'center',marginBottom:9},
  checkinEyebrow: {color:'#E2BA67',fontSize:10,fontWeight:'900',letterSpacing:1.2,marginTop:5},
  checkinHeading: {color:'#FFF7E8',fontSize:23,fontWeight:'900',marginTop:7},
  checkinDescription: {color:'#D4C9B7',fontSize:12,lineHeight:18,marginTop:8,marginBottom:8},
  checkinChoice: {backgroundColor:'#252019',borderWidth:1,borderColor:'#5D482A',borderRadius:15,padding:12,marginTop:10},
  checkinChoiceHeading: {flexDirection:'row',gap:9,alignItems:'center'},
  checkinChoiceTitle: {fontSize:12,fontWeight:'900',letterSpacing:1.1,color:'#F2D18B'},
  checkinChoiceHelper: {color:'#BFB3A1',fontSize:11,marginTop:3},
  checkinStatusBadge: {borderWidth:1,borderColor:'#665536',paddingHorizontal:8,paddingVertical:4,borderRadius:12},
  checkinStatusBadgeOn: {backgroundColor:'#EBC66D',borderColor:'#EBC66D'},
  checkinBadgeText: {fontWeight:'900',fontSize:10,color:'#A9A197'},
  checkinTimeControls: {flexDirection:'row',gap:6,alignItems:'center',flexWrap:'wrap',marginTop:12},
  checkinHourControl: {width:30,height:32,borderWidth:1,borderColor:'#79613C',borderRadius:8,alignItems:'center',justifyContent:'center'},
  checkinTimeText: {minWidth:75,textAlign:'center',fontSize:12,fontWeight:'900',color:'#FFF6E5'},
  checkinEnable: {borderRadius:9,backgroundColor:'#D7AC50',paddingHorizontal:11,minHeight:32,alignItems:'center',justifyContent:'center'},
  checkinEnableText: {color:'#211909',fontSize:10,fontWeight:'900'},
  checkinDisable: {borderRadius:8,borderWidth:1,borderColor:'#6F5634',minHeight:32,paddingHorizontal:8,alignItems:'center',justifyContent:'center'},
  checkinDisableText: {color:'#EFC985',fontSize:10,fontWeight:'900'},
  checkinFootnote: {fontSize:10,lineHeight:15,color:'#9F9584',textAlign:'center',marginTop:14},
  checkinDone: {backgroundColor:'#DDB65C',borderRadius:12,alignItems:'center',justifyContent:'center',minHeight:44,marginTop:14},
  checkinDoneText: {color:'#261B08',fontWeight:'900',letterSpacing:0.8},
  middaySummary: {backgroundColor:'#252019',borderWidth:1,borderColor:'#5D482A',borderRadius:13,padding:13,marginVertical:13},
  middaySummaryValue: {fontWeight:'900',fontSize:18,color:'#F9DC9A'},
  middaySummaryLabel: {color:'#B7A58B',fontSize:10,fontWeight:'900',letterSpacing:0.6,marginTop:4},
  checkinPrimaryButton: {backgroundColor:'#DDB65C',borderRadius:11,minHeight:45,alignItems:'center',justifyContent:'center',marginTop:8},
  checkinPrimaryText: {color:'#261B08',fontWeight:'900',fontSize:12},
  checkinSecondaryButton: {borderWidth:1,borderColor:'#88642F',borderRadius:11,minHeight:42,alignItems:'center',justifyContent:'center',marginTop:10},
  checkinSecondaryText: {color:'#F3CA79',fontWeight:'900',fontSize:11},

  quickGoalsButton: { marginHorizontal:24, marginTop:10, borderWidth:1, borderColor:'#947039', backgroundColor:'#1C1811', borderRadius:13, paddingHorizontal:13, minHeight:46, flexDirection:'row', alignItems:'center', gap:9 },
  quickGoalsText: {color:'#FFE3A0',fontSize:12,fontWeight:'900',letterSpacing:1.1},
  quickGoalsHint: {color:'#D9BF83',fontSize:10,fontWeight:'800',letterSpacing:0.7},
  paceRow: { marginTop: 16, paddingHorizontal: 24, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  pacePill: { flexDirection: 'row', gap: 8, alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: '#3C3424', borderRadius: 99, backgroundColor: '#181716' },
  paceText: { color: '#E8C36A', fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  // Exact branded black/gold pill artwork; 48pt touch target.
  compactGoalIt: { width: 148, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  compactGoalItArt: { width: 148, height: 44 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, marginTop: 24, marginBottom: 14 },
  sectionEyebrow: { color: '#E8C36A', fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  sectionSub: { color: '#AFAFAF', fontSize: 13, marginTop: 5 },
  quietCard: { marginHorizontal: 24, borderRadius: 20, borderWidth: 1, borderColor: '#363026', backgroundColor: '#151411', padding: 20, gap: 10 },
  quietTitle: { color: '#F4F1EA', fontSize: 21, fontWeight: '800' },
  quietBody: { color: '#BABABA', fontSize: 14, lineHeight: 21 },
  quietLink: { alignSelf: 'flex-start', paddingTop: 10, paddingBottom: 5 },
  quietLinkText: { color: '#E8C36A', fontSize: 12, fontWeight: '900' },
  compactEmpty: { marginHorizontal: 24, paddingVertical: 12, gap: 7 },
  focusArtwork: { width: '100%', height: 116, borderRadius: 13, backgroundColor: '#29241A' },
  discoverySection: { marginHorizontal: 24, marginTop: 23, gap: 10 },
  discoveryCard: { overflow: 'hidden', borderRadius: 19, borderWidth: 1, borderColor: '#62502C', backgroundColor: '#191713' },
  discoveryImage: { width: '100%', height: 146, backgroundColor: '#29241A' },
  discoveryCopy: { padding: 15, gap: 7 },
  discoveryKicker: { color: '#DDBA65', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  discoveryTitle: { color: '#FFFFFF', fontSize: 19, lineHeight: 25, fontWeight: '900' },
  discoveryBody: { color: '#C4BFB5', fontSize: 13, lineHeight: 19 },
  discoveryAction: { color: '#F0D06A', fontSize: 11, fontWeight: '900', marginTop: 5 },
  focusCard: { marginHorizontal: 24, marginBottom: 13, borderRadius: 22, borderWidth: 1, borderColor: '#755E2B', backgroundColor: '#191713', padding: 17, gap: 13 },
  focusTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  purposeIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#29241A', borderWidth: 1, borderColor: '#483A20' },
  focusKicker: { color: '#D8B24A', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  focusGoal: { color: '#F4F1EA', fontSize: 16, lineHeight: 22, fontWeight: '800', marginTop: 4 },
  focusTime: { color: '#E8C36A', fontSize: 11, fontWeight: '800', maxWidth: 86, textAlign: 'right' },
  focusAction: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', lineHeight: 27, marginTop: 4 },
  focusStage: { color: '#AFAFAF', fontSize: 12, lineHeight: 18 },
  focusButton: { backgroundColor: '#D8B24A', borderRadius: 12, minHeight: 52, alignItems: 'center', justifyContent: 'center', padding: 12 },
  focusButtonText: { color: '#101010', fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  focusLinks: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 9, paddingTop: 1 },
  linkText: { color: '#E8C36A', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  mutedLink: { color: '#A6A6A6', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  secondarySection: { marginHorizontal: 24, marginTop: 22 },
  disclosure: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#312C24' },
  disclosureLabel: { color: '#E5E2DC', fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  completedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: '#2A2721' },
  completedTitle: { color: '#F0EDE6', fontSize: 14, fontWeight: '800' },
  completedSubtitle: { color: '#A3A3A3', fontSize: 12, marginTop: 4, lineHeight: 17 },
  otherRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#2B2924' },
  otherTitle: { color: '#EEEEEE', fontSize: 15, fontWeight: '800' },
  otherSubtitle: { color: '#9F9F9F', fontSize: 12, marginTop: 4, lineHeight: 17 },
  choosePill: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 99, borderWidth: 1, borderColor: '#6B572C' },
  chooseText: { color: '#D8B24A', fontSize: 10, fontWeight: '900' },
  emptyOther: { color: '#AAAAAA', fontSize: 12, paddingVertical: 16 },
  bottomActions: { paddingHorizontal: 18, marginTop: 12,marginBottom:8 },
  toolsPanel: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(214,170,63,0.29)',
    backgroundColor: '#151411',
    overflow: 'hidden',
  },
  toolsHeader: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 12,
  },
  toolsIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#292317',
    borderWidth: 1,
    borderColor: 'rgba(214,170,63,0.25)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolsHeaderText: { flex: 1, gap: 3 },
  toolsTitle: { color: '#E8C36A', fontSize: 12, fontWeight: '900', letterSpacing: 1.1 },
  toolsSubtitle: { color: '#AFA8A0', fontSize: 12 },
  quickToolRow: {flexDirection:'row',gap:6,paddingHorizontal:10,paddingBottom:12},
  quickToolButton: {flex:1,minWidth:0,minHeight:60,borderWidth:1,borderColor:'#68532E',borderRadius:12,
    backgroundColor:'#211B13',alignItems:'center',justifyContent:'center',gap:5},
  quickToolLabel: {color:'#EDE0BC',fontSize:9,fontWeight:'800',letterSpacing:0.2},
  toolsExpanded: { borderTopWidth: 1, borderTopColor: '#3A3225', paddingHorizontal: 14, paddingVertical: 3 },
  toolItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 9 },
  toolItemIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: '#211D16',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolItemCopy: { flex: 1, gap: 3 },
  toolItemTitle: { color: '#F4F1EA', fontSize: 14, fontWeight: '800' },
  toolItemDetail: { color: '#AFA8A0', fontSize: 11 },
  toolDivider: { height: 1, backgroundColor: '#302B24', marginLeft: 51 },
});

// TODAY hero additions: isolated styling; original scheduling and tools remain untouched.
const heroV2 = StyleSheet.create({
  subtitle:{color:'#B4A68A',fontSize:11,letterSpacing:1.8,marginTop:8,marginBottom:12,marginHorizontal:24,fontWeight:'700'},
  identityRow:{marginHorizontal:24,marginBottom:14,flexDirection:'row',alignItems:'center',gap:12,padding:11,borderRadius:16,backgroundColor:'#171613',borderWidth:1,borderColor:'#3B3222'},
  portrait:{width:53,height:53,borderRadius:27,borderWidth:1.5,borderColor:GOLD,alignItems:'center',justifyContent:'center',overflow:'hidden',backgroundColor:'#252119'},
  portraitImage:{width:'100%',height:'100%'},
  eyebrow:{fontSize:10,fontWeight:'900',letterSpacing:1.2,color:GOLD_BRIGHT},
  reminder:{fontSize:13,color:'#E7E1D5',lineHeight:19,marginTop:4},
  circleCard:{marginHorizontal:24,marginTop:18,marginBottom:5,borderWidth:1,borderColor:'#4A3B23',borderRadius:19,backgroundColor:'#141311',padding:14},
  circleHeader:{flexDirection:'row',alignItems:'center'},
  circleHint:{fontSize:12,color:'#AAA49A',marginTop:4},
  orbit:{height:145,alignSelf:'center',width:250,alignItems:'center',justifyContent:'center'},
  orbitRing:{width:115,height:115,borderRadius:60,borderWidth:1.5,borderColor:'#80602B',position:'absolute'},
  orbitCenter:{width:72,height:72,borderRadius:36,borderWidth:2.5,borderColor:GOLD,alignItems:'center',justifyContent:'center',overflow:'hidden',backgroundColor:'#332817'},
  centerImage:{width:'100%',height:'100%'},
  orbitPerson:{position:'absolute',borderWidth:1.5,borderColor:GOLD,alignItems:'center',justifyContent:'center',overflow:'hidden',backgroundColor:'#27231C'},
  circleAction:{alignSelf:'center',paddingVertical:10},
  circleActionText:{color:GOLD_BRIGHT,fontSize:11,fontWeight:'900',letterSpacing:0.8},
  helpLine:{borderTopWidth:1,borderTopColor:'#423724',paddingTop:12,flexDirection:'row',alignItems:'center',gap:9},
  helpText:{color:'#E8E2D7',fontSize:12,flex:1},
});
