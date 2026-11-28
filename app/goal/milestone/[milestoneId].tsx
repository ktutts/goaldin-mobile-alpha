import React, { useEffect, useRef, useState } from 'react';import {
  ActivityIndicator,
  AppState,
  Alert,
  Linking,
  Pressable,
  Platform,
  StatusBar,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardModalBody } from '@/components/KeyboardModalBody';
import { supabase } from '@/lib/supabase';
import { getGoalCoachResponse, getGoalProgramProposal, getMoveAssistance } from '@/lib/goalCoach';
import type { GoalProgram, MoveAssistance } from '@/lib/goalCoach';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  saveTimerState,
  clearTimerState,
  loadTimerState,
} from '../../../lib/smartTools/timerStorage';import { saveActivitySession } from '../../../lib/smartTools/saveActivitySession';
import { completeNextMove as completeNextMoveEngine } from '../../../lib/completeNextMove';
import { playGoalItFeedback } from '@/lib/goalItFeedback';
import { chooseGoalSupportTone } from '@/lib/goalSupport';
import { checklistCounts, mustConfirmFinish, minimalChecklistPresentation } from '@/lib/checklistSimplicity';
import { analyzeMove, getMoveToolProfile, needsTimerReview } from '../../../lib/smartTools/analyzeMove';
import { getMoveTimingPolicy } from '../../../lib/smartTools/moveTimingPolicy';
import type { ActivitySession, TimerStage } from '../../../lib/smartTools/types';
import { getBluetoothManager } from '../../../lib/smartTools/bluetooth';
import { scanHeartRateMonitors as scanForBluetoothDevices } from '@/lib/smartTools/scanHeartRateMonitors'; // GOALDIN_V47AB_FILTERED_HR
import { classifyHeartRate, HR_ZONE_COLORS, HR_ZONE_LABELS, validateHeartRateTarget } from '../../../lib/smartTools/heartRateZones';
import type { HeartRateTarget, HeartRateZone } from '../../../lib/smartTools/heartRateZones';
import { connectHeartRateDevice } from '../../../lib/smartTools/heartRateBLE';
import type { HRConnection } from '../../../lib/smartTools/heartRateBLE';
import type { ConnectedDevice } from '../../../lib/smartTools/types';
import {
  scheduleTimerNotification,
  scheduleGuidedTimerNotifications,
  cancelTimerNotifications,
} from '../../../lib/smartTools/timerNotifications';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { pauseIfAlive, playIfAlive } from '@/lib/ownedAudioPlayer';
import RhythmTool from '../../../components/RhythmTool';
import InstrumentTuner from '../../../components/InstrumentTuner';
import DrawerLayoutHelper from '../../../components/DrawerLayoutHelper';
import BrandCrown from '../../../components/BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND
import {
  startActivitySession,
  stopActivitySession,
} from '../../../lib/smartTools/activitySession';

// GOALDIN_V46C_RUN_PAUSE: elapsed active time is independent of wall time spent paused.
type RunClock = { originalStartedAt:number; runningSince:number|null; accumulatedMs:number; actionId?:string; goalId?:string };
function runElapsedMs(clock:RunClock,now:number):number {
  return clock.accumulatedMs+(clock.runningSince===null?0:Math.max(0,now-clock.runningSince));
}
function pauseRunClock(clock:RunClock,now:number):RunClock {
  return {...clock,accumulatedMs:runElapsedMs(clock,now),runningSince:null};
}
function resumeRunClock(clock:RunClock,now:number):RunClock {
  return clock.runningSince===null?{...clock,runningSince:now}:clock;
}
function decodeRunClock(value:string|null,now:number):RunClock|null {
  if(!value)return null;
  try {
    const raw=JSON.parse(value);
    const c=typeof raw==='number'?{originalStartedAt:raw,runningSince:raw,accumulatedMs:0}:raw;
    if(!c||!Number.isFinite(c.originalStartedAt)||c.originalStartedAt<=0||c.originalStartedAt>now+60000||
       !Number.isFinite(c.accumulatedMs)||c.accumulatedMs<0||
       (c.runningSince!==null&&(!Number.isFinite(c.runningSince)||c.runningSince<c.originalStartedAt||c.runningSince>now+60000)))return null;
    return c;
  }catch{return null;}
}

// GOALDIN_V46D_MOVE_CLOCK: use the actual action, not the parent goal name.
function runDistanceKind(title: string): '5k' | 'distance' | null {
  const t=title.trim().toLowerCase();
  if (!/^(?:(?:complete|perform|do) (?:a |an )?)?(?:run|jog|race|timed (?:run|jog)|(?:a )?5k (?:run|race|time trial))\b/.test(t)) return null;
  if (/\b(?:intervals?|repeats?|twice|times|walk|rest|pace|warm.?up|cool.?down|minutes?|mins?|seconds?|secs?|hours?|hrs?)\b/.test(t) || /\d\s*[x×]\s*\d/i.test(t)) return null;
  if (/(?<![\d.])\b(?:5\s?k|5\s*km|5\s*kilomet(?:er|re)s?|5000\s*m)\b/.test(t)) return '5k';
  if (/\b(?:\d+(?:\.\d+)?|one|two|three|half|a)\s*[- ]?\s*(?:(?:easy|recovery|steady)\s+)?(?:miles?|mi|km|kilomet(?:er|re)s?|meters?|metres?|m)\b/.test(t)) return 'distance';
  return null;
}
// GOALDIN_V47_PURPOSE_ROUTING: explicit action only; never infer from the parent goal.
type WorkoutKind = 'run' | 'row' | 'walk' | 'cycle' | 'swim';
function classifyWorkoutTitle(title:string): {kind:WorkoutKind; clock:'distance'|'duration'|'guided'|'review'; seconds:number|null} | null {
  const t=title.trim().toLowerCase();
  const m=t.match(/^(?:(?:complete|perform|do) (?:a |an )?)?(?:timed )?(run|jog|race|row|walk|cycle|bike|ride|swim)\b/);
  const kind:WorkoutKind|null=m?({run:'run',jog:'run',race:'run',row:'row',walk:'walk',cycle:'cycle',bike:'cycle',ride:'cycle',swim:'swim'} as Record<string,WorkoutKind>)[m[1]]:runDistanceKind(t)?'run':null;
  if(!kind || /\b(?:learn|plan|choose|research|watch|buy|repair|technique|form drills?)\b/.test(t))return null;
  if(/\b(?:intervals?|repeats?|rounds?|sets?)\b|\d\s*[x×]\s*\d|\b(?:work\/rest|run\/walk)\b/.test(t))return {kind,clock:'guided',seconds:null};
  // A duration in an explicit activity title is not the generic Move estimate.
  if(/\b(?:then|followed by|each|pace|per mile|per km|per 500|warm.?up|cool.?down|rest)\b/.test(t))return {kind,clock:'review',seconds:null};
  const duration=t.match(/\b(\d+(?:\.\d+)?)\s*[- ]?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/);
  if(duration){const n=Number(duration[1])*(/^(?:h)/.test(duration[2])?3600:/^(?:m)/.test(duration[2])?60:1);return {kind,clock:Number.isFinite(n)&&n>0&&n<=86400?'duration':'review',seconds:Number.isFinite(n)&&n>0&&n<=86400?Math.round(n):null};}
  if(kind==='run'&&runDistanceKind(t))return {kind,clock:'distance',seconds:null};
  if(/\b(?:\d+(?:\.\d+)?|one|two|three|half|a)\s*[- ]?\s*(?:(?:easy|recovery|steady)\s+)?(?:miles?|mi|km|kilomet(?:er|re)s?|meters?|metres?|m|yards?|yds?|laps?)\b/.test(t)&&!/\b(?:pace|rest|warm.?up|cool.?down|twice|times)\b/.test(t))return {kind,clock:'distance',seconds:null};
  return {kind,clock:'review',seconds:null};
}
// GOALDIN_V46E_ACTIVE_ZONE: never highlight a zone without a classified reading.
function activeWorkoutZoneVisual(zone: HeartRateZone, bpm: number | null) {
  const active = bpm !== null && Number.isFinite(bpm) && bpm > 0 && zone !== 'unavailable';
  const tint = {below:'#13242E',within:'#12291E',above:'#322414',high:'#32191B',unavailable:'#15140F'};
  return {active, backgroundColor:active ? tint[zone] : tint.unavailable,
    borderColor:active ? HR_ZONE_COLORS[zone] : '#6D5632', borderWidth:active ? 2 : 1};
}
function workoutZoneSegment(zone: HeartRateZone, current: HeartRateZone, active: boolean) {
  const selected = active && zone === current;
  return {selected, flex:selected ? 1.65 : 1, height:selected ? 13 : 6,
    opacity:selected ? 1 : active ? 0.32 : 0.45};
}
type ProgressEntryType = 'result' | 'learned' | 'decision' | 'blocker' | 'note';

type ReviewedMoveProposal = {
  title: string;
  minutes: number | null;
  steps: string[];
};

// A finish time is typed by the person. Never infer a full 5K from a timer,
// recorded distance, location service, or a simulated heart-rate display.
function parseFinishTime(value: string): number | null {
  const trimmed = value.trim();
  if (!/^(?:\d{1,3}:)?\d{1,2}:\d{2}$/.test(trimmed)) return null;
  const parts = trimmed.split(':').map(Number);
  let total = 0;
  if (parts.length === 2) {
    if (parts[1] > 59) return null;
    total = parts[0] * 60 + parts[1];
  } else {
    if (parts[1] > 59 || parts[2] > 59) return null;
    total = parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return total > 0 && total <= 24 * 3600 ? total : null;
}

function formatFinishTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds % 3600 / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
    : `${m}:${String(s).padStart(2,'0')}`;
}

// A Coach response is a suggestion, not permission to change someone's Path.
// Only accept a specific, actionable single-Move adaptation here. Broader
// Path changes and rescheduling need their own separate approval flows.
function getReviewableMove(response: any): ReviewedMoveProposal | null {
  if (!response || response.action !== 'ADJUST_MOVE' ||
      response.moveStatus === 'completed') return null;

  const move = response.proposedMove;
  if (!move || typeof move.title !== 'string' ||
      !Array.isArray(move.steps)) return null;
  const title = move.title.trim();
  const steps: string[] = (move.steps as unknown[])
    .filter((step: unknown): step is string =>
      typeof step === 'string' && !!step.trim())
    .map((step: string) => step.trim());
  const uniqueSteps: string[] = Array.from(new Set<string>(steps));
  if (!title || uniqueSteps.length === 0) return null;

  const rawMinutes = move.minutes;
  const minutes = typeof rawMinutes === 'number' &&
    Number.isFinite(rawMinutes) && rawMinutes > 0
    ? Math.round(rawMinutes)
    : null;
  return { title, steps: uniqueSteps, minutes };
}


const PROGRESS_TYPES: ProgressEntryType[] = ['result', 'learned', 'decision', 'blocker', 'note'];

const G = '#F5CB65';
// Emulator-only local display relay: Android emulator -> host loopback (10.0.2.2).
// No actual BLE or private health data is transmitted by this development bridge.
const LOCAL_DISPLAY_RELAY = 'http://10.0.2.2:8787';
// Do not mistake a Move ABOUT running for an actual run. A decision is
// still genuine progress, but it does not establish distance or a workout.
function isPlanningMove(title?: string): boolean {
  const value = String(title ?? '').trim().toLowerCase();
  return /^(?:choose|select|decide|define|identify|outline|research|compare|plan|pick|determine)\b/.test(value)
    || /^review (?:my|the|a) (?:options?|plan|schedule|training|running experience)\b/.test(value)
    || /^(?:set|confirm) (?:my|the|a) (?:target|date|schedule)\b/.test(value);
}
function getNextMoveCompletionLabel(title?: string) {
  const value = String(title ?? '').trim().toLowerCase();
  if (isPlanningMove(title)) return '✓ PLANNING MOVE COMPLETE';
  // Only an explicit physical-action title can claim the RUN COMPLETE label.
  // "Choose a running session" and "Review my runs" must never qualify.
  if (/^(?:run|jog|go for a run|complete (?:my|the|an? )?run)\b/.test(value)) return '✓ RUN COMPLETE';
  return '✓ COMPLETE CURRENT MOVE';
}
export default function MilestoneWorkspace() {
  const [bleDevices, setBleDevices] = useState<ConnectedDevice[]>([]);
const [scanningBle, setScanningBle] = useState(false);
 const [hasScannedBle, setHasScannedBle] = useState(false);
 const [showHrScanner, setShowHrScanner] = useState(false);
 const [showRunSettings,setShowRunSettings]=useState(false);
 const [bluetoothError, setBluetoothError] = useState('');
 const [hrDeviceId, setHrDeviceId] = useState<string | null>(null);
 const [hrDeviceName, setHrDeviceName] = useState('');
 const [heartBpm, setHeartBpm] = useState<number | null>(null);
 const [hrStatus, setHrStatus] = useState<'idle'|'connecting'|'connected'|'error'>('idle');
 const [preferredHrDeviceId, setPreferredHrDeviceId] = useState('');
 const [lastHeartReading, setLastHeartReading] = useState(0);
 // Development-only display preview. Never feeds session metrics, zone alerts,
 // BLE device state, health history, or Supabase activity records.
 const [demoHeartRateEnabled, setDemoHeartRateEnabled] = useState(false);
 const [demoBpm, setDemoBpm] = useState(118);
 // Target boundaries are user-entered, never age-estimated or prescribed.
 const [hrTarget,setHrTarget] = useState<HeartRateTarget | null>(null);
 const [hrLowInput,setHrLowInput] = useState('');
 const [hrHighInput,setHrHighInput] = useState('');
 const [hrAlertInput,setHrAlertInput] = useState('');
 const [showHrTargetSettings,setShowHrTargetSettings] = useState(false);
 const [hrVoiceEnabled,setHrVoiceEnabled] = useState(false);
 const hrCueRef = useRef<{zone:HeartRateZone;since:number;lastCue:number;announcedZone:HeartRateZone}>({zone:'unavailable',since:0,lastCue:0,announcedZone:'unavailable'});
 // Only a *simulated* target is sent to the local, unauthenticated demo relay.
 const demoTarget: HeartRateTarget = {low:110,high:140,alert:160};

 const [localDisplaySharing, setLocalDisplaySharing] = useState(false);
 const [localDisplayStatus, setLocalDisplayStatus] = useState<'idle'|'connecting'|'sharing'|'error'>('idle');
 const [localDisplayError, setLocalDisplayError] = useState('');
 const localDisplayDataRef = useRef<{endAt:number|null;secondsLeft:number;done:boolean;demoBpm:number|null;demoZone:HeartRateZone;stopwatchStartedAt:number|null;stopwatchFinishedSeconds:number|null;stopwatchPaused:boolean}>({
   endAt:null,secondsLeft:0,done:false,demoBpm:null,demoZone:'unavailable',stopwatchStartedAt:null,stopwatchFinishedSeconds:null,stopwatchPaused:false
 });

 useEffect(() => {
   if (!__DEV__ || !demoHeartRateEnabled) return;
   let tick = 0;
   setDemoBpm(118);
   const interval = setInterval(() => {
     tick += 1;
     setDemoBpm(Math.round(125 + 42 * Math.sin(tick / 6)));
   }, 1200);
   return () => clearInterval(interval);
 }, [demoHeartRateEnabled]);
 useEffect(() => {
   void AsyncStorage.getItem('goaldin-hr-target-v1').then(raw => {
     if (!raw) return;
     const data = JSON.parse(raw);
     const parsed = validateHeartRateTarget(data.low,data.high,data.alert ?? null);
     if (parsed) {setHrTarget(parsed);setHrLowInput(String(parsed.low));setHrHighInput(String(parsed.high));setHrAlertInput(parsed.alert===null?'':String(parsed.alert));}
   }).catch(() => {});
   void AsyncStorage.getItem('goaldin-hr-zone-voice-v1').then(value => setHrVoiceEnabled(value==='true')).catch(()=>{});
 }, []);
 const saveHrTarget = async () => {
   const low=Number(hrLowInput), high=Number(hrHighInput);
   const alert=hrAlertInput.trim()?Number(hrAlertInput):null;
   const parsed=hrLowInput.trim() && hrHighInput.trim() ? validateHeartRateTarget(low,high,alert) : null;
   if (!parsed) {Alert.alert('Check heart-rate target','Enter a lower and upper BPM with at least a 5 BPM gap. The optional high-alert level must be at least 5 BPM higher than the upper target.');return;}
   try {
     await AsyncStorage.setItem('goaldin-hr-target-v1',JSON.stringify(parsed));
     setHrTarget(parsed);setShowHrTargetSettings(false);
     hrCueRef.current={zone:'unavailable',since:0,lastCue:0,announcedZone:'unavailable'};
   } catch {Alert.alert('Could not save target','Please retry.');}
 };
 const toggleHrVoice = () => {
   setHrVoiceEnabled(old => {const next=!old;void AsyncStorage.setItem('goaldin-hr-zone-voice-v1',String(next)).catch(()=>{});return next;});
 };
 const hrConnectionRef = useRef<HRConnection | null>(null);
 const hrConnectionAttempt = useRef(0);
 const workspaceAlive = useRef(true);

 useEffect(() => {
   workspaceAlive.current = true;
   void AsyncStorage.getItem('goaldin-preferred-heart-rate-id-v1')
     .then(id => { if (workspaceAlive.current) setPreferredHrDeviceId(id || ''); }).catch(() => {});
   return () => {
     workspaceAlive.current = false;
     hrConnectionAttempt.current++;
     const conn = hrConnectionRef.current;
     hrConnectionRef.current = null;
     if (conn) void conn.disconnect().catch(() => {});
   };
 }, []);

 useEffect(() => {
   if (hrStatus !== 'connected' || !lastHeartReading) return;
   const id = setInterval(() => {
     if (Date.now() - lastHeartReading > 15000) setHeartBpm(null);
   }, 4000);
   return () => clearInterval(id);
 }, [hrStatus, lastHeartReading]);

  // Reliable bundled audio cues: work even if an emulator has no TTS voice installed.
  // One player per short sound avoids source-swap races during a 5-second countdown.
  // GOALDIN_V46F_SINGLE_STARTER: one precomposed cue avoids Android player handoff races.
  const cueStarter = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/starter-sequence.wav'));
  const cueFive = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/five.wav'));
  const cueFour = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/four.wav'));
  const cueThree = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/three.wav'));
  const cueTwo = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/two.wav'));
  const cueOne = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/one.wav'));
  const cueWarm = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/warmup.wav'));
  const cueRun = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/run.wav'));
  const cueWalk = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/walk.wav'));
  const cueCool = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/cooldown.wav'));
  const cueNext = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/next.wav'));
  const cueFinish = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/finish.wav'));
  const cueBelow = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/below.wav'));
  const cueWithin = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/within.wav'));
  const cueAbove = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/above.wav'));
  const cueAlert = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/alert.wav'));
  const cueTest = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/test.wav'));
  // V8 additional offline prompts for pre-start and other goal categories.
  const cueRest = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/rest.wav'));
  const cueWork = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/work.wav'));
  const cuePractice = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/practice.wav'));
  const cueStretch = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/stretch.wav'));
  const cueFocus = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/focus.wav'));
  const cueBreak = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/break.wav'));
  const cueBreathe = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/breathe.wav'));
  const cueLift = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/lift.wav'));
  const cueHold = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/hold.wav'));
  const cuePrepare = useAudioPlayer(require('../../../assets/sounds/goaldin-cues/prepare.wav'));

  type CuePlayer = typeof cueTest;
  const playAudioClip = (player: CuePlayer) => {
    if (AppState.currentState !== 'active') return; // Remaining blocker: screen-locked audio needs native/service-backed playback and scheduling.
    player.volume = 1;
    void player.seekTo(0).then(() => playIfAlive(player)).catch(error => {
      console.warn('GOALDIN audio cue failed:', error);
    });
  };
  const playStageCue = (label: string) => {
    if (!voiceModeRef.current || AppState.currentState !== 'active') return;
    const stage = label.toLowerCase();
    if (/warm[ -]?up/.test(stage)) playAudioClip(cueWarm);
    else if (/cool[ -]?down/.test(stage)) playAudioClip(cueCool);
    else if (/\b(run|running|jog|jogging|sprint|sprinting)\b/.test(stage)) playAudioClip(cueRun);
    else if (/\b(walk|walking)\b/.test(stage)) playAudioClip(cueWalk);
    else if (/\b(rest|recover|recovery|recharge)\b/.test(stage)) playAudioClip(cueRest);
    else if (/\b(stretch|stretching|mobility|yoga)\b/.test(stage)) playAudioClip(cueStretch);
    else if (/\b(breathe|breathing|meditate|meditation)\b/.test(stage)) playAudioClip(cueBreathe);
    else if (/\b(break|intermission)\b/.test(stage)) playAudioClip(cueBreak);
    else if (/\b(lift|lifting|squat|squats|reps|strength)\b/.test(stage)) playAudioClip(cueLift);
    else if (/\b(hold|holding|plank)\b/.test(stage)) playAudioClip(cueHold);
    else if (/\b(practice|rehearse|guitar|piano|strum|music|chord)\b/.test(stage)) playAudioClip(cuePractice);
    else if (/\b(focus|study|read|reading|write|writing|learn|learning)\b/.test(stage)) playAudioClip(cueFocus);
    else if (/\b(prepare|prep|set up)\b/.test(stage)) playAudioClip(cuePrepare);
    else if (/\b(work|working|exercise|activity|active|clean|cleaning)\b/.test(stage)) playAudioClip(cueWork);
    else playAudioClip(cueNext); // Unknown stages still get a dependable audible cue.
  };
  const testAudioCues = async () => {
    if (starterEndRef.current!==null) return; // Do not interrupt the start sequence.
    try {
      await setAudioModeAsync({playsInSilentMode:true,interruptionMode:'mixWithOthers'});
      cueTest.volume=1;
      await cueTest.seekTo(0);
      cueTest.play();
    } catch (error) {
      console.warn('Audio test failed:', error);
      Alert.alert('Audio unavailable', 'Check emulator media volume and your computer speakers. Try again.');
    }
  };
  useEffect(() => {
    // Keep short voice / sound cues routed to media audio and mix with the user's music.
    void setAudioModeAsync({playsInSilentMode:true,interruptionMode:'mixWithOthers'}).catch(error => {
      console.warn('Could not configure media audio:',error);
    });
  }, []);
  const params = useLocalSearchParams<{ milestoneId: string; openProgress?: string }>();
  const milestoneId = params.milestoneId;

  // data
  const [milestone, setMilestone] = useState<any>(null);
  const [parentGoalTitle, setParentGoalTitle] = useState('');
  const [nextMove, setNextMove] = useState<any>(null);
  const completionLabel = getNextMoveCompletionLabel(nextMove?.title);
  const currentMoveIsPlanning = isPlanningMove(nextMove?.title);
  const moveIdentity = nextMove ? JSON.stringify([milestoneId,nextMove.id,nextMove.title,nextMove.steps??[],nextMove.completed_steps??[]]) : '';
  const moveIdentityRef=useRef(moveIdentity);moveIdentityRef.current=moveIdentity;
  const [workoutPreference,setWorkoutPreference]=useState('');
  const [workoutReviewing,setWorkoutReviewing]=useState(false);
  const workoutReviewLock=useRef(false);
  const [workoutProposal,setWorkoutProposal]=useState<{identity:string;message:string;move:ReviewedMoveProposal|null}|null>(null);
  // GOALDIN_V45_RUN_LAUNCH_TIMER: independent, real elapsed-time 5K stopwatch (NOT a 5K distance claim).
  const [runClock,setRunClock] = useState<RunClock|null>(null);
  const runClockRef=useRef<RunClock|null>(null);
  const runStorageQueue=useRef<Promise<void>>(Promise.resolve());
  const [runClockReady,setRunClockReady]=useState(false);
  const [fiveKElapsed,setFiveKElapsed] = useState(0);
  const [fiveKLastElapsed,setFiveKLastElapsed] = useState<number|null>(null);
  const fiveKStartedAt=runClock?.runningSince!=null?runClock.runningSince-runClock.accumulatedMs:null;
  const fiveKPaused=runClock!==null&&runClock.runningSince===null;
  function updateRunClock(clock:RunClock|null){
    runClockRef.current=clock;setRunClock(clock);
    const key='goaldin-5k-stopwatch-'+milestoneId;
    runStorageQueue.current=runStorageQueue.current.catch(()=>{}).then(()=>clock===null?AsyncStorage.removeItem(key):AsyncStorage.setItem(key,JSON.stringify(clock))).catch(error=>{
      console.warn('Run clock could not be stored:',error);
      Alert.alert('Run clock not saved locally','The current timer is still visible, but it may not recover after leaving this screen.');
    });
  }
  useEffect(() => {
    if(!milestoneId)return;
    let alive=true;
    setRunClockReady(false);
    runClockRef.current=null;setRunClock(null);setFiveKElapsed(0);setFiveKLastElapsed(null);
    void runStorageQueue.current.then(()=>AsyncStorage.getItem('goaldin-5k-stopwatch-'+milestoneId)).then(v=>{
      if(!alive)return;
      const clock=decodeRunClock(v,Date.now());
      runClockRef.current=clock;setRunClock(clock);
      setFiveKElapsed(clock?Math.floor(runElapsedMs(clock,Date.now())/1000):0);
      setRunClockReady(true);
    }).catch(error=>{if(alive){console.warn('Run clock could not be restored:',error);Alert.alert('Run clock unavailable','Reopen this workspace to retry reading the saved timer.');}});
    return ()=>{alive=false;};
  },[milestoneId]);
  useEffect(()=>{
    if(!runClock)return;
    const tick=()=>{const c=runClockRef.current;if(c)setFiveKElapsed(Math.floor(runElapsedMs(c,Date.now())/1000));};
    tick();if(runClock.runningSince===null)return;
    const id=setInterval(tick,250);
    const sub=AppState.addEventListener('change',state=>{if(state==='active')tick();});
    return()=>{clearInterval(id);sub.remove();};
  },[runClock]);
  const [activitySession, setActivitySession] = useState<ActivitySession | null>(null);
  const activitySessionRef = useRef<ActivitySession | null>(null);
  const moveText = String(nextMove?.title ?? '').toLowerCase();
  
  const [progressEntries, setProgressEntries] = useState<any[]>([]);
  const [showAllProgress, setShowAllProgress] = useState(false);
  const [showProgressForm, setShowProgressForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // saving flags
  const [savingStep, setSavingStep] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [askingCurrentMoveCoach, setAskingCurrentMoveCoach] = useState(false);
  const [currentMoveCoachHelp, setCurrentMoveCoachHelp] = useState<MoveAssistance | null>(null);
  const [currentMoveCoachError, setCurrentMoveCoachError] = useState<string | null>(null);

  // record progress form
  const [progressText, setProgressText] = useState('');
  const [progressType, setProgressType] = useState<ProgressEntryType>('note');
  const workspaceScrollRef = useRef<ScrollView>(null);
  const [progressCardY, setProgressCardY] = useState<number | null>(null);
  const [moveCardY, setMoveCardY] = useState<number | null>(null);

  const [toolsCardY, setToolsCardY] = useState<number | null>(null);
  useEffect(() => {
    if (params.openProgress !== 'blocker') return;
    setProgressType('blocker');
    setShowProgressForm(true);
  }, [params.openProgress, milestoneId]);
  useEffect(() => {
    if (params.openProgress !== 'blocker' || loading || progressCardY === null) return;
    // Open directly to the real progress form, not to timers or activity recording.
    workspaceScrollRef.current?.scrollTo({ y: Math.max(0, progressCardY - 28), animated: true });
  }, [params.openProgress, loading, progressCardY]);

  // Progress is saved independently. A Coach review is always the user's choice.
  const [lastRecordedProgress, setLastRecordedProgress] = useState<{
    id: string;
    entry_type: ProgressEntryType;
    content: string;
  } | null>(null);
  // An explicit, manual 5K result is independent of timer completion and goal
  // completion. Its timestamp and measured duration are saved only on approval.
  const [showFinishResult, setShowFinishResult] = useState(false);
  const [didRunFull5K, setDidRunFull5K] = useState(false);
  const [finishTimeInput, setFinishTimeInput] = useState('');
  const [finishNote, setFinishNote] = useState('');
  const [savingFinishResult, setSavingFinishResult] = useState(false);
  const [finishResultMessage, setFinishResultMessage] = useState('');
  const finishSaveLock = useRef(false);
  // A confirmed Move earns one Path Stone. Coach's NEXT Move remains a draft
  // until the person approves it; no new milestone or goal is created here.
  const [justCompletedMove, setJustCompletedMove] = useState<{id:string;title:string}|null>(null);
  const [postMoveMessage, setPostMoveMessage] = useState('');
  const [postMovePreference, setPostMovePreference] = useState('');
  const [draftDirection, setDraftDirection] = useState('');
  const [nextMoveDraft, setNextMoveDraft] = useState<ReviewedMoveProposal|null>(null);
  const [thinkingNextMove, setThinkingNextMove] = useState(false);
  const [savingNextMove, setSavingNextMove] = useState(false);
  const nextMoveSaveLock = useRef(false);
  const [reviewingProgress, setReviewingProgress] = useState(false);
  const [progressCoachMessage, setProgressCoachMessage] = useState<string | null>(null);
  const [reviewedMove, setReviewedMove] = useState<ReviewedMoveProposal | null>(null);
  const [canRequestAlternative, setCanRequestAlternative] = useState(false);
  const [approvingReviewedMove, setApprovingReviewedMove] = useState(false);
  const reviewedMoveSaveLock = useRef(false);

  // timer (uses an end time so it stays correct if the app is backgrounded)
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [showAllTimerStages, setShowAllTimerStages] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState('10');
  const [timerSeconds, setTimerSeconds] = useState('0');
  const [endAt, setEndAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [timerDone, setTimerDone] = useState(false);
  // Five full seconds of preparation before any timer or activity session begins.
  // This countdown is foreground-only; it does not create/record an activity.
  const [starterSecondsLeft, setStarterSecondsLeft] = useState<number | null>(null);
  const starterEndRef = useRef<number | null>(null);
  const starterIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelStarter = () => {
    if (starterIntervalRef.current !== null) {
      clearInterval(starterIntervalRef.current);
      starterIntervalRef.current = null;
    }
    starterEndRef.current = null;
    setStarterSecondsLeft(null);
    [cueStarter,cueFive,cueFour,cueThree,cueTwo,cueOne].forEach(player=>pauseIfAlive(player));
  };
  useEffect(() => () => {
    if (starterIntervalRef.current !== null) clearInterval(starterIntervalRef.current);
    starterIntervalRef.current = null;
    starterEndRef.current = null;
    pauseIfAlive(cueStarter);
  }, []);
  // If the app is backgrounded during the starter, never silently begin
  // an activity after it returns to the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' && starterEndRef.current !== null) cancelStarter();
    });
    return () => subscription.remove();
  }, []);
  const beginAfterFiveSecondStarter = (onGo: () => void, label = '') => {
    // One pre-start at a time. Starts are explicit; rapid double taps cannot
    // create duplicate timers or duplicate activity recordings.
    if (reviewedMoveSaveLock.current || completing || starterEndRef.current !== null || endAt !== null) return;
    const startAt = Date.now() + 5000;
    starterEndRef.current = startAt;
    let announced = 5;
    setStarterSecondsLeft(5);
    if (voiceModeRef.current) {
      cueStarter.volume=1;
      void cueStarter.seekTo(0).then(()=>{
        if (starterEndRef.current===startAt && voiceModeRef.current && AppState.currentState==='active') playIfAlive(cueStarter);
      }).catch(error=>console.warn('Starter cue unavailable:',error));
    }
    starterIntervalRef.current = setInterval(() => {
      if (starterEndRef.current !== startAt) return;
      // Never start a recording without the audible/visible GO while foregrounded.
      if (AppState.currentState !== 'active') { cancelStarter(); return; }
      const remaining = Math.max(0, Math.ceil((startAt - Date.now()) / 1000));
      if (remaining === announced) return;
      announced = remaining;
      if (remaining > 0) {
        setStarterSecondsLeft(remaining);
        return;
      }
      clearInterval(starterIntervalRef.current!);
      starterIntervalRef.current = null;
      starterEndRef.current = null;
        setStarterSecondsLeft(null);
      // GO is the actual timer and activity start, not the user's earlier tap.
      onGo();
      if (voiceModeRef.current) {
        // GO is already included in the continuous starter cue.
        // Announce the guided stage after the cue has finished.
        if (label) setTimeout(() => {
          if (AppState.currentState === 'active' && voiceModeRef.current) playStageCue(label);
        }, 900);
      }
    }, 100);
  };
 // LIVE sensor takes priority. Demo never feeds activity metrics or the actual BLE connection.
 const isSimulatedHr = __DEV__ && hrStatus !== 'connected' && demoHeartRateEnabled;
 const visibleBpm = hrStatus === 'connected' ? heartBpm : isSimulatedHr ? demoBpm : null;
 const visibleTarget = hrTarget ?? (isSimulatedHr ? demoTarget : null);
 const hrZone = classifyHeartRate(visibleBpm,visibleTarget);
 const hrZoneColor = HR_ZONE_COLORS[hrZone];
 const hrZoneText = HR_ZONE_LABELS[hrZone];
 const workoutZoneVisual = activeWorkoutZoneVisual(hrZone,visibleBpm);
 const renderWorkoutZoneRail = () => (
   <View style={{gap:4}}>
     <View accessibilityLabel={workoutZoneVisual.active ? 'Active heart rate zone: '+hrZoneText : 'No active heart rate zone'}
       style={{flexDirection:'row',gap:5,height:14,alignItems:'center'}}>
       {(['below','within','above','high'] as HeartRateZone[]).map(zone=>{
         const segment=workoutZoneSegment(zone,hrZone,workoutZoneVisual.active);
         return <View key={zone} style={{flex:segment.flex,height:segment.height,opacity:segment.opacity,
           borderRadius:7,backgroundColor:HR_ZONE_COLORS[zone],borderWidth:segment.selected?1:0,borderColor:'#FFFFFF',
           alignItems:'center',justifyContent:'center'}}>
           {segment.selected && <View style={{height:5,width:5,borderRadius:3,backgroundColor:'#FFFFFF'}}/>}
         </View>;
       })}
     </View>
     {workoutZoneVisual.active && <Text style={{fontSize:11,fontWeight:'800',color:hrZoneColor}}>
       {hrZoneText}{isSimulatedHr?' · DEMO':''}{visibleTarget?` · Target ${visibleTarget.low}–${visibleTarget.high} BPM`:''}
     </Text>}
     {!workoutZoneVisual.active && visibleBpm!==null && <Text style={{fontSize:11,color:'#BEA97D'}}>Set your HR target to activate color zones.</Text>}
   </View>
 );
 // Optional audible zone feedback: 6 seconds of a stable out-of-target reading,
 // or 3 seconds back inside. Never fires without a user-started, foreground timer.
 // Actual target values are user-entered; demo target never becomes health advice.
 useEffect(() => {
   const checkZone = () => {
     const now=Date.now(), cue=hrCueRef.current;
     if (!hrVoiceEnabled || (endAt===null && fiveKStartedAt===null) || AppState.currentState!=='active' ||
         !visibleTarget || visibleBpm===null || hrZone==='unavailable') {
       cue.zone='unavailable';cue.since=now;cue.announcedZone='unavailable';
       return;
     }
     if (cue.zone!==hrZone) {
       cue.zone=hrZone;
       cue.since=now;
       return;
     }
     const stableMs=hrZone==='within'?3000:6000;
     if (now-cue.since<stableMs || cue.announcedZone===hrZone ||
         now-cue.lastCue<20000) return;
     // Don't announce an initial normal reading; only announce a return to target.
     if (hrZone==='within' && cue.announcedZone==='unavailable') return;
     cue.announcedZone=hrZone;
     cue.lastCue=now;
     const player=hrZone==='below'?cueBelow:hrZone==='within'?cueWithin:
       hrZone==='above'?cueAbove:cueAlert;
     Vibration.vibrate(hrZone==='high'?[0,250,180,250]:140);
     playAudioClip(player);
   };
   checkZone();
   const poll=setInterval(checkZone,1000); // stable cues even if identical BPM repeats
   return () => clearInterval(poll);
 },[hrVoiceEnabled,endAt,fiveKStartedAt,hrZone,visibleBpm,visibleTarget,isSimulatedHr]);
 // The browser receives the actual workspace timer state, but demo BPM only.
 // Never transmit real heart-rate, goal names, other health details or identity.
 localDisplayDataRef.current = {
   endAt,
   secondsLeft,
   done:timerDone,
   demoBpm: isSimulatedHr ? demoBpm : null,
   demoZone: isSimulatedHr ? hrZone : 'unavailable',
   stopwatchStartedAt:fiveKStartedAt,
   stopwatchFinishedSeconds:fiveKPaused?fiveKElapsed:fiveKLastElapsed,
   stopwatchPaused:fiveKPaused,
 };
 useEffect(() => {
   if (!__DEV__ || !localDisplaySharing) return;
   let stopped = false;
   let inFlight = false;
   const publish = async () => {
     if (stopped || inFlight) return;
     inFlight = true;
     const d = localDisplayDataRef.current;
     // Calculate live from an absolute time when posting, even if React did not
     // re-render in the prior second. Never depend on the laptop's wall clock.
     // GOALDIN_V46B_ACTIVITY_CLOCK: preparation is not recorded exercise.
     const starterRemainingMs=starterEndRef.current===null?null:Math.max(0,Math.min(5000,starterEndRef.current-Date.now()));
     const preparing=starterRemainingMs!==null;
     const runningRun=d.stopwatchStartedAt!==null;
     const pausedRun=d.stopwatchPaused===true;
     const runningCountdown=d.endAt!==null;
     const useStopwatch=runningRun||pausedRun||(!runningCountdown&&d.secondsLeft===0&&!d.done&&d.stopwatchFinishedSeconds!==null);
     const currentRemaining=runningCountdown
       ? Math.max(0,Math.ceil((d.endAt!-Date.now())/1000)) : d.secondsLeft;
     const currentElapsed=runningRun
       ? Math.max(0,Math.floor((Date.now()-d.stopwatchStartedAt!)/1000))
       : d.stopwatchFinishedSeconds??0;
     try {
       const response = await fetch(`${LOCAL_DISPLAY_RELAY}/api/state`, {
         method:'POST',headers:{'Content-Type':'application/json'},
         body:JSON.stringify({kind:'emulator_workspace',timer:{running:preparing||runningRun||runningCountdown,endAt:preparing?null:d.endAt,
           mode:preparing?'starter':useStopwatch?'stopwatch':'countdown',starterRemainingMs,
           elapsedSeconds:preparing?0:currentElapsed,remainingSeconds:preparing?0:currentRemaining,
           paused:!preparing&&pausedRun,done:preparing||runningRun||pausedRun?false:useStopwatch?true:d.done},simulatedBpm:d.demoBpm,simulatedZone:d.demoZone}),
       });
       if (!response.ok) throw new Error(`Local relay returned ${response.status}`);
       if (!stopped) {setLocalDisplayStatus('sharing');setLocalDisplayError('');}
     } catch (error) {
       if (!stopped) {
         setLocalDisplayStatus('error');
         setLocalDisplayError('Could not reach the local display. Start the relay on your laptop and retry.');
         setLocalDisplaySharing(false);
       }
     } finally {inFlight=false;}
   };
   setLocalDisplayStatus('connecting');
   void publish();
   const id=setInterval(()=>{void publish();},200);
   return () => {
     stopped=true;clearInterval(id);
     // Best-effort remove of this local *demo* viewer data when sharing ends.
     void fetch(`${LOCAL_DISPLAY_RELAY}/api/stop`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});
   };
 },[localDisplaySharing]);

  const [guidedTimerStages, setGuidedTimerStages] = useState<TimerStage[]>([]);
const [guidedStageIndex, setGuidedStageIndex] = useState(0);
// Stage transitions continue to use endAt, but the LIVE display shows the
// remaining WHOLE workout, not just the current 1-minute run or 90s walk.
const laterStageSeconds=guidedTimerStages.slice(guidedStageIndex+1).reduce((sum,stage)=>sum+stage.seconds,0);
const fullWorkoutSecondsLeft=secondsLeft+laterStageSeconds;
localDisplayDataRef.current.endAt=endAt===null?null:endAt+laterStageSeconds*1000;
localDisplayDataRef.current.secondsLeft=fullWorkoutSecondsLeft;
localDisplayDataRef.current.stopwatchStartedAt=fiveKStartedAt;
localDisplayDataRef.current.stopwatchFinishedSeconds=fiveKPaused?fiveKElapsed:fiveKLastElapsed;
localDisplayDataRef.current.stopwatchPaused=fiveKPaused;
const handledTimerEndRef = useRef<number | null>(null);
  const [timerVoice, setTimerVoice] = useState(true);
  const [lockedCueNotice, setLockedCueNotice] = useState<string | null>(null);
  const voiceModeRef = useRef(true);
  voiceModeRef.current = timerVoice;
  const lastCountdownRef = useRef<string>('');
  useEffect(() => {
    void AsyncStorage.getItem('goaldin-timer-voice-v1').then(value => {
      if (value==='off') setTimerVoice(false);
    }).catch(()=>{});
  }, []);
  const toggleTimerVoice = () => {
    const next = !timerVoice;
    setTimerVoice(next);
    void AsyncStorage.setItem('goaldin-timer-voice-v1',next?'on':'off').catch(()=>{});
    if (!next) {
      [cueStarter,cueFive,cueFour,cueThree,cueTwo,cueOne].forEach(player=>pauseIfAlive(player));
    }
    // Honor the toggle for already-scheduled locked-screen notifications too.
    // Do not change the current stage's end time or activity record.
    if (endAt !== null) {
      void cancelTimerNotifications().then(async () => {
        if (guidedTimerStages.length > 1) {
          const count = await scheduleGuidedTimerNotifications(
            guidedTimerStages.slice(guidedStageIndex), endAt, next,
          );
          if (count === 0) setLockedCueNotice('Turn on GOAL’D IN notifications for screen-off alerts.');
          else setLockedCueNotice(null);
        } else {
          const id = await scheduleTimerNotification(endAt, next);
          if (!id) setLockedCueNotice('Turn on GOAL’D IN notifications for screen-off alerts.');
          else setLockedCueNotice(null);
        }
      }).catch(error => console.warn('Could not update locked-phone cue preference:', error));
    }
  };
  // A spoken 5-4-3-2-1 before EVERY guided stage change, including the finish.
  // The endAt + whole second key ensures 500ms timer ticks never repeat a word.
  useEffect(() => {
    if (!timerVoice || endAt===null || AppState.currentState!=='active') return;
    if (secondsLeft<1 || secondsLeft>5) return;
    const key=`${endAt}:${secondsLeft}`;
    if (lastCountdownRef.current===key) return;
    lastCountdownRef.current=key;
    const p=secondsLeft===5?cueFive:secondsLeft===4?cueFour:
      secondsLeft===3?cueThree:secondsLeft===2?cueTwo:cueOne;
    playAudioClip(p);
  },[secondsLeft,endAt,timerVoice]);
  // Proactive Smart Tools guidance
const [showGuidance, setShowGuidance] = useState(false);
const [showExtraTools, setShowExtraTools] = useState(false);
const [showLearningResources, setShowLearningResources] = useState(false);
const [showManualRhythm, setShowManualRhythm] = useState(false);
const [showInstrumentTuner, setShowInstrumentTuner] = useState(false);
const [showProgramSchedule, setShowProgramSchedule] = useState(false);
const [guidanceAnswer, setGuidanceAnswer] = useState('');
const [guidanceResponse, setGuidanceResponse] = useState('');
const [guidanceLoading, setGuidanceLoading] = useState(false);
// A requested full program is proposed first. No database writes before approval.
const [programDraft, setProgramDraft] = useState<GoalProgram | null>(null);
const [programResearchOptIn, setProgramResearchOptIn] = useState(false);
const [showProgramSources, setShowProgramSources] = useState(false);
const [expandedProgramPhase, setExpandedProgramPhase] = useState<number | null>(null);
const [selectedProgramMoves, setSelectedProgramMoves] = useState<string[]>([]);
const [programSaving, setProgramSaving] = useState(false);
const programSaveLock = useRef(false);


async function requestGuidance() {
  const request = guidanceAnswer.trim();
  if (!request || guidanceLoading) return;

  setGuidanceLoading(true);
  setGuidanceResponse('');
  setProgramDraft(null);
  setSelectedProgramMoves([]);
  try {
    // Explicit requests to BUILD a plan should return a structured program,
    // not the ordinary Coach response that only includes one proposed Move.
    const wantsProgram = /\b(build|create|make|design|develop|set up)\b.{0,65}\b(plan|program|routine|training schedule)\b/i.test(request)
      || /\b(plan|program)\b.{0,40}\b(around|for|based on)\b/i.test(request);
    if (wantsProgram && milestone?.goal_id) {
      const [parentRes, milestonesRes, storedSchedule] = await Promise.all([
        supabase.from('goals').select('title,is_practice').eq('id', milestone.goal_id).single(),
        supabase.from('milestones').select('title').eq('goal_id', milestone.goal_id).order('position'),
        AsyncStorage.getItem(`goal-schedule-${milestone.goal_id}`),
      ]);
      let schedule: any = null;
      if (storedSchedule) {
        try { schedule = JSON.parse(storedSchedule); }
        catch { console.warn('Could not read saved schedule for program proposal.'); }
      }
      const scheduleSummary = Array.isArray(schedule?.dayTimes)
        ? schedule.dayTimes.map((d: {day: number;times: string[]}) =>
            `${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.day-1] ?? 'Day'}: ${d.times.join(', ')}`).join('; ')
        : 'Schedule not confirmed; suggest options without assigning a time';
      const proposal = await getGoalProgramProposal({
        goalId: milestone.goal_id,
        goalTitle: parentRes.data?.title ?? milestone.title,
        goalKind: parentRes.data?.is_practice ? 'ongoing' : 'finite',
        currentMilestone: milestone.title,
        existingMilestones: (milestonesRes.data ?? []).map((m: {title: string}) => m.title),
        scheduleSummary,
        researchOptIn: programResearchOptIn,
        progressEntries: progressEntries.slice(0, 20).map((e: any) => ({
          entry_type: String(e.entry_type ?? 'note'),
          content: String(e.content ?? ''),
          created_at: e.created_at,
        })),
        userMessage: request,
      });
      if (!proposal) {
        setGuidanceResponse('The Coach could not build a usable program right now. Try again or ask for help with your Current Move.');
      } else {
        setProgramDraft(proposal);
        setSelectedProgramMoves(proposal.phases.flatMap((phase, phaseIndex) =>
          phase.moves.map((_, moveIndex) => `${phaseIndex}:${moveIndex}`)));
        setGuidanceResponse('Review the proposed phases and sessions below. Nothing changes until you approve.');
      }
      return;
    }

    const response = await getGoalCoachResponse({
      goalId: milestone?.goal_id,
      goalTitle: parentGoalTitle || milestone?.title || '',
      nextMoveTitle: nextMove?.title ?? '',
      userMessage:
        `I need help with my Current Move. ` +
        `Here is what I have available: ${request}. ` +
        `Please help me identify a practical next action.`,
    });

    setGuidanceResponse(response?.message ?? "I couldn't reach the coach. Please try again.");
  } catch (error) {
    console.error('Guidance request failed:', error);
    setGuidanceResponse("I couldn't reach the coach. Please try again.");
  } finally {
    setGuidanceLoading(false);
  }
}

async function approveProgram() {
  if (!programDraft || !milestone?.id || !milestone?.goal_id || programSaveLock.current) return;
  programSaveLock.current = true;
  setProgramSaving(true);
  let insertedIds: string[] = [];
  let rollbackOwnerId: string | null = null;
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw userError ?? new Error('Sign in before saving.');
    rollbackOwnerId = user.id;
    const { data: parent, error: parentError } = await supabase.from('goals')
      .select('status').eq('id', milestone.goal_id).eq('user_id', user.id).single();
    if (parentError || parent?.status !== 'active')
      throw parentError ?? new Error('Your Path is no longer active. Reopen it before approving a program.');
    const [milestoneResult, actionResult] = await Promise.all([
      supabase.from('milestones').select('id,title,status,position')
        .eq('goal_id', milestone.goal_id).eq('user_id', user.id).order('position'),
      supabase.from('actions').select('title,milestone_id,position')
        .eq('goal_id', milestone.goal_id).eq('user_id', user.id),
    ]);
    if (milestoneResult.error || actionResult.error)
      throw milestoneResult.error ?? actionResult.error;
    const existingStages = milestoneResult.data ?? [];
    const current = existingStages.find((m: any) => m.id === milestone.id);
    if (!current || current.status !== 'active')
      throw new Error('Your Current Milestone has changed. Reopen the Path before applying a program.');

    // Keep the user's choice of individual sessions and the model's genuine
    // phase boundaries. Do not turn every phase into an action in one stage.
    const normalized = (title: string) => title.trim().toLowerCase();
    const chosen = programDraft.phases.map((phase, phaseIndex) => ({
      phaseIndex,
      title: String(phase.title || '').trim().slice(0, 160),
      description: String(phase.description || '').trim().slice(0, 800),
      moves: phase.moves.filter((_, moveIndex) =>
        selectedProgramMoves.includes(`${phaseIndex}:${moveIndex}`)).map(move => ({
          title: String(move.title || '').trim().slice(0, 180),
          steps: Array.isArray(move.steps) ? move.steps.map(step => String(step).trim()).filter(Boolean).slice(0, 8) : [],
        })),
    })).filter(phase => phase.moves.length > 0);
    if (!chosen.length) {
      setGuidanceResponse('Choose at least one upcoming Move to include in your program. Nothing was changed.');
      return;
    }
    if (chosen.some(phase => !phase.title || phase.moves.some(move => !move.title || !move.steps.length)))
      throw new Error('Every selected phase needs a title and actionable steps. Ask Coach to revise the draft.');
    if (new Set(chosen.map(phase => normalized(phase.title))).size !== chosen.length)
      throw new Error('Give each proposed milestone a distinct title before saving.');

    const stageTitles = new Set(existingStages.filter((stage: any) => stage.id !== milestone.id)
      .map((stage: any) => normalized(String(stage.title ?? ''))));
    if (chosen.some(phase => stageTitles.has(normalized(phase.title))))
      throw new Error('That program repeats an existing milestone. Review the Path and ask Coach for a revised plan.');

    // One phase matching the current milestone can add sessions there;
    // any genuinely new phases are future milestones, never auto-achieved.
    const nextPhases = chosen.filter(phase => normalized(phase.title) !== normalized(current.title));
    const firstPosition = Math.max(-1, ...existingStages.map((m: any) => Number(m.position ?? -1))) + 1;
    const rows = nextPhases.map((phase, i) => ({
      user_id: user.id, goal_id: milestone.goal_id,
      title: phase.title, description: phase.description || null,
      status: 'pending', weight: 1, position: firstPosition + i,
    }));
    const stageIds = new Map<number, string>();
    chosen.filter(phase => normalized(phase.title) === normalized(current.title))
      .forEach(phase => stageIds.set(phase.phaseIndex, current.id));
    if (rows.length) {
      const { data: addedStages, error: stageError } = await supabase.from('milestones')
        .insert(rows).select('id,position');
      if (stageError || !addedStages || addedStages.length !== rows.length)
        throw stageError ?? new Error('Could not save all proposed milestones.');
      insertedIds = addedStages.map((item: any) => String(item.id));
      const positionIds = new Map<number,string>(addedStages.map((item: any) =>
        [Number(item.position), String(item.id)] as [number,string]));
      nextPhases.forEach((phase, i) => {
        const stageId = positionIds.get(firstPosition + i);
        if (stageId) stageIds.set(phase.phaseIndex, stageId);
      });
    }

    // Repeated sessions can be legitimate across DIFFERENT milestones.
    // Never add an exact duplicate inside the same milestone on reapproval.
    const already = new Set((actionResult.data ?? []).map((action: any) =>
      `${action.milestone_id}:${normalized(String(action.title ?? ''))}`));
    const toSave = chosen.flatMap(phase => phase.moves.filter(move => {
      const id = stageIds.get(phase.phaseIndex);
      if (!id) throw new Error('Could not connect a future milestone to its Moves.');
      const key = `${id}:${normalized(move.title)}`;
      if (already.has(key) || already.has(`${id}:${normalized(`${phase.title}: ${move.title}`)}`)) return false;
      already.add(key); // deduplicate within the approved draft too
      return true;
    }).map(move => ({...move, phaseIndex: phase.phaseIndex})));
    const maxPosition = Math.max(-1, ...(actionResult.data ?? []).map((action: any) => Number(action.position ?? -1)));
    const actionRows = toSave.map((move, index) => ({
      user_id: user.id, goal_id: milestone.goal_id,
      milestone_id: stageIds.get(move.phaseIndex),
      title: move.title, steps: move.steps, completed_steps: [],
      status: 'pending', type: 'task', position: maxPosition + index + 1,
      // No arbitrary timer length is activated without the user's review.
      estimated_minutes: null,
    }));
    if (!actionRows.length && !rows.length) {
      setGuidanceResponse('Those sessions already exist in this milestone. Nothing was added.');
      return;
    }
    if (actionRows.length) {
      const { error: actionsError } = await supabase.from('actions').insert(actionRows);
      if (actionsError) throw actionsError;
    }
    insertedIds = []; // The new stages have actions; never remove them if optional history fails.
    const { error: eventError } = await supabase.from('events').insert({
      user_id: user.id, object_id: milestone.goal_id, event_type: 'program_approved',
      metadata: { source: 'user_approved', milestone_id: current.id,
        futureMilestones: nextPhases.map(p => p.title), addedMoves: actionRows.length,
        program: programDraft },
    });
    if (eventError) console.warn('Program saved, but approval history could not be logged:', eventError.message);
    setProgramDraft(null);
    setSelectedProgramMoves([]);
    setGuidanceResponse(`Saved ${actionRows.length} Move${actionRows.length===1?'':'s'} in ` +
      `${nextPhases.length} new future milestone${nextPhases.length===1?'':'s'}. ` +
      'Your active milestone and previously recorded work are unchanged. Future milestones are not achievements until you confirm them.');
  } catch (err: any) {
    let incompleteCleanup = false;
    if (insertedIds.length && rollbackOwnerId) {
      const rollback = await supabase.from('milestones').delete().in('id', insertedIds)
        .eq('user_id', rollbackOwnerId);
      if (rollback.error) {
        incompleteCleanup = true;
        console.warn('Program staging cleanup needs attention:', rollback.error.message);
      }
    }
    console.error('Could not apply program:', err);
    Alert.alert('Program not saved', (err?.message ?? 'Try again.') +
      (incompleteCleanup ? '\n\nSome proposed future milestones may remain. Reopen YOUR PATH and review before retrying.' : ''));
  } finally {
    programSaveLock.current = false;
    setProgramSaving(false);
  }
}

  useEffect(() => {
    if (!endAt) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setSecondsLeft(left);
     if (left === 0) {
  if (handledTimerEndRef.current === endAt) return;
  handledTimerEndRef.current = endAt;

  if (advanceGuidedStage(endAt)) {
    return;
  }

  setEndAt(null);
  setTimerDone(true);
        if (Date.now() - endAt < 2000) {
  Vibration.vibrate(400);
  if (voiceModeRef.current) playAudioClip(cueFinish);
}
        void clearTimerState().catch((error) => {
  console.error('Could not clear completed timer:', error);
});
       const current = activitySessionRef.current;

if (current && current.status !== 'completed') {
 const completed = {
  ...stopActivitySession(current),
  metrics: {
    ...current.metrics,
    duration_seconds: current.startedAt
      ? Math.max(
          0,
          Math.round(
            (Date.now() - new Date(current.startedAt).getTime()) / 1000
          )
        )
      : 0,
  },
};

  activitySessionRef.current = completed;
  setActivitySession(completed);

  void saveActivitySession(completed).catch((error) => {
    console.error('Could not save completed activity:', error);
    Alert.alert(
      'Activity not saved',
      'Your timer finished, but the activity record could not be saved.'
    );
  });
}

  
        Vibration.vibrate([0, 400, 200, 400]);
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [endAt]);
useEffect(() => {
  const subscription = AppState.addEventListener(
    'change',
    (state) => {
      if (state === 'active' && endAt) {
        const remaining = Math.max(
          0,
          Math.ceil((endAt - Date.now()) / 1000)
        );

        setSecondsLeft(remaining);
      }
    }
  );

  return () => subscription.remove();
}, [endAt]);
useEffect(() => {
  let cancelled = false;

  async function recoverTimer() {
    try {
      const saved = await loadTimerState();

      if (cancelled || !saved) return;

      if (saved.session.milestoneId !== milestoneId) return;
      if (saved.session.status !== 'active') return;
const stages = saved.guidedTimerStages ?? [];
let recoveredIndex = saved.guidedStageIndex ?? 0;
let recoveredEndAt = saved.endAt;

while (
  recoveredIndex < stages.length - 1 &&
  recoveredEndAt <= Date.now()
) {
  recoveredIndex += 1;
  recoveredEndAt += stages[recoveredIndex].seconds * 1000;
}

if (recoveredIndex !== (saved.guidedStageIndex ?? 0)) {
  saved.endAt = recoveredEndAt;
  saved.guidedStageIndex = recoveredIndex;

  void saveTimerState(saved).catch((error) => {
    console.error('Could not save recovered guided stage:', error);
  });
}
      const remaining = Math.max(
        0,
        Math.ceil((saved.endAt - Date.now()) / 1000)
      );

      if (remaining === 0) {
  const finished = {
  ...stopActivitySession(
    saved.session,
    new Date(saved.endAt).toISOString()
  ),
  metrics: {
    ...saved.session.metrics,
    duration_seconds: saved.session.startedAt
      ? Math.max(
          0,
          Math.round(
            (saved.endAt -
              new Date(saved.session.startedAt).getTime()) / 1000
          )
        )
      : 0,
  },
};

  await saveActivitySession(finished);
  await clearTimerState();

  if (cancelled) return;

  activitySessionRef.current = finished;
  setActivitySession(finished);
  setSecondsLeft(0);
  setEndAt(null);
  setTimerDone(true);

  return;
}

      activitySessionRef.current = saved.session;
      setActivitySession(saved.session);
      setGuidedTimerStages(saved.guidedTimerStages ?? []);
      setGuidedStageIndex(saved.guidedStageIndex ?? 0);
      setSecondsLeft(remaining);
      setEndAt(saved.endAt);
      setTimerDone(false);
    } catch (error) {
      console.error('Could not recover timer:', error);
    }
  }

  void recoverTimer();

  return () => {
    cancelled = true;
  };
}, [milestoneId]);
  // load the milestone, its pending Next Move, and its progress entries
  useEffect(() => {
    let cancelled = false;

    async function loadWorkspace() {
      if (!milestoneId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);

      try {
        const { data: milestoneData, error: milestoneError } = await supabase
          .from('milestones')
          .select('*')
          .eq('id', milestoneId)
          .single();
        if (milestoneError) throw milestoneError;

        const { data: moveData, error: moveError } = await supabase
          .from('actions')
          .select('*')
          .eq('milestone_id', milestoneId)
          .eq('status', 'pending')
          .order('position', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (moveError) throw moveError;

        const { data: progressData, error: progressError } = await supabase
          .from('progress_entries')
          .select('*')
          .eq('milestone_id', milestoneId)
          .order('created_at', { ascending: false });
        if (progressError) console.error('Could not load progress entries:', progressError);

        if (cancelled) return;
        setMilestone(milestoneData);
        // A goal title makes resource searches relevant to the actual goal.
        void supabase.from('goals').select('title').eq('id', milestoneData.goal_id)
          .maybeSingle().then(({ data }) => {
            if (!cancelled) setParentGoalTitle(String(data?.title ?? ''));
          });
        setNextMove(moveData);
        setProgressEntries(progressError ? [] : progressData ?? []);
      } catch (err: any) {
        console.error('Milestone workspace load error:', err);
        if (!cancelled) setError(err?.message ?? 'Could not load milestone workspace.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, [milestoneId]);

  /* ---------- actions ---------- */

  async function askCoachForCurrentTask() {
    if (!milestone?.goal_id || !nextMove || askingCurrentMoveCoach) return;
    setAskingCurrentMoveCoach(true);
    setCurrentMoveCoachHelp(null);
    setCurrentMoveCoachError(null);
    try {
      const selected = workoutPlan ? `${nextMove.title}. Explain the intended training adaptation, suitable equipment, pacing and what counts as success. Respect individual HR targets and perceived effort; no universal BPM, no pressure to redline. For distance work use elapsed time and actual measured distance; for duration use a timer; for intervals give exact work/rest and repeat count. Do not claim completion or sensor data.` : distanceRunMove || recommendsConnected ? nextMove.title : nextUnfinishedStep || nextMove.title;
      const result = await getMoveAssistance({
        goalId: String(milestone.goal_id),
        goalTitle: parentGoalTitle || String(milestone.title),
        moveTitle: String(nextMove.title), item: selected,
        completedItems: Array.isArray(nextMove.completed_steps) ? nextMove.completed_steps : [],
      });
      if (result) setCurrentMoveCoachHelp(result);
      else setCurrentMoveCoachError('Coach is unavailable. Your checklist is unchanged.');
    } catch {
      setCurrentMoveCoachError('Coach could not respond. No progress was changed.');
    } finally { setAskingCurrentMoveCoach(false); }
  }

  // Ask for a concrete, reviewable adaptation before training; no fake progress entry required.
  async function requestWorkoutReview(){
    if(!nextMove||!milestone||!workoutPlan||workoutReviewLock.current||reviewedMoveSaveLock.current||runClockRef.current||starterEndRef.current||endAt!==null||secondsLeft>0||fiveKLastElapsed!==null||timerDone)return;
    const identity=moveIdentityRef.current; workoutReviewLock.current=true;setWorkoutReviewing(true);setWorkoutProposal(null);
    try{
      const response=await getGoalCoachResponse({goalId:milestone.goal_id,goalTitle:parentGoalTitle||milestone.title,nextMoveTitle:nextMove.title,nextMoveMinutes:nextMove.estimated_minutes??null,nextMoveSteps:Array.isArray(nextMove.steps)?nextMove.steps:[],completedSteps:Array.isArray(nextMove.completed_steps)?nextMove.completed_steps:[],milestones:[String(milestone.title)],progressEntries:progressEntries.slice(0,20).map(entry=>({entry_type:String(entry.entry_type??'note'),content:String(entry.content??''),created_at:entry.created_at})),userMessage:['I want to REVIEW one specific alternative Current Move before training. Return ADJUST_MOVE and needs_adaptation with a concrete proposedMove when appropriate. Preserve my goal, milestone and schedule. Use actual history and my preference. A 5K goal does not mean every workout is a 5K. Choose one suitable activity, including a concrete distance or duration in the action title, or exact interval repeats/work/rest in steps. Explain purpose, suitable equipment, pacing and intended adaptation; avoid universal HR thresholds, unverified personal readings, compulsory maximum efforts or promises of fat loss. Do not change or complete anything. If a safe change is not appropriate, explain why.',workoutPreference.trim()?`My preference: ${workoutPreference.trim().slice(0,350)}`:''].filter(Boolean).join(' ')});
      if(moveIdentityRef.current!==identity)return;
      setWorkoutProposal({identity,message:response?.message?.trim()||'Review the proposed workout before making a change.',move:getReviewableMove(response)});
    }catch{if(moveIdentityRef.current===identity)setWorkoutProposal({identity,message:'Coach could not connect. Your Current Move is unchanged.',move:null});}
    finally{workoutReviewLock.current=false;setWorkoutReviewing(false);}
  }

  async function toggleStep(step: string) {
    if (!nextMove || savingStep) return;
    setCurrentMoveCoachHelp(null);
    setCurrentMoveCoachError(null);

    const before: string[] = Array.isArray(nextMove.completed_steps) ? nextMove.completed_steps : [];
    const after = before.includes(step) ? before.filter((x) => x !== step) : [...before, step];

    setNextMove((m: any) => ({ ...m, completed_steps: after })); // update the screen immediately
    setSavingStep(true);

    const { error: saveError } = await supabase
      .from('actions')
      .update({ completed_steps: after })
      .eq('id', nextMove.id);

    setSavingStep(false);

    if (saveError) {
      console.error('Could not save completed step:', saveError);
      setNextMove((m: any) => ({ ...m, completed_steps: before })); // put it back
      Alert.alert('Could not save', 'That step was not saved. Please try again.');
    }
  }

  async function completeNextMove() {
    if (!nextMove || completing || reviewedMoveSaveLock.current || runClockRef.current!==null || secondsLeft>0 || endAt !== null || starterEndRef.current !== null) {
      if (runClockRef.current!==null || secondsLeft>0 || endAt !== null || starterEndRef.current !== null) {
        Alert.alert('Finish the active timer', 'End the current timer before confirming this Move.');
      }
      return;
    }
    setCompleting(true);
    const finished = {id:String(nextMove.id),title:String(nextMove.title)};
    try {
      await completeNextMoveEngine(nextMove.id);
      setFiveKLastElapsed(null);setFiveKElapsed(0);setDidRunFull5K(false);setShowFinishResult(false);setFinishResultMessage('');setFinishTimeInput('');setFinishNote('');setWorkoutProposal(null);setWorkoutPreference('');setCurrentMoveCoachHelp(null);setTimerDone(false);
      // This is the only Move-completion write; existing Path Stone rendering
      // uses the completed action. Do NOT create a second artificial stone.
      // Sensitive real-life responsibilities deserve a quiet, private
      // acknowledgement rather than an automatic celebratory bump.
      const quietRecognition = chooseGoalSupportTone([parentGoalTitle, String(milestone?.title ?? ''), finished.title].join(' ')) === 'quiet';
      if (!quietRecognition) playGoalItFeedback();
      setJustCompletedMove(finished);
      setNextMoveDraft(null);
      setPostMoveMessage(quietRecognition
        ? 'This action is saved. Nothing else has been marked complete; you can continue when ready.'
        : isPlanningMove(finished.title)
          ? 'Your planning decision is a Path Stone. No run, distance, or milestone has been recorded.'
          : 'Your completed Move is recorded as a Path Stone. Your milestone and goal are still separate.');
      const { data: pending, error: pendingError } = await supabase.from('actions')
        .select('*').eq('milestone_id',milestoneId).eq('status','pending')
        .order('position',{ascending:true}).limit(1).maybeSingle();
      if (pendingError) {
        console.warn('Could not check the next approved Move:',pendingError);
        setNextMove(null);
        setPostMoveMessage('Move saved. Return to YOUR PATH to load the latest plan.');
      } else {
        setNextMove(pending ?? null);
        if (pending) setPostMoveMessage(quietRecognition
          ? 'Saved. Another agreed Current Move is available when you are ready.'
          : 'Move saved. Another approved Current Move is ready below.');
      }
      workspaceScrollRef.current?.scrollTo({y:0,animated:true});
    } catch (err: any) {
      console.error('Could not complete Next Move:', err);
      Alert.alert('Could not complete', err?.message || 'Please try again.');
    } finally {
      setCompleting(false);
    }
  }

  async function saveConfirmed5KResult() {
    if (!milestone?.goal_id || savingFinishResult || finishSaveLock.current) return;
    if (!didRunFull5K) {
      Alert.alert('Confirm your run', 'Only record a 5K finish if you actually covered the full distance.');
      return;
    }
    const seconds = parseFinishTime(finishTimeInput);
    if (seconds === null) {
      Alert.alert('Check your finish time', 'Enter minutes:seconds (24:18) or hours:minutes:seconds (1:04:18).');
      return;
    }
    finishSaveLock.current = true;
    setSavingFinishResult(true);
    try {
      const {data:{user},error:authError} = await supabase.auth.getUser();
      if (authError || !user) throw authError ?? new Error('Sign in to save your run.');
      const formatted = formatFinishTime(seconds);
      const note = finishNote.trim();
      const content = `Completed a 5K in ${formatted}${note ? ` — ${note.slice(0,500)}` : ''}`;
      const {data, error:insertError} = await supabase.from('progress_entries')
        .insert({user_id:user.id,goal_id:milestone.goal_id,milestone_id:milestone.id,
          action_id:nextMove?.id ?? justCompletedMove?.id ?? null,
          entry_type:'result',content,
          metadata:{source:'user_confirmed_5k',distance_km:5,elapsed_seconds:seconds,
            timing_source:'manual_entry',health_data_included:false}})
        .select('*').single();
      if (insertError || !data) throw insertError ?? new Error('Could not save the 5K result.');
      setProgressEntries(prev=>[data,...prev]);
      setLastRecordedProgress({id:data.id,entry_type:'result',content});
      setFinishResultMessage(`Saved: your confirmed 5K time was ${formatted}.`);
      setShowFinishResult(false);
      setDidRunFull5K(false);
      setFinishTimeInput('');
      setFinishNote('');
      setFiveKLastElapsed(null);
      // A result is evidence, not permission to mark a Move, Milestone or goal
      // achieved. Goal completion remains an explicit choice in YOUR PATH.
    } catch (err:any) {
      Alert.alert('Result not saved',err?.message ?? 'Try again.');
    } finally {
      finishSaveLock.current = false;
      setSavingFinishResult(false);
    }
  }

  async function requestAnotherMove() {
    if (!justCompletedMove || !milestone?.goal_id || nextMove || thinkingNextMove) return;
    const direction = postMovePreference.trim();
    setThinkingNextMove(true);
    setPostMoveMessage('');
    try {
      const {data:goalData,error:goalError} = await supabase.from('goals')
        .select('title,status,is_practice').eq('id',milestone.goal_id).single();
      if (goalError || !goalData) throw goalError ?? new Error('Goal not found.');
      if (goalData.status !== 'active') {
        setPostMoveMessage('This goal is already achieved or closed. Return to YOUR PATH to celebrate and choose whether to begin a new Path.');
        return;
      }
      const {data:liveMilestone,error:milestoneError} = await supabase.from('milestones')
        .select('status,title,description').eq('id',milestone.id).single();
      if (milestoneError || !liveMilestone) throw milestoneError ?? new Error('Milestone not found.');
      if (liveMilestone.status !== 'active') {
        setPostMoveMessage('Your milestone is ready for review or has already been completed. Open YOUR PATH before adding another Move.');
        return;
      }
      const {data:pending,error:pendingError} = await supabase.from('actions')
        .select('*').eq('milestone_id',milestone.id).eq('status','pending')
        .order('position',{ascending:true}).limit(1).maybeSingle();
      if (pendingError) throw pendingError;
      if (pending) {
        setNextMoveDraft(null);
        setNextMove(pending);
        setPostMoveMessage('Your approved next Move is already waiting. No duplicate was created.');
        return;
      }
      const [{data:completedMoves,error:movesError},{data:recentEntries,error:entriesError},scheduleRaw] = await Promise.all([
        supabase.from('actions').select('title,completed_at').eq('milestone_id',milestone.id)
          .eq('status','completed').order('completed_at',{ascending:false}).limit(12),
        supabase.from('progress_entries').select('entry_type,content,created_at').eq('milestone_id',milestone.id)
          .order('created_at',{ascending:false}).limit(15),
        AsyncStorage.getItem(`goal-schedule-${milestone.goal_id}`),
      ]);
      if (movesError || entriesError) throw movesError ?? entriesError;
      let scheduleSummary = 'No confirmed schedule supplied; do not choose days or times.';
      try {
        const sched = scheduleRaw ? JSON.parse(scheduleRaw) : null;
        if (Array.isArray(sched?.dayTimes)) {
          scheduleSummary = sched.dayTimes.map((d:any)=>
            `${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][Number(d.day)-1] ?? 'Day'}: ${Array.isArray(d.times)?d.times.join(', '):''}`
          ).join('; ') || scheduleSummary;
        }
      } catch { /* Invalid local schedule cannot authorize changes. */ }
      const {data,error:coachError} = await supabase.functions.invoke('goal-coach',{
        body:{mode:'continue-milestone',goalId:milestone.goal_id,goalTitle:goalData.title,
          currentMilestone:liveMilestone.title,
          milestoneDescription:liveMilestone.description ?? '',
          goalKind:goalData.is_practice?'ongoing':'finite',
          userDirection: direction,
          completedMoves:(completedMoves??[]).map((m:any)=>m.title),
          scheduleSummary,progressEntries:recentEntries??[],
          userMessage:[
            'The person just confirmed completing a Current Move, not a milestone or goal.',
            `Completed: ${justCompletedMove.title}.`,
            'Suggest ONE useful optional next action within the CURRENT unachieved milestone, or request milestone review when its actual outcome is demonstrated.',
            'Do NOT infer a beginner training level from a 5K goal. The user may be an experienced runner pursuing a faster finish time.',
            'If the person already stated the distance and has chosen their schedule, do NOT suggest another goal/date/session-selection questionnaire. Offer ONE concrete, appropriately flexible training session for the user to review, unless a real unresolved safety issue needs attention.',
            'For running, rowing, cycling, walking or swimming, choose one purposeful training session suited to the evidence: easy distance, duration, guided intervals, technique, or a benchmark when warranted. A 5K target does not imply a daily 5K test. Distinguish the action from the goal; put the specific distance or duration in the action title, and give complete work/rest durations and repeat counts for intervals. State the session purpose and any appropriate warm-up/cool-down in the steps. Treat unmeasured distance as unknown.',
            'One completed workout earns one small Path Stone. A full week of workouts may be a meaningful WIN, but is a Milestone only when the person specifically chose that commitment and real completed sessions support it.',
            'A faster confirmed result compared with earlier comparable recorded efforts can support a performance Milestone. A lower heart rate alone cannot prove improved fitness; do not claim a trend without real permissioned comparable sessions.',
            'Respect the person’s actual recorded progress and preference; do not repeat completed work or invent heart-rate, recovery, or missing sessions.',
            'Do not change schedules, start tools, add milestones, or apply any change.',
            direction?`USER PREFERENCE NOW: ${direction.slice(0,1800)}`:'',
          ].filter(Boolean).join(' '),
        },
      });
      if (coachError || data?.error) throw coachError ?? new Error(String(data.error));
      if (data?.milestoneReached === true) {
        setNextMoveDraft(null);
        setPostMoveMessage(data.message || 'This milestone may have been achieved. Review and confirm it in YOUR PATH.');
        return;
      }
      const proposed=data?.proposedMove;
      const title=typeof proposed?.title==='string'?proposed.title.trim().slice(0,180):'';
      const steps=Array.isArray(proposed?.steps)
        ? proposed.steps.filter((x:unknown):x is string=>typeof x==='string'&&!!x.trim())
          .map((x:string)=>x.trim().slice(0,260)).slice(0,5):[];
      if (!title || !steps.length) throw new Error('Coach did not return a usable action. Try again or continue in YOUR PATH.');
      const minutes=typeof proposed.minutes==='number'&&Number.isFinite(proposed.minutes)&&proposed.minutes>0
        ? Math.round(proposed.minutes):null;
      setNextMoveDraft({title,steps,minutes});
      setDraftDirection(direction);
      setPostMoveMessage(data.message || 'Review this suggested Move. Nothing changes unless you approve.');
    } catch(err:any) {
      setPostMoveMessage(err?.message ?? 'Coach is unavailable. Your completed Move is safe.');
    } finally {setThinkingNextMove(false);}
  }

  async function approveAnotherMove() {
    if (!nextMoveDraft || !justCompletedMove || !milestone?.goal_id || thinkingNextMove || savingNextMove || nextMoveSaveLock.current || draftDirection !== postMovePreference.trim()) return;
    if (endAt!==null || secondsLeft>0) {
      Alert.alert('Finish the timer first','Finish or close the timer before approving a new Move.');
      return;
    }
    nextMoveSaveLock.current=true;
    setSavingNextMove(true);
    try {
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if (authError || !user) throw authError ?? new Error('Sign in first.');
      const [{data:goalData,error:goalError},{data:liveMilestone,error:milestoneError},
        {data:existing,error:checkError}] = await Promise.all([
        supabase.from('goals').select('status').eq('id',milestone.goal_id).eq('user_id',user.id).single(),
        supabase.from('milestones').select('status').eq('id',milestone.id).eq('goal_id',milestone.goal_id).single(),
        supabase.from('actions').select('id,position,title,status').eq('milestone_id',milestone.id),
      ]);
      if (goalError || milestoneError || checkError) throw goalError ?? milestoneError ?? checkError;
      if (goalData?.status!=='active'||liveMilestone?.status!=='active')
        throw new Error('This Path changed since Coach made the suggestion. Review the milestone first.');
      const pending=(existing??[]).find((a:any)=>a.status==='pending');
      if (pending) {
        setNextMoveDraft(null);
        throw new Error('Another Current Move is already ready. Reload YOUR PATH; no duplicate was added.');
      }
      if ((existing??[]).some((a:any)=>String(a.title).trim().toLowerCase()===nextMoveDraft.title.toLowerCase()))
        throw new Error('That Move already exists in this milestone. Ask Coach for an alternative.');
      const maxPos=Math.max(-1,...(existing??[]).map((a:any)=>Number(a.position)||0));
      const {data:created,error:insertError}=await supabase.from('actions')
        .insert({user_id:user.id,goal_id:milestone.goal_id,milestone_id:milestone.id,
          title:nextMoveDraft.title,steps:nextMoveDraft.steps,completed_steps:[],
          estimated_minutes:null,status:'pending',type:'task',position:maxPos+1})
        .select('*').single();
      if (insertError || !created) throw insertError ?? new Error('Could not save the approved Move.');
      setNextMove(created);
      setNextMoveDraft(null);
      setPostMoveMessage('Your approved Current Move is ready. Timers and tools will be prepared from its actual steps. Your schedule did not change.');
    } catch(err:any) {
      Alert.alert('Move unchanged',err?.message ?? 'Try again.');
    } finally {nextMoveSaveLock.current=false;setSavingNextMove(false);}
  }

  async function recordProgress() {
    const content = progressText.trim();
    if (!content || !milestone || savingProgress) return;

    setSavingProgress(true);
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user) throw userError ?? new Error('No signed-in user.');

      const { data, error: insertError } = await supabase
        .from('progress_entries')
        .insert({
          user_id: user.id,
          goal_id: milestone.goal_id,
          milestone_id: milestone.id,
          action_id: nextMove?.id ?? null,
          entry_type: progressType,
          content,
        })
        .select('*')
        .single();
      if (insertError) throw insertError;

      setProgressEntries((current) => [data, ...current]);
      setProgressText('');
      setShowProgressForm(false);
      setLastRecordedProgress({ id: data.id, entry_type: progressType, content });
      setProgressCoachMessage(null);
      setReviewedMove(null);
      setCanRequestAlternative(false);
      // Recording is evidence; it does not automatically complete any action.
      // The optional Coach review below can help the user decide what to do next.
    } catch (err: any) {
      console.error('Could not record progress:', err);
      Alert.alert('Could not record', err?.message || 'Please try again.');
    } finally {
      setSavingProgress(false);
    }
  }

  async function reviewRecordedProgress(
    requestConcreteAlternative = false,
    existingEntry?: { id: string; entry_type: ProgressEntryType; content: string }
  ) {
    const reviewedEntry = existingEntry ?? lastRecordedProgress;
    if (!reviewedEntry || !milestone || reviewingProgress || !nextMove) return;

    // Re-review a saved entry without asking the user to record it twice.
    if (existingEntry) setLastRecordedProgress(existingEntry);
    setReviewingProgress(true);
    setProgressCoachMessage(null);
    setReviewedMove(null);
    setCanRequestAlternative(false);
    try {
      // The goal's name is different from the milestone's name.
      const { data: parentGoal } = await supabase
        .from('goals')
        .select('title')
        .eq('id', milestone.goal_id)
        .maybeSingle();

      const latestEntries = progressEntries.slice(0, 20).map((entry) => ({
        entry_type: String(entry.entry_type ?? 'note'),
        content: String(entry.content ?? ''),
        created_at: entry.created_at,
      }));

      const response = await getGoalCoachResponse({
        goalId: milestone.goal_id,
        goalTitle: parentGoal?.title ?? milestone.title,
        nextMoveTitle: nextMove.title,
        nextMoveMinutes: nextMove.estimated_minutes ?? null,
        nextMoveSteps: Array.isArray(nextMove.steps) ? nextMove.steps : [],
        completedSteps: Array.isArray(nextMove.completed_steps)
          ? nextMove.completed_steps : [],
        milestones: [String(milestone.title)],
        progressEntries: latestEntries,
        userMessage:
          `Please review my newly recorded ${reviewedEntry.entry_type} for ` +
          `the milestone "${milestone.title}": "${reviewedEntry.content}". ` +
          (requestConcreteAlternative
            ? 'I explicitly want to REVIEW a specific alternative Current Move. ' +
              'If changing the Move is appropriate and safe, return action ADJUST_MOVE, ' +
              'moveStatus needs_adaptation, and a concrete proposedMove with a title, ' +
              'estimated minutes (or null), and actionable checklist steps. ' +
              'Avoid painful or unsafe activity. If no safe change can be proposed, ' +
              'explain why instead of inventing an activity. '
            : 'Consider whether the existing Current Move remains appropriate. ' +
              'If a change is actually needed, include a concrete proposedMove ' +
              'with a title, minutes (or null), and actionable steps; ' +
              'do not merely say that a plan could be adjusted. ') +
          'If pain or possible injury was reported, do not assume it has resolved ' +
          'or suggest an activity that could aggravate it; recommend appropriate ' +
          'human assessment when needed. ' +
          'Do not mark work complete or apply any change without my approval.',
      });

      setProgressCoachMessage(
        response?.message?.trim() ||
          "The Coach couldn't provide a suggestion right now. Your progress was saved."
      );
      const move = getReviewableMove(response);
      setReviewedMove(move);

      // A NOTE about pain may still signal a blocker. Offer a second,
      // explicit request if the first Coach call supplied only general advice.
      const concerningNote = /\b(pain|painful|hurting|hurt|injur|unable|couldn't|cannot|can't|stopped)\b/i
        .test(reviewedEntry.content);
      setCanRequestAlternative(Boolean(!move && response && (
        response.action === 'ADJUST_MOVE' ||
        response.moveStatus === 'needs_adaptation' ||
        reviewedEntry.entry_type === 'blocker' || concerningNote
      )));
    } catch (error) {
      console.error('Could not review recorded progress:', error);
      setProgressCoachMessage("The Coach couldn't connect right now. Your progress was saved.");
    } finally {
      setReviewingProgress(false);
    }
  }

  async function approveReviewedMove(explicitProposal?: ReviewedMoveProposal) {
    const proposal=explicitProposal??reviewedMove;
    if (explicitProposal && (workoutProposal?.identity!==moveIdentityRef.current || workoutProposal.move!==explicitProposal || workoutReviewLock.current || fiveKLastElapsed!==null || timerDone)) return;
    if (!proposal || !nextMove || !milestone ||
        approvingReviewedMove || reviewedMoveSaveLock.current) return;

    // Don't change the workout underneath an active or paused timer.
    if (endAt !== null || secondsLeft > 0 || runClockRef.current!==null || starterEndRef.current!==null) {
      Alert.alert('Finish this timer first',
        'End the current timer before changing its associated Next Move.');
      return;
    }

    reviewedMoveSaveLock.current = true;
    setApprovingReviewedMove(true);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) throw userError ?? new Error('You must be signed in.');

      // Recheck the database: another device or screen may have changed the
      // action or its checked-off work since the Coach reviewed it.
      const { data: current, error: checkError } = await supabase
        .from('actions')
        .select('*')
        .eq('id', nextMove.id)
        .eq('user_id', user.id)
        .single();
      if (checkError || !current) throw checkError ?? new Error('Next Move not found.');
      if (current.status !== 'pending' || current.title !== nextMove.title ||
          JSON.stringify(current.steps ?? []) !== JSON.stringify(nextMove.steps ?? []) ||
          JSON.stringify(current.completed_steps ?? []) !==
          JSON.stringify(nextMove.completed_steps ?? [])) {
        throw new Error('Your Current Move changed since the review. Reopen the workspace and request a fresh suggestion.');
      }

      // A snapshot of the old action is a prerequisite to replacement. Keep
      // the previous title, checklist, estimate, and completed work in Path
      // history even though the live action will use the new instructions.
      const { error: historyError } = await supabase.from('events').insert({
        user_id: user.id,
        object_id: milestone.goal_id,
        event_type: 'next_move_before_adaptation',
        metadata: {
          milestone_id: milestone.id,
          action_id: current.id,
          progress_entry_id: lastRecordedProgress?.id ?? null,
          original: {
            title: current.title,
            steps: current.steps ?? [],
            completed_steps: current.completed_steps ?? [],
            estimated_minutes: current.estimated_minutes ?? null,
          },
          approved_proposal: proposal,
          saved_at: new Date().toISOString(),
        },
      });
      if (historyError) throw new Error(
        'The original Move could not be preserved in history. No changes were made: ' + historyError.message);

      // Keep completed steps as completed on the same action. They remain
      // visible in the checklist, followed by only the NEW actionable steps.
      const previouslyCompleted: string[] = Array.isArray(current.completed_steps)
        ? current.completed_steps.filter((step: unknown): step is string => typeof step === 'string')
        : [];
      const updatedSteps = Array.from(new Set([
        ...previouslyCompleted,
        ...proposal.steps.filter((step) => !previouslyCompleted.includes(step)),
      ]));
      const { data: updated, error: saveError } = await supabase
        .from('actions')
        .update({
          title: proposal.title,
          estimated_minutes: proposal.minutes,
          steps: updatedSteps,
        })
        .eq('id', current.id)
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .eq('title', current.title)
        .select('*')
        .maybeSingle();
      if (saveError || !updated) throw saveError ??
        new Error('The original Move changed before the update. Please reload.');

      // Record the approved change alongside ordinary milestone progress so
      // the user can see why the active Move is different. The pre-change
      // event above remains the complete immutable record of its old steps.
      const { data: decisionEntry, error: decisionError } = await supabase
        .from('progress_entries')
        .insert({
          user_id: user.id,
          goal_id: milestone.goal_id,
          milestone_id: milestone.id,
          action_id: current.id,
          entry_type: 'decision',
          content: `Approved a Next Move adjustment: "${current.title}" → "${updated.title}".`,
        })
        .select('*')
        .single();
      if (decisionError) {
        console.warn('Move updated, but the readable milestone history could not be added:', decisionError.message);
      } else if (decisionEntry) {
        setProgressEntries((entries) => [decisionEntry, ...entries]);
      }

      setNextMove(updated);
      setWorkoutProposal(null);setCurrentMoveCoachHelp(null);setWorkoutPreference('');
      setReviewedMove(null);
      setCanRequestAlternative(false);
      setShowTimerMenu(false);
      setShowAllTimerStages(false);
      setProgressCoachMessage(
        'Adjustment approved. Your updated Current Move and timer suggestions are ready above. ' +
        'The original instructions and completed work are preserved in your Path history. ' +
        'Your schedule and reminders have not changed.'
      );
    } catch (error: any) {
      console.error('Could not approve suggested Next Move:', error);
      Alert.alert('Current Move unchanged', error?.message ?? 'Please try again.');
    } finally {
      reviewedMoveSaveLock.current = false;
      setApprovingReviewedMove(false);
    }
  }

 function startTimer(
  suggestedSeconds?: number,
  guided?: { stages: TimerStage[]; stageIndex: number }
) {
  if (endAt!==null || secondsLeft>0 || starterEndRef.current !== null || runClockRef.current!==null || !runClockReady) {
    Alert.alert('Timer already active','Pause, resume, or end your existing workout before starting another.');
    return;
  }
  const minutes = Number(timerMinutes || 0);
  const seconds = Number(timerSeconds || 0);
  const totalSeconds = suggestedSeconds ?? (minutes * 60 + seconds);
  if (!Number.isFinite(totalSeconds) || totalSeconds<=0 || seconds<0 || seconds>59) return;
  if (!guided?.stages?.length) {
    setGuidedTimerStages([]);
    setGuidedStageIndex(0);
  }
  const manualContext = [nextMove?.title, parentGoalTitle].filter(Boolean).join(' ');
  const firstLabel = guided?.stages?.[guided.stageIndex]?.label ??
    (/\b(run|jog|walk|practice|guitar|piano|stretch|rest|breathe|meditate|lift|focus|study|work|clean|prep)\b/i.test(manualContext)
      ? manualContext : '');
  // Keep all five seconds OUTSIDE the workout timer and recording.
  beginAfterFiveSecondStarter(() => beginTimedSession(totalSeconds,guided), firstLabel);
  setShowTimerMenu(false);
 }

 function beginTimedSession(
  totalSeconds: number,
  guided?: { stages: TimerStage[]; stageIndex: number }
 ) {
    // Activate guided stages at GO, not when preparation begins.
    if (guided?.stages?.length) {
      setGuidedTimerStages(guided.stages);
      setGuidedStageIndex(guided.stageIndex);
    }
    if (nextMove && milestone) {
  const session: ActivitySession = {
    id: `${nextMove.id}-${Date.now()}`,
    goalId: milestone.goal_id,
    milestoneId: milestone.id,
    actionId: nextMove.id,
    status: 'ready',
    metrics: {},
  };

const startedSession = startActivitySession(session);
activitySessionRef.current = startedSession;
setActivitySession(startedSession);

void saveActivitySession(startedSession).catch((error) => {
  console.error('Could not save activity session:', error);
  Alert.alert(
    'Activity not saved',
    'Your timer is running, but the activity record could not be saved.'
  );
});}
    setTimerDone(false);
const finishTime = Date.now() + totalSeconds * 1000;
setEndAt(finishTime);
  // Stage name and GO are announced by the five-second pre-start logic.
void cancelTimerNotifications()
  .then(async () => {
  if (guided?.stages && guided.stages.length > 1) {
    const count = await scheduleGuidedTimerNotifications(
      guided.stages,
      finishTime,
      voiceModeRef.current,
    );
    if (!count) setLockedCueNotice('Turn on GOAL’D IN notifications for screen-off stage alerts.');
    else setLockedCueNotice(null);
  } else {
    const id = await scheduleTimerNotification(finishTime, voiceModeRef.current);
    if (!id) setLockedCueNotice('Turn on GOAL’D IN notifications for screen-off timer alerts.');
    else setLockedCueNotice(null);
  }
})
  .catch((error) => {
    console.error('Could not schedule timer notifications:', error);
  });

if (activitySessionRef.current) {
  void saveTimerState({
    endAt: finishTime,
    session: activitySessionRef.current,
      guidedTimerStages: guided?.stages,
  guidedStageIndex: guided?.stageIndex,
  }).catch((error) => {
    console.error('Could not preserve timer:', error);
    Alert.alert(
      'Timer recovery unavailable',
      'The timer is running, but it may not survive closing the app.'
    );
  });
}
    setShowTimerMenu(false);
  }
// START RUN uses an elapsed-time stopwatch. The user—not the timer—confirms
// the full 5K. It never grants a Path Stone or changes a future Move.
function launchFiveKRun(){
  if(!runClockReady || runClockRef.current!==null || endAt!==null || secondsLeft>0 || starterEndRef.current!==null){
    Alert.alert('Workout already active','Finish your current timer before starting another.');return;
  }
  beginAfterFiveSecondStarter(()=>{
    const startedAt=Date.now();
    setFiveKLastElapsed(null);
    setFiveKElapsed(0);
    setDidRunFull5K(false);setFinishTimeInput('');setFinishNote('');setFinishResultMessage('');setShowFinishResult(false);
    updateRunClock({originalStartedAt:startedAt,runningSince:startedAt,accumulatedMs:0,actionId:nextMove?.id,goalId:milestone?.goal_id});
    if(nextMove&&milestone){
      const session:ActivitySession={id:nextMove.id+'-'+startedAt,goalId:milestone.goal_id,
        milestoneId:milestone.id,actionId:nextMove.id,status:'ready',metrics:{}};
      const started=startActivitySession(session,new Date(startedAt).toISOString());
      activitySessionRef.current=started;setActivitySession(started);
      void saveActivitySession(started).catch(err=>{console.warn('Run recording not saved:',err);Alert.alert('Activity not saved','Run started, but its activity record could not be saved.');});
    }
  }); // GO only; no redundant start-running cue.
}
function resetStoppedRun(){
  if(finishSaveLock.current)return;
  const clock=runClockRef.current;
  Alert.alert('Reset activity timer?',clock?'End this recording and keep its elapsed activity in history, then reset to zero. This does not confirm a distance or complete a Move.':'Saved activity and confirmed results stay in your history. The current unsaved result is cleared.',[
    {text:'Keep',style:'cancel'},{text:'Reset',onPress:()=>{
      if(finishSaveLock.current || runClockRef.current!==clock)return;
      cancelStarter();
      if(clock)finishFiveKStopwatch();
      setFiveKElapsed(0);setFiveKLastElapsed(null);setDidRunFull5K(false);
      setFinishTimeInput('');setFinishNote('');setFinishResultMessage('');setShowFinishResult(false);
    }}]);
}
function pauseFiveKStopwatch(){
  const clock=runClockRef.current;
  if(!clock||clock.runningSince===null)return;
  const paused=pauseRunClock(clock,Date.now());
  setFiveKElapsed(Math.floor(paused.accumulatedMs/1000));updateRunClock(paused);
  const session=activitySessionRef.current;
  if(session&&session.id===(clock.actionId??nextMove?.id)+'-'+clock.originalStartedAt){
    const next={...session,status:'paused' as const};activitySessionRef.current=next;setActivitySession(next);
  }
}
function resumeFiveKStopwatch(){
  const clock=runClockRef.current;
  if(!clock||clock.runningSince!==null||starterEndRef.current!==null||endAt!==null||secondsLeft>0)return;
  updateRunClock(resumeRunClock(clock,Date.now()));
  const session=activitySessionRef.current;
  if(session&&session.id===(clock.actionId??nextMove?.id)+'-'+clock.originalStartedAt){
    const next={...session,status:'active' as const};activitySessionRef.current=next;setActivitySession(next);
  }
}
function finishFiveKStopwatch(){
  const clock=runClockRef.current;
  if(!clock)return;
  const elapsed=Math.max(0,Math.floor(runElapsedMs(clock,Date.now())/1000));
  const actionId=clock.actionId??nextMove?.id;
  const goalId=clock.goalId??milestone?.goal_id;
  const sessionId=actionId+'-'+clock.originalStartedAt;
  const existing=activitySessionRef.current;
  // Preserve the original activity identity across pause/resume and screen recovery.
  const session=existing?.id===sessionId?existing:(actionId&&goalId&&milestone ? startActivitySession({
    id:sessionId,goalId,milestoneId:milestone.id,actionId,status:'ready',metrics:{}},new Date(clock.originalStartedAt).toISOString()):null);
  updateRunClock(null);setFiveKElapsed(elapsed);setFiveKLastElapsed(elapsed);
  // Record elapsed activity regardless of distance. 5K finish stays unconfirmed.
  if(session){
    const completed=stopActivitySession(session);
    const result={...completed,metrics:{...completed.metrics,duration_seconds:elapsed}};
    activitySessionRef.current=result;setActivitySession(result);
    void saveActivitySession(result).catch(err=>{console.warn('Run recording not saved:',err);Alert.alert('Activity not saved','Elapsed time is visible, but the activity record did not save. Try recording the result again.');});
  }
  setDidRunFull5K(false);
  setFinishTimeInput(formatFinishTime(elapsed));
  setShowFinishResult(fiveKRunMove);
  setFinishResultMessage(fiveKRunMove?'Elapsed time measured: '+formatFinishTime(elapsed)+'. Confirm the full 5K distance before saving a 5K result.':'');
}
function startGuidedTimer(stages: TimerStage[]) {
  if (stages.length === 0 || starterEndRef.current !== null || endAt !== null || secondsLeft > 0 || runClockRef.current!==null || !runClockReady) return;

  setTimerDone(false);

 startTimer(stages[0].seconds, {
  stages,
  stageIndex: 0,
});
}
function advanceGuidedStage(stageEndAt: number): boolean {
  const nextIndex = guidedStageIndex + 1;
  const nextStage = guidedTimerStages[nextIndex];

  if (!nextStage) return false;

  const nextEndAt =
    stageEndAt + nextStage.seconds * 1000;

  if (voiceModeRef.current) playStageCue(nextStage.label);
  setGuidedStageIndex(nextIndex);
  setSecondsLeft(
    Math.max(0, Math.ceil((nextEndAt - Date.now()) / 1000))
  );
  setTimerDone(false);
  setEndAt(nextEndAt);

  const session = activitySessionRef.current;

  if (session) {
    void saveTimerState({
      endAt: nextEndAt,
      session,
      guidedTimerStages,
      guidedStageIndex: nextIndex,
    }).catch((error) => {
      console.error('Could not save guided stage:', error);
    });
  }


  return true;
}
  function pauseTimer() {
   if (starterEndRef.current !== null) { cancelStarter(); return; }
   [cueFive,cueFour,cueThree,cueTwo,cueOne].forEach(p=>pauseIfAlive(p));
   if (activitySession) {
  const completedSession = {
  ...activitySession,
  status: 'paused' as const,
};
activitySessionRef.current = completedSession;
  setActivitySession(completedSession);

  void saveActivitySession(completedSession).catch((error) => {
    console.error('Could not save completed activity:', error);
    Alert.alert(
      'Activity not saved',
      'Your activity ended, but its record could not be saved.'
    );
  });
}
    const remaining = endAt
  ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
  : secondsLeft;

setSecondsLeft(remaining);
setEndAt(null);
void cancelTimerNotifications().catch((error) => {
  console.error('Could not cancel timer notification:', error);
});
setTimerDone(false);
    void clearTimerState().catch((error) => {
  console.error('Could not clear saved timer:', error);
});
  }
function dismissTimer() {
  cancelStarter();
  [cueFive,cueFour,cueThree,cueTwo,cueOne].forEach(p=>pauseIfAlive(p));
  setGuidedTimerStages([]);
  setGuidedStageIndex(0);
  setEndAt(null);
  setSecondsLeft(0);
  setTimerDone(false);
  setShowTimerMenu(false);

  void cancelTimerNotifications().catch((error) => {
    console.error('Could not cancel timer notification:', error);
  });

  void clearTimerState().catch((error) => {
    console.error('Could not clear dismissed timer:', error);
  });
const currentSession = activitySessionRef.current;

if (currentSession && currentSession.status !== 'completed') {
  const finishedSession = stopActivitySession(currentSession);

  void saveActivitySession(finishedSession).catch((error) => {
    console.error('Could not save ended activity:', error);
    Alert.alert(
      'Activity not saved',
      'The timer was closed, but the activity record could not be saved.'
    );
  });
}
  activitySessionRef.current = null;
  setActivitySession(null);
}
function resumeTimer() {
  if (secondsLeft <= 0 || endAt !== null || starterEndRef.current !== null) return;
  const currentLabel = guidedTimerStages[guidedStageIndex]?.label ?? '';
  beginAfterFiveSecondStarter(() => resumeTimerImmediately(), currentLabel);
}
function resumeTimerImmediately() {
  if (secondsLeft <= 0) return;
if (activitySession) {
  const resumedSession = {
    ...activitySession,
    status: 'active' as const,
  };

  activitySessionRef.current = resumedSession;
  setActivitySession(resumedSession);
  void saveActivitySession(resumedSession).catch((error) => {
  console.error('Could not save resumed activity:', error);
});
}
  const finishTime = Date.now() + secondsLeft * 1000;

  setTimerDone(false);
  setEndAt(finishTime);
  void cancelTimerNotifications()
    .then(async () => {
      // Both scheduling helpers return different Promise values. Await each
      // branch so this callback always resolves as Promise<void>.
      if (guidedTimerStages.length > 1) {
        const count = await scheduleGuidedTimerNotifications(
          guidedTimerStages.slice(guidedStageIndex),
          finishTime,
          voiceModeRef.current,
        );
        if (!count) setLockedCueNotice('Turn on GOAL’D IN notifications for screen-off stage alerts.');
        else setLockedCueNotice(null);
      } else {
        const id = await scheduleTimerNotification(finishTime, voiceModeRef.current);
        if (!id) setLockedCueNotice('Turn on GOAL’D IN notifications for screen-off timer alerts.');
        else setLockedCueNotice(null);
      }
    })
    .catch((error) => {
      console.error('Could not schedule resumed timer notification:', error);
    });
  if (activitySessionRef.current) {
  void saveTimerState({
    endAt: finishTime,
    session: activitySessionRef.current,
    guidedTimerStages,
    guidedStageIndex,
  }).catch((error) => {
    console.error('Could not save resumed timer:', error);
  });
}}
const disconnectHeartRate = async () => {
  // Cancel any in-flight connection and detach listeners before disconnecting.
  hrConnectionAttempt.current++;
  const current = hrConnectionRef.current;
  hrConnectionRef.current = null;
  setHrStatus('idle');
  setHeartBpm(null);
  setHrDeviceId(null);
  setLastHeartReading(0);
  setShowHrScanner(false);
  setHasScannedBle(false);
  setBleDevices([]);
  if (current) {
    try { await current.disconnect(); }
    catch (e) { console.warn('Could not disconnect heart-rate device:', e); }
  }
};

const connectToHeartRate = async (device: ConnectedDevice) => {
  if (hrStatus === 'connecting') return;
  const attempt = ++hrConnectionAttempt.current;
  setDemoHeartRateEnabled(false);
  setHrStatus('connecting');
  // Close the list immediately on selection; show progress beside Workout Live.
  setShowHrScanner(false);
  setBluetoothError('');
  setHeartBpm(null);
  const prior = hrConnectionRef.current;
  hrConnectionRef.current = null;
  if (prior) await prior.disconnect().catch(() => {});
  try {
    const conn = await connectHeartRateDevice(
      getBluetoothManager(), device.id,
      bpm => {
        if (!workspaceAlive.current || hrConnectionAttempt.current !== attempt) return;
        setHeartBpm(bpm);
        setLastHeartReading(Date.now());
        // Recording is user-controlled. Do not save health samples until a timer
        // has explicitly started a workout session. Keep only the latest sample.
        const active = activitySessionRef.current;
        if (active?.status === 'active') {
          activitySessionRef.current = { ...active, metrics: { ...active.metrics, heart_rate_bpm: bpm } };
        }
      },
      message => {
        if (!workspaceAlive.current || hrConnectionAttempt.current !== attempt) return;
        const droppedConnection = hrConnectionRef.current;
        hrConnectionRef.current = null;
        if (droppedConnection) void droppedConnection.disconnect().catch(() => {});
        setHrStatus('error');
        setHeartBpm(null);
        setHrDeviceId(null);
        setBluetoothError('Heart-rate signal lost: ' + message);
      },
    );
    if (!workspaceAlive.current || hrConnectionAttempt.current !== attempt) {
      await conn.disconnect();
      return;
    }
    hrConnectionRef.current = conn;
    setHrDeviceId(device.id);
    setHrDeviceName(device.name);
    setHrStatus('connected');
    // The sensor is connected: collapse scan results and return attention to the workout.
    setShowHrScanner(false);
    setHasScannedBle(false);
    setBleDevices([]);
    setPreferredHrDeviceId(device.id);
    void AsyncStorage.setItem('goaldin-preferred-heart-rate-id-v1',device.id).catch(() => {});
  } catch (error: any) {
    if (!workspaceAlive.current || hrConnectionAttempt.current !== attempt) return;
    setHrStatus('error');
    setHrDeviceId(null);
    // Reopen available results after a failed connection so they can retry.
    setShowHrScanner(true);
    setBluetoothError(error?.message || 'Could not establish a heart-rate connection.');
  }
};

const handleFindBluetoothTools = async () => {
  if (scanningBle || hrStatus === 'connecting') return;
  setShowHrScanner(true);
  setHasScannedBle(false);
  setScanningBle(true);
  setBluetoothError('');
  try {
    const devices = await scanForBluetoothDevices();
    setBleDevices(devices);
    setHasScannedBle(true);
  } catch (error: any) {
    setHasScannedBle(true);
    setBleDevices([]);
    setBluetoothError(error?.message || 'Unable to scan for Bluetooth devices.');
  } finally {
    setScanningBle(false);
  }
};

  /* ---------- states ---------- */

  if (loading) {
    return (
      <SafeAreaView style={[s.page, s.center]}>
        <ActivityIndicator color={G} />
        <Text style={s.loadingText}>Loading workspace...</Text>
      </SafeAreaView>
    );
  }

  if (error || !milestone) {
    return (
      <SafeAreaView style={[s.page, { padding: 18 }]}>
        <Pressable onPress={() => router.back()}>
          <Text style={s.backPlain}>← BACK</Text>
        </Pressable>
        <Text style={s.errTitle}>Workspace unavailable</Text>
        <Text style={s.errText}>{error ?? 'Milestone not found.'}</Text>
      </SafeAreaView>
    );
  }

  /* ---------- derived ---------- */

  const steps: string[] = Array.isArray(nextMove?.steps) ? nextMove.steps : [];
  const completedSteps: string[] = Array.isArray(nextMove?.completed_steps) ? nextMove.completed_steps : [];
  const toolContext = {
    goalTitle: parentGoalTitle,
    milestoneTitle: String(milestone?.title ?? ''),
    nextMoveTitle: String(nextMove?.title ?? ''),
    steps,
    estimatedMinutes: nextMove?.estimated_minutes ?? null,
    availableDevices: bleDevices,
  };
  const timingPolicy = getMoveTimingPolicy(toolContext);
  // Previously estimated_minutes started a timer even for funeral arrangements.
  // An estimate is not a timed activity or consent to offer a countdown.
  const toolSuggestions = analyzeMove(toolContext);
  const toolProfile = getMoveToolProfile(toolContext);
  const timerSuggestion = toolSuggestions.find(tool => tool.type === 'timer');
  const timingNeedsReview = needsTimerReview(toolContext);
  const suggestedGuideSeconds = timerSuggestion?.suggestedSeconds ?? 0;
  const estimatedSeconds = Number(nextMove?.estimated_minutes ?? 0) * 60;
  const timerMismatch = suggestedGuideSeconds > 0 && estimatedSeconds > 0 && Math.abs(suggestedGuideSeconds-estimatedSeconds) > 60;
  const recommendsTuner = toolProfile.tuner;
  const recommendsRhythm = toolProfile.rhythm;
  const workoutPlan=nextMove&&!currentMoveIsPlanning&&timingPolicy.reason!=='sensitive'&&timingPolicy.reason!=='administrative'?classifyWorkoutTitle(String(nextMove.title??'')):null;
  const recommendsConnected = toolProfile.heartRate || workoutPlan!==null;
  const distanceKind=workoutPlan?.kind==='run' ? runDistanceKind(String(nextMove.title??'')) : null;
  const distanceRunMove=workoutPlan?.clock==='distance' || runClock!==null;
  const fiveKRunMove=distanceRunMove&&distanceKind==='5k';
  const activityNoun=workoutPlan?.kind==='row'?'ROW':workoutPlan?.kind==='walk'?'WALK':workoutPlan?.kind==='cycle'?'RIDE':workoutPlan?.kind==='swim'?'SWIM':'RUN';
  const explicitWorkoutSeconds=workoutPlan?.clock==='duration'?workoutPlan.seconds:null;
  const workoutBusy=runClock!==null||starterSecondsLeft!==null||endAt!==null||secondsLeft>0;
  const reviewLocked=workoutBusy||fiveKLastElapsed!==null||timerDone||approvingReviewedMove;
  const visibleWorkoutProposal=workoutProposal?.identity===moveIdentity?workoutProposal:null;
  const recommendsDrawerLayout = toolProfile.drawerLayout;
  const recommendedCount = Number(recommendsTuner) + Number(recommendsRhythm) + Number(recommendsConnected);
  const resourceTopic = [parentGoalTitle, milestone?.title, nextMove?.title]
    .filter((part) => typeof part === 'string' && part.trim())
    .join(' ').slice(0, 220);
  const openResourceSearch = async (kind: 'video' | 'images' | 'guide') => {
    if (!resourceTopic) return;
    const query = encodeURIComponent(`${resourceTopic} ${kind === 'video' ? 'tutorial' : kind === 'images' ? 'examples diagrams' : 'step by step guide'}`);
    const url = kind === 'video'
      ? `https://www.youtube.com/results?search_query=${query}`
      : `https://www.google.com/search?q=${query}${kind === 'images' ? '&tbm=isch' : ''}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open resources', 'Please check your browser and connection.');
    }
  };
  const nextUnfinishedStep = steps.find((step) => !completedSteps.includes(step)) ?? null;
  const jumpToWorkspace = (section: 'move' | 'tools' | 'progress') => {
    const offset = section === 'move' ? moveCardY : section === 'tools' ? toolsCardY : progressCardY;
    if (offset !== null) workspaceScrollRef.current?.scrollTo({ y: Math.max(0, offset - 24), animated: true });
  };
  const openProgressShortcut = (type: ProgressEntryType) => {
    // Choosing to record a result is not the same as marking a Move complete.
    setProgressType(type);
    setShowProgressForm(true);
    jumpToWorkspace('progress');
  };
  const completedStepCount = steps.filter((step) => completedSteps.includes(step)).length;
  const moveProgress = steps.length > 0 ? Math.round((completedStepCount / steps.length) * 100) : 0;
  const quietCurrentMove = chooseGoalSupportTone([parentGoalTitle, String(milestone?.title ?? ''),
    String(nextMove?.title ?? '')].join(' ')) === 'quiet';
  const simpleChecklistUI = minimalChecklistPresentation({
    quiet: quietCurrentMove, timed: timingPolicy.offerTimer, count: steps.length,
  });
  const canRecord = !!progressText.trim() && !savingProgress;
  const mm = String(Math.floor(fullWorkoutSecondsLeft / 60)).padStart(2, '0');
  const ss = String(fullWorkoutSecondsLeft % 60).padStart(2, '0');
  const stageTimeText = `${String(Math.floor(secondsLeft / 60)).padStart(2,'0')}:${String(secondsLeft % 60).padStart(2,'0')}`;

  const renderLocalShare = () => (
    __DEV__ && <Pressable accessibilityRole="button" onPress={() => {
              if (localDisplaySharing) {setLocalDisplaySharing(false);setLocalDisplayStatus('idle');}
              else {setLocalDisplayError('');setLocalDisplaySharing(true);}
            }} style={[s.workoutLivePrimaryButton,localDisplaySharing&&s.workoutLiveStopButton]}>
              <Text style={[s.workoutLivePrimaryText,localDisplaySharing&&{color:'#FFE4A0'}]}>
                {localDisplaySharing?'STOP TV LINK':'SEND TIMER TO DISPLAY'}
              </Text>
            </Pressable>
  );
  const renderHrMonitor = () => (
          <View style={{backgroundColor:'#161A1B',borderWidth:1,borderColor:hrStatus==='connected'?'#428F75':'#766035',borderRadius:12,padding:12,marginTop:11,marginBottom:7,gap:9}}>
            <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
              <View style={{flex:1}}>
                <Text style={{color:'#F5CB65',fontSize:12,fontWeight:'900'}}>HEART-RATE MONITOR</Text>
                <Text style={{color:'#D7D0C2',fontSize:12,marginTop:4}}>
                  {hrStatus==='connected'
                    ? `${hrDeviceName || 'Monitor'} · ${heartBpm===null?'connected, waiting for BPM':'connected'}`
                    : hrStatus==='connecting'?'Connecting to monitor…'
                    : hrStatus==='error'?'Sensor unavailable · reconnect when ready'
                    : preferredHrDeviceId?'Saved monitor remembered · tap to find it':'Optional · workout works without a monitor'}
                </Text>
              </View>
              {hrStatus==='connected' && <Pressable accessibilityRole="button" accessibilityLabel="Disconnect heart-rate monitor" onPress={()=>void disconnectHeartRate()} style={{paddingHorizontal:10,paddingVertical:8,borderRadius:8,borderWidth:1,borderColor:'#786334'}}>
                <Text style={{color:'#F5CB65',fontSize:11,fontWeight:'800'}}>DISCONNECT</Text>
              </Pressable>}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showHrScanner?'Close heart-rate monitor list':hrStatus==='connected'?'Change heart-rate monitor':'Connect heart-rate monitor'}
              disabled={scanningBle || hrStatus==='connecting'}
              onPress={()=>{
                if (showHrScanner) {setShowHrScanner(false);return;}
                void handleFindBluetoothTools();
              }}
              style={{backgroundColor:'#2B2519',borderWidth:1,borderColor:'#D6AA3F',paddingVertical:13,borderRadius:10,alignItems:'center',opacity:scanningBle||hrStatus==='connecting'?0.6:1}}>
              <Text style={{color:'#F5CB65',fontWeight:'900',fontSize:13}}>
                {scanningBle?'SCANNING FOR MONITORS…':hrStatus==='connecting'?'CONNECTING…':showHrScanner?'CLOSE MONITOR LIST ↑':hrStatus==='connected'?'CHANGE HR MONITOR ↓':'CONNECT HEART-RATE MONITOR ↓'}
              </Text>
            </Pressable>
            {!!bluetoothError && <Text style={s.hrError}>{bluetoothError}</Text>}
            {showHrScanner && <View style={{gap:8}}>
              <Text style={{color:'#CFC6B3',fontSize:11,lineHeight:16}}>Choose your compatible Bluetooth monitor. A saved preference appears first. Scanning does not start a workout.</Text>
              {scanningBle ? <ActivityIndicator color={G}/> : hasScannedBle ? (
                bleDevices.length ? (
                  [...bleDevices].sort((a,b)=>Number(b.id===preferredHrDeviceId)-Number(a.id===preferredHrDeviceId)).map(device=>(
                    <Pressable key={device.id} accessibilityRole="button" onPress={()=>void connectToHeartRate(device)}
                      disabled={hrStatus==='connecting'} style={s.hrDevice}>
                      <View style={{flex:1}}>
                        <Text style={s.hrDeviceName}>{device.name}{preferredHrDeviceId===device.id?' · PREFERRED':''}</Text>
                        <Text style={s.hrDeviceSub}>{device.type==='heart_rate'?'Heart-rate service advertised':'Heart-rate support unverified'}</Text>
                      </View>
                      <Text style={s.hrConnectButton}>CONNECT</Text>
                    </Pressable>
                  ))
                ) : <Text style={s.hrHelper}>No compatible monitor found. Check that your sensor is broadcasting and scan again.</Text>
              ) : null}
              <Pressable accessibilityRole="button" disabled={scanningBle || hrStatus==='connecting'} onPress={()=>void handleFindBluetoothTools()} style={{paddingVertical:9,alignItems:'center'}}>
                <Text style={{color:'#E5BC62',fontWeight:'800',fontSize:12}}>↻ SCAN AGAIN</Text>
              </Pressable>
            </View>}
          </View>
  );
  const renderFiveKResult = () => (
    <View
          style={{backgroundColor:'#15140F',borderColor:'#94763F',borderWidth:1,
            borderRadius:17,padding:16,marginBottom:14,gap:10}}>
          <Pressable accessibilityRole="button" onPress={()=>setShowFinishResult(v=>!v)}
            style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
            <View style={{flex:1}}>
              <Text style={{color:G,fontWeight:'900',fontSize:14}}>5K FINISH RESULT</Text>
              <Text style={{color:'#C3B69F',fontSize:12,marginTop:4}}>
                Record a full 5K you actually ran · optional
              </Text>
            </View>
            <Text style={{color:G,fontSize:24}}>{showFinishResult?'−':'+'}</Text>
          </Pressable>
          {!!finishResultMessage&&<Text style={{color:'#FFE5A5',fontSize:13}}>{finishResultMessage}</Text>}
          {showFinishResult && <>
            <Pressable accessibilityRole="checkbox" accessibilityState={{checked:didRunFull5K}}
              onPress={()=>setDidRunFull5K(v=>!v)}
              style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:8}}>
              <View style={{width:22,height:22,borderWidth:2,borderColor:G,borderRadius:5,
                alignItems:'center',justifyContent:'center',backgroundColor:didRunFull5K?G:'transparent'}}>
                {didRunFull5K&&<Text style={{color:'#1C170C',fontWeight:'900'}}>✓</Text>}
              </View>
              <Text style={{flex:1,color:'#F0E3CB',fontSize:13}}>I actually completed the full 5K distance.</Text>
            </Pressable>
            <Text style={{color:'#C9B896',fontSize:11,fontWeight:'800'}}>MY FINISH TIME</Text>
            <TextInput value={finishTimeInput} onChangeText={setFinishTimeInput}
              keyboardType="numbers-and-punctuation" placeholder="24:18 or 1:04:18"
              placeholderTextColor="#91836D" style={s.pathTextInput} maxLength={10}/>
            <TextInput value={finishNote} onChangeText={setFinishNote}
              multiline placeholder="What was the course or how did it go? (optional)"
              placeholderTextColor="#91836D" style={s.pathTextInput} maxLength={500}/>
            <Text style={{color:'#B9AD98',fontSize:11,lineHeight:17}}>
              Manual entry. Timer completion alone does not verify distance. A saved result never automatically completes a Move, Milestone or goal.
            </Text>
            <Pressable accessibilityRole="button" disabled={!didRunFull5K||savingFinishResult}
              onPress={()=>void saveConfirmed5KResult()} style={s.pathGoldButton}>
              <Text style={s.pathGoldButtonText}>{savingFinishResult?'SAVING...':'SAVE CONFIRMED 5K TIME ✓'}</Text>
            </Pressable>
          </>}
        </View>
  );

  return (
    <SafeAreaView style={s.page}>
      <KeyboardModalBody typingBar>
      <ScrollView ref={workspaceScrollRef} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none">
        <Pressable onPress={() => router.back()} style={s.back}>
          <Text style={s.backText}>← YOUR PATH</Text>
        </Pressable>

        <Text style={s.kicker}>YOUR PATH  /  MILESTONE</Text>
        <Text style={s.title}>{milestone.title}</Text>
        {milestone.description ? <Text style={s.desc}>{milestone.description}</Text> : null}

        <View style={s.divider} />

        {justCompletedMove && <View style={{backgroundColor:'#17140D',borderRadius:17,
          borderWidth:1.5,borderColor:'#DAB55B',padding:16,gap:10,marginBottom:14}}>
          <Text style={{color:'#FFE7AA',fontSize:12,fontWeight:'900',letterSpacing:1.2}}>
            {chooseGoalSupportTone([parentGoalTitle, String(milestone?.title ?? '')].join(' ')) === 'quiet'
              ? 'MOVE RECORDED' : '✦ PATH STONE EARNED'}
          </Text>
          <Text style={{color:'#FFF8E6',fontSize:18,fontWeight:'900'}}>{justCompletedMove.title}</Text>
          <Text style={{color:'#D4C6A9',fontSize:12,lineHeight:19}}>{nextMoveDraft ? 'Your confirmed Move is recorded.' : (postMoveMessage || 'Your confirmed Move is recorded.')}</Text>
          {!nextMove && !nextMoveDraft && (
            <>
              <TextInput value={postMovePreference} onChangeText={setPostMovePreference} editable={!thinkingNextMove&&!savingNextMove}
                placeholder="Tell Coach what you want to work on next"
                placeholderTextColor="#91836D" style={s.pathTextInput}
                maxLength={1800} multiline/>
              <Pressable accessibilityRole="button" disabled={thinkingNextMove}
                onPress={()=>void requestAnotherMove()} style={s.pathGoldButton}>
                <Text style={s.pathGoldButtonText}>{thinkingNextMove?'COACH IS THINKING...':'ASK COACH FOR MY NEXT MOVE'}</Text>
              </Pressable>
            </>
          )}
          {nextMoveDraft&&<View style={{gap:9,borderTopWidth:1,borderTopColor:'#554527',paddingTop:12}}>
            <Text style={{color:G,fontSize:12,fontWeight:'900'}}>COACH SUGGESTS · NOT SAVED</Text>
            {!!postMoveMessage && <Text style={{color:'#E6DCCE',fontSize:13,lineHeight:19}}>{postMoveMessage}</Text>}
            <Text style={{color:'#FFFFFF',fontSize:17,fontWeight:'800'}}>{nextMoveDraft.title}</Text>
            {timingPolicy.offerTimer && nextMoveDraft.minutes!==null && <Text style={{color:'#D7C39B',fontSize:12}}>Proposed timed session: {nextMoveDraft.minutes} min · review before starting</Text>}
            {nextMoveDraft.steps.map((step,index)=><Text key={`${index}-${step}`}
              style={{color:'#E6DCCE',fontSize:13,lineHeight:19}}>{index+1}. {step}</Text>)}
            {draftDirection !== postMovePreference.trim() && <Text style={{color:'#E5C36F',fontSize:12}}>Your new idea has not been sent to Coach. Ask Coach to work with it before approving a Move.</Text>}
            <Pressable accessibilityRole="button" disabled={savingNextMove||thinkingNextMove||draftDirection!==postMovePreference.trim()}
              onPress={()=>void approveAnotherMove()} style={[s.pathGoldButton,{opacity: savingNextMove||thinkingNextMove||draftDirection!==postMovePreference.trim()?0.5:1}]}>
              <Text style={s.pathGoldButtonText}>{savingNextMove?'SAVING...':'YES · MAKE THIS MY CURRENT MOVE'}</Text>
            </Pressable>
            <TextInput value={postMovePreference} onChangeText={setPostMovePreference} editable={!thinkingNextMove&&!savingNextMove}
              placeholder="Tell Coach your own idea or what you want to change" placeholderTextColor="#91836D"
              style={s.pathTextInput} maxLength={1800} multiline/>
            <Pressable accessibilityRole="button" onPress={()=>void requestAnotherMove()}
              disabled={thinkingNextMove||savingNextMove} style={s.pathOutlineButton}>
              <Text style={s.pathOutlineText}>{thinkingNextMove?'COACH IS WORKING...':'SEND MY IDEA TO COACH'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={savingNextMove||thinkingNextMove}
              onPress={()=>{setNextMoveDraft(null);setPostMoveMessage('No new Move was created.');}}
              style={{padding:10,alignItems:'center'}}>
              <Text style={{color:'#BEB3A0',fontSize:12,fontWeight:'800'}}>NOT NOW</Text>
            </Pressable>
          </View>}
          <Pressable accessibilityRole="button" onPress={()=>router.push(`/goal/${milestone.goal_id}` as any)}
            style={[s.pathOutlineButton,{marginTop:4}]}>
            <Text style={s.pathOutlineText}>VIEW MY PATH / REVIEW MILESTONE →</Text>
          </Pressable>
        </View>}
        {/* V4: one-glance execution center. Buttons jump to real existing controls;
            they never record a completed Move, change a Path or share information. */}
        <View style={{ borderWidth: 1, borderColor: '#8B6D32', borderRadius: 17,
          backgroundColor: '#19160F', padding: 16, gap: 10, marginBottom: 14 }}>
          <Text style={{ color: G, fontWeight: '900', fontSize: 11, letterSpacing: 1.2 }}>DO THIS NOW</Text>
          {nextMove ? (
            <>
              <Text style={{ color: '#F9F2E6', fontSize: 20, fontWeight: '900', lineHeight: 27 }}>
                {nextMove.title}
              </Text>
              {!distanceRunMove && nextUnfinishedStep ? (
                <View style={{ backgroundColor: '#2A2318', padding: 12, borderRadius: 11, gap: 4 }}>
                  <Text style={{ color: '#EAD19B', fontSize: 11, fontWeight: '800' }}>YOUR NEXT CHECKLIST STEP</Text>
                  <Text style={{ color: '#FFF8EE', fontSize: 15, lineHeight: 22 }}>{nextUnfinishedStep}</Text>
                </View>
              ) : (
                <Text style={{ color: '#C8BCAA', fontSize: 13, lineHeight: 19 }}>
                  {distanceRunMove ? 'Today’s training action · record what you actually do.' : steps.length ? 'Checklist items are checked. Confirm the Move only when the work itself is finished.'
                    : 'Open the checklist, choose a helpful tool, or record what happened.'}
                </Text>
              )}
              {!distanceRunMove && (recommendsDrawerLayout || recommendsTuner || recommendsRhythm || recommendsConnected) ? (
                <Text style={{ color: '#C8BCAA', fontSize: 12, lineHeight: 18 }}>
                  Ready for this Move: {[
                    recommendsDrawerLayout ? 'Drawer Layout Helper' : '',
                    recommendsTuner ? 'Instrument Tuner' : '',
                    recommendsRhythm ? 'Rhythm Tool' : '',
                    recommendsConnected ? 'Workout & heart-rate tools' : '',
                  ].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
              {workoutPlan && <View style={{gap:6}}>
                <Text style={{color:G,fontWeight:'900',fontSize:11}}>PURPOSE · CHOOSE YOUR SESSION</Text>
                <Text style={{color:'#D6C9B3',fontSize:12,lineHeight:18}}>{workoutPlan.clock==='distance'?'Distance session · measure actual distance and elapsed time.':workoutPlan.clock==='duration'?'Duration session · train at an appropriate effort for the intended adaptation.':workoutPlan.clock==='guided'?'Interval session · review work, recovery and repeat count before starting.':'Review the training purpose and measurement before starting.'}</Text>
                {!reviewLocked && <><TextInput value={workoutPreference} onChangeText={setWorkoutPreference} placeholder="e.g. easy mile, recovery row, shorter intervals" placeholderTextColor="#91836D" style={s.pathTextInput} maxLength={350}/>
                <Pressable accessibilityRole="button" disabled={workoutReviewing} onPress={()=>void requestWorkoutReview()} style={s.pathOutlineButton}><Text style={s.pathOutlineText}>{workoutReviewing?'COACH REVIEWING…':'ASK COACH FOR A DIFFERENT SESSION →'}</Text></Pressable></>}
                {visibleWorkoutProposal && <View style={{gap:6,borderWidth:1,borderColor:'#705A32',borderRadius:10,padding:10}}>
                  <Text style={{color:'#F3ECDD',fontSize:13}}>{visibleWorkoutProposal.message}</Text>
                  {visibleWorkoutProposal.move && <><Text style={{color:G,fontWeight:'900'}}>{visibleWorkoutProposal.move.title}</Text>{visibleWorkoutProposal.move.steps.map((step,i)=><Text key={i} style={{color:'#D6C9B3',fontSize:12}}>• {step}</Text>)}
                    <Pressable disabled={reviewLocked} onPress={()=>{if(visibleWorkoutProposal.move)void approveReviewedMove(visibleWorkoutProposal.move);}} style={s.pathGoldButton}><Text style={s.pathGoldButtonText}>{approvingReviewedMove?'SAVING…':'APPROVE CURRENT MOVE CHANGE'}</Text></Pressable></>}
                  <Pressable disabled={approvingReviewedMove} onPress={()=>setWorkoutProposal(null)} style={s.pathOutlineButton}><Text style={s.pathOutlineText}>KEEP CURRENT MOVE</Text></Pressable>
                </View>}
              </View>}
              <Pressable accessibilityRole="button" disabled={askingCurrentMoveCoach}
                onPress={() => void askCoachForCurrentTask()}
                style={{ borderWidth: 1, borderColor: '#876D3E', borderRadius: 10, padding: 11 }}>
                <Text style={{ color: G, textAlign: 'center', fontWeight: '900', fontSize: 12 }}>
                  {askingCurrentMoveCoach ? 'COACH THINKING...' : (distanceRunMove||recommendsConnected?'COACH · TODAY’S WORKOUT →':'ASK COACH ABOUT THIS MOVE →')}
                </Text>
              </Pressable>
              {currentMoveCoachHelp && <View style={{ backgroundColor: '#241F16', padding: 12,
                borderWidth: 1, borderColor: '#6C5735', borderRadius: 11, gap: 6 }}>
                <Text style={{ color: '#F0D08B', fontSize: 11, fontWeight: '900' }}>COACH · OPTIONAL GUIDANCE</Text>
                <Text style={{ color: '#F3ECDD', fontSize: 13, lineHeight: 20 }}>
                  {currentMoveCoachHelp.guidance}
                </Text>
                {currentMoveCoachHelp.suggestedActions.map((action, index) => (
                  <Text key={`${index}-${action}`} style={{ color: '#D6C9B3', fontSize: 12, lineHeight: 18 }}>• {action}</Text>
                ))}
                <Text style={{ color: '#A79A83', fontSize: 11 }}>Your Current Move is unchanged.</Text>
              </View>}
              {currentMoveCoachError && <Text style={{ color: '#BFB19C', fontSize: 12 }}>
                {currentMoveCoachError}
              </Text>}
              {(distanceRunMove||recommendsConnected) && <View style={{gap:6}}>
                <Pressable accessibilityRole="button" onPress={()=>setShowHrTargetSettings(v=>!v)} style={s.workoutLiveSecondaryButton}>
                  <Text style={s.workoutLiveSecondaryText}>{showHrTargetSettings?'HIDE HR TARGET ↑':hrTarget?`HR TARGET · ${hrTarget.low}–${hrTarget.high} BPM · EDIT ↓`:'SET WORKOUT HR TARGET (OPTIONAL) ↓'}</Text>
                </Pressable>
              {showHrTargetSettings && <View style={{gap:7}}>
                <Text style={s.hrHelper}>Set values you have chosen yourself or with a qualified professional. GOAL’D IN does not calculate a medically recommended target.</Text>
                <View style={{flexDirection:'row',gap:8}}>
                  <View style={{flex:1}}><Text style={s.hrReadingLabel}>LOW BPM</Text><TextInput keyboardType="number-pad" value={hrLowInput} onChangeText={setHrLowInput} placeholder="e.g. 110" placeholderTextColor="#89817A" style={s.timerInput}/></View>
                  <View style={{flex:1}}><Text style={s.hrReadingLabel}>HIGH BPM</Text><TextInput keyboardType="number-pad" value={hrHighInput} onChangeText={setHrHighInput} placeholder="e.g. 140" placeholderTextColor="#89817A" style={s.timerInput}/></View>
                  <View style={{flex:1}}><Text style={s.hrReadingLabel}>RED ALERT</Text><TextInput keyboardType="number-pad" value={hrAlertInput} onChangeText={setHrAlertInput} placeholder="Optional" placeholderTextColor="#89817A" style={s.timerInput}/></View>
                </View>
                <Pressable accessibilityRole="button" onPress={()=>void saveHrTarget()} style={s.hrDemoButton}><Text style={s.hrDemoButtonText}>SAVE MY TARGET</Text></Pressable>
              </View>}
              </View>}
              {distanceRunMove && <View style={{gap:9,marginTop:4,marginBottom:3}}>
                <View style={{borderRadius:12,padding:12,gap:7,backgroundColor:workoutZoneVisual.backgroundColor,borderColor:workoutZoneVisual.borderColor,borderWidth:workoutZoneVisual.borderWidth}}>
                  <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
                    <View style={{flex:1}}>
                      <Text style={{color:'#BAA78B',fontSize:10,fontWeight:'900'}}>{starterSecondsLeft!==null?'GET READY':'ELAPSED TIME'}</Text>
                      <Text style={{color:'#FDF3DF',fontSize:34,fontWeight:'900',fontVariant:['tabular-nums']}}>{starterSecondsLeft!==null?String(starterSecondsLeft):formatFinishTime(runClock!==null?fiveKElapsed:fiveKLastElapsed??0)}</Text>
                      <Text style={{color:'#BEA97D',fontSize:11}}>{starterSecondsLeft!==null?'COUNTDOWN':fiveKPaused?activityNoun+' PAUSED':fiveKStartedAt!==null?'RECORDING '+activityNoun:fiveKLastElapsed!==null?activityNoun+' STOPPED':'READY'}</Text>
                    </View>
                    <View style={{flex:1,borderLeftWidth:1,borderLeftColor:'#6D5632',paddingLeft:12}}>
                      <Text style={{color:'#BAA78B',fontSize:10,fontWeight:'900'}}>HEART RATE</Text>
                      <Text style={{color:visibleBpm!==null?hrZoneColor:'#FDF3DF',fontSize:30,fontWeight:'900'}}>{visibleBpm===null?'—':visibleBpm} <Text style={{fontSize:11}}>BPM</Text></Text>
                      <Text style={{color:visibleBpm!==null?hrZoneColor:'#BEA97D',fontSize:11}}>{visibleBpm===null?'OPTIONAL SENSOR':isSimulatedHr?'SIMULATED BPM':'LIVE SENSOR'}</Text>
                    </View>
                  </View>
                  {renderWorkoutZoneRail()}
                  <Pressable accessibilityRole="button" onPress={()=>setShowRunSettings(v=>!v)} style={{paddingVertical:6}}>
                    <Text style={{color:G,fontWeight:'800',fontSize:12}}>{showRunSettings?'HIDE WORKOUT SETTINGS ↑':hrStatus==='connected'?'MONITOR & SETTINGS ↓':'CONNECT HR / SETTINGS ↓'}</Text>
                  </Pressable>
                  {showRunSettings && <>
                    {renderHrMonitor()}
                    {__DEV__ && <Pressable accessibilityRole="button" onPress={()=>setDemoHeartRateEnabled(v=>!v)} style={s.workoutLiveSecondaryButton}><Text style={s.workoutLiveSecondaryText}>{demoHeartRateEnabled?'STOP SIMULATED BPM':'PREVIEW BPM DISPLAY (DEMO)'}</Text></Pressable>}
                    <View style={s.workoutLiveAudioActions}>
                      <Pressable accessibilityRole="button" onPress={toggleTimerVoice} style={s.workoutLiveAudioButton}><Text style={s.workoutLiveAudioText}>CUES {timerVoice?'ON':'OFF'}</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={()=>void testAudioCues()} style={s.workoutLiveAudioButton}><Text style={s.workoutLiveAudioText}>TEST SOUND</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={toggleHrVoice} style={s.workoutLiveAudioButton}><Text style={s.workoutLiveAudioText}>HR VOICE {hrVoiceEnabled?'ON':'OFF'}</Text></Pressable>
                    </View>
                  </>}
                </View>
                <Pressable accessibilityRole="button" disabled={savingFinishResult||!runClockReady}
                  onPress={()=>{
                    if(starterEndRef.current!==null){cancelStarter();return;}
                    if(runClockRef.current){if(runClockRef.current.runningSince===null)resumeFiveKStopwatch();else pauseFiveKStopwatch();return;}
                    if(fiveKLastElapsed!==null){Alert.alert('Start another activity?','Saved activity stays in history. The unsaved finish form will be replaced when the new run begins.',[{text:'Keep',style:'cancel'},{text:'Start new activity',onPress:launchFiveKRun}]);return;}
                    launchFiveKRun();
                  }}
                  style={{backgroundColor:G,borderRadius:11,alignItems:'center',paddingVertical:16,opacity:savingFinishResult?0.65:1}}>
                  <Text style={{color:'#11100D',fontWeight:'900',fontSize:16}}>{starterSecondsLeft!==null?'CANCEL START · '+starterSecondsLeft:fiveKPaused?'▶ RESUME '+activityNoun:fiveKStartedAt!==null?'Ⅱ PAUSE '+activityNoun:'▶ START '+activityNoun+' · 5-SECOND COUNTDOWN'}</Text>
                </Pressable>
                <View style={{flexDirection:'row',gap:8}}>
                  {runClock!==null && starterSecondsLeft===null && <Pressable accessibilityRole="button" onPress={finishFiveKStopwatch}
                    style={{flex:1,borderWidth:1,borderColor:'#DAB15B',padding:12,borderRadius:11,alignItems:'center'}}>
                    <Text style={{color:G,fontWeight:'900',fontSize:13}}>{'■ FINISH '+activityNoun}</Text>
                  </Pressable>}
                  <Pressable accessibilityRole="button" disabled={savingFinishResult||!runClockReady} onPress={resetStoppedRun}
                    style={{flex:1,borderWidth:1,borderColor:'#DAB15B',padding:12,borderRadius:11,alignItems:'center'}}>
                    <Text style={{color:G,fontWeight:'900',fontSize:13}}>{'↻ RESET '+activityNoun+' TIMER'}</Text>
                  </Pressable>
                </View>
                {renderLocalShare()}
                {__DEV__ && localDisplayStatus==='sharing' && <Text style={{color:'#77D9B8',fontSize:12}}>DISPLAY LINKED</Text>}
                {__DEV__ && !!localDisplayError && <Text style={s.hrError}>{localDisplayError}</Text>}
                {fiveKRunMove && runClock===null && starterSecondsLeft===null && renderFiveKResult()}
                {!fiveKRunMove && fiveKLastElapsed!==null && runClock===null && <Pressable accessibilityRole="button" onPress={()=>{if(!progressText.trim())setProgressText(`${nextMove?.title??'Activity'} · measured elapsed time ${formatFinishTime(fiveKLastElapsed)} · actual distance (enter if known): `);openProgressShortcut('result');}} style={s.pathOutlineButton}><Text style={s.pathOutlineText}>RECORD ACTUAL DISTANCE / NOTES ↓</Text></Pressable>}
              </View>}
              <Pressable accessibilityRole="button" onPress={() => jumpToWorkspace('move')}
                style={distanceRunMove?{borderWidth:1,borderColor:'#705A32',paddingVertical:12,borderRadius:11,alignItems:'center'}:{ backgroundColor: G, paddingVertical: 14, borderRadius: 11, alignItems: 'center' }}>
                <Text style={{ color:distanceRunMove?G:'#11100D', fontWeight: '900', fontSize:distanceRunMove?12:14 }}>{distanceRunMove?'CHECKLIST · OPTIONAL ↓':'GO TO CHECKLIST ↓'}</Text>
              </Pressable>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Pressable accessibilityRole="button" onPress={() => jumpToWorkspace('tools')}
                  style={{ flexGrow: 1, borderWidth: 1, borderColor: '#705A32', borderRadius: 10, padding: 11 }}>
                  <Text style={{ color: G, textAlign: 'center', fontWeight: '800', fontSize: 12 }}>TOOLS & GUIDES ↓</Text>
                </Pressable>
                {!distanceRunMove && <Pressable accessibilityRole="button" onPress={() => openProgressShortcut('result')}
                  style={{ flexGrow: 1, borderWidth: 1, borderColor: '#705A32', borderRadius: 10, padding: 11 }}>
                  <Text style={{ color: G, textAlign: 'center', fontWeight: '800', fontSize: 12 }}>RECORD RESULT ↓</Text>
                </Pressable>}
              </View>
              <Pressable accessibilityRole="button" onPress={() => openProgressShortcut('blocker')}
                style={{ alignItems: 'center', paddingVertical: 6 }}>
                <Text style={{ color: '#EAD19B', fontWeight: '800', fontSize: 12 }}>STUCK? RECORD WHAT'S IN THE WAY →</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={{ color: '#F5E9D8', fontSize: 16, fontWeight: '800', lineHeight: 23 }}>
                No pending Move for this milestone.
              </Text>
              <Text style={{ color: '#B9AE9B', fontSize: 13, lineHeight: 19 }}>
                Your milestone is not automatically complete. Return to YOUR PATH to review it or prepare another Move.
              </Text>
              <Pressable accessibilityRole="button" onPress={() => router.back()}
                style={{ backgroundColor: G, paddingVertical: 13, borderRadius: 10, alignItems: 'center' }}>
                <Text style={{ color: '#11100D', fontWeight: '900' }}>RETURN TO YOUR PATH →</Text>
              </Pressable>
            </>
          )}
        </View>
        {recommendsConnected && !distanceRunMove && <View style={s.workoutLiveCard}>
          <View style={s.workoutLiveHeader}>
            <View style={{flexDirection:'row',alignItems:'center',gap:6}}><BrandCrown size={22}/><Text style={s.workoutLiveHeading}>WORKOUT LIVE</Text></View>
            <Text style={[s.workoutLiveStatus,{color:localDisplayStatus==='sharing'?'#77D9B8':'#C0B6A0'}]}>
              {__DEV__ && localDisplayStatus==='sharing'?'DISPLAY LINKED · '+(fiveKPaused?'PAUSED':fiveKStartedAt!==null||endAt!==null?'LIVE':'READY'):hrStatus==='connected'?'SENSOR CONNECTED':'READY'}
            </Text>
          </View>
          {!distanceRunMove && <View style={{backgroundColor:workoutZoneVisual.backgroundColor,borderColor:workoutZoneVisual.borderColor,borderWidth:workoutZoneVisual.borderWidth,borderRadius:12,padding:12,gap:8}}>
            <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
            <View style={{flex:1,minWidth:0}}>
              <Text style={s.workoutLiveMetricLabel}>WORKOUT TIMER</Text>
              <Text style={s.workoutLiveMetricValue}>{fiveKStartedAt!==null?formatFinishTime(fiveKElapsed):starterSecondsLeft!==null?`00:0${starterSecondsLeft}`:`${mm}:${ss}`}</Text>
              <Text style={s.workoutLiveMetricSub}>{fiveKStartedAt!==null?'RUN · ELAPSED TIME':starterSecondsLeft!==null?'GET READY · NOT RECORDING':endAt?'RUNNING':secondsLeft>0?'PAUSED':timerDone?'FINISHED':'NOT STARTED'}</Text>
            </View>
            <View style={{flex:1,minWidth:0,borderLeftWidth:1,borderLeftColor:'#66522D',paddingLeft:12}}>
              <Text style={s.workoutLiveMetricLabel}>HEART RATE</Text>
              <Text style={[s.workoutLiveMetricValue,{color:visibleBpm!==null?hrZoneColor:'#FFF3CE'}]}>{visibleBpm===null?'—':String(visibleBpm)} <Text style={s.workoutLiveBpmUnit}>BPM</Text></Text>
              <Text style={s.workoutLiveMetricSub}>{hrStatus==='connected'?'LIVE SENSOR':isSimulatedHr?'SIMULATED · NOT LIVE':'NO SENSOR'}</Text>
            </View>
            </View>
            {renderWorkoutZoneRail()}
          </View>}
          {/* Keep the actual sensor action at the top, not buried under advanced tools. */}
          {renderHrMonitor()}
          {__DEV__ && <Pressable accessibilityRole="button" onPress={()=>setDemoHeartRateEnabled(v=>!v)} style={s.workoutLiveSecondaryButton}><Text style={s.workoutLiveSecondaryText}>{demoHeartRateEnabled?'STOP SIMULATED BPM':'PREVIEW BPM DISPLAY (DEMO)'}</Text></Pressable>}
          {!!guidedTimerStages.length && (endAt!==null || secondsLeft>0) && (
            <Text style={s.workoutLiveDescription}>
              STAGE {Math.min(guidedStageIndex+1,guidedTimerStages.length)}/{guidedTimerStages.length} · {guidedTimerStages[guidedStageIndex]?.label ?? 'Workout'} · {stageTimeText} left in stage
            </Text>
          )}
          {!distanceRunMove && timingNeedsReview && <Text style={s.hrError}>Interval timing needs review. No partial guided workout was created. Use the editable timer below or ask Coach to clarify the sequence.</Text>}
          {!distanceRunMove && timerMismatch && <Text style={s.hrError}>Your suggested timer is {Math.round(suggestedGuideSeconds/60)} minutes but the Move estimate is {Math.round(estimatedSeconds/60)} minutes. Review before starting.</Text>}
          {!distanceRunMove && (starterSecondsLeft!==null || endAt!==null || secondsLeft>0 || (explicitWorkoutSeconds!==null && !timerDone) || (!!timerSuggestion?.timerStages?.length && timerSuggestion.timerStages.length>1 && !timingNeedsReview && !timerMismatch)) && (
            <Pressable accessibilityRole="button" style={[s.workoutLivePrimaryButton,{marginTop:9,marginBottom:9,minHeight:44}]} onPress={() => {
              if (starterSecondsLeft!==null) cancelStarter();
              else if (endAt!==null) pauseTimer();
              else if (secondsLeft>0) resumeTimer();
              else if (explicitWorkoutSeconds!==null) startTimer(explicitWorkoutSeconds);
              else if (timerSuggestion?.timerStages && timerSuggestion.timerStages.length>1) startGuidedTimer(timerSuggestion.timerStages);
            }}>
              <Text style={s.workoutLivePrimaryText}>
                {starterSecondsLeft!==null?`CANCEL START · ${starterSecondsLeft} TO GO`:endAt!==null?'⏸ PAUSE WORKOUT':secondsLeft>0?'▶ RESUME WORKOUT':explicitWorkoutSeconds!==null?`▶ START ${formatFinishTime(explicitWorkoutSeconds)} WORKOUT`:`▶ START ${Math.round(suggestedGuideSeconds/60)}-MIN GUIDED WORKOUT`}
              </Text>
            </Pressable>
          )}
          {(endAt!==null||secondsLeft>0||timerDone) && <Pressable accessibilityRole="button" onPress={()=>Alert.alert('Reset workout timer?','Preserve recorded activity in history and reset this clock.',[{text:'Keep',style:'cancel'},{text:'Reset',onPress:dismissTimer}])} style={s.workoutLiveSecondaryButton}><Text style={s.workoutLiveSecondaryText}>↻ RESET WORKOUT TIMER</Text></Pressable>}
          <View style={s.workoutLiveAudioActions}>
            <Pressable accessibilityRole="button" onPress={toggleTimerVoice} style={s.workoutLiveAudioButton}>
              <Text style={s.workoutLiveAudioText}>TIMER CUES {timerVoice?'ON':'OFF'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void testAudioCues()} style={[s.workoutLiveAudioButton,s.workoutLiveAudioTest]}>
              <Text style={s.workoutLiveAudioText}>▶ TEST SOUND</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={toggleHrVoice} style={s.workoutLiveAudioButton}>
              <Text style={s.workoutLiveAudioText}>HR VOICE {hrVoiceEnabled?'ON':'OFF'}</Text>
            </Pressable>
          </View>
          <Text style={s.workoutLiveAudioHelp}>Start/Resume: five-second audible countdown and GO while the app is open. During a guided workout, scheduled RUN/WALK and other stage alerts use native notifications when the screen is locked (notifications and sound must be allowed; timing can vary by device). Live heart-rate zone voice alerts still require the app to stay active until the native BLE workout service is built.</Text>
          {!!lockedCueNotice && <Text style={s.hrError}>{lockedCueNotice}</Text>}
          <View style={s.workoutLiveActions}>
            <Pressable accessibilityRole="button" onPress={() => setShowExtraTools(open=>!open)} style={s.workoutLiveSecondaryButton}>
              <Text style={s.workoutLiveSecondaryText}>{showExtraTools?'HIDE EXTRA HR TOOLS ↑':'EXTRA HR TOOLS ↓'}</Text>
            </Pressable>
            {!distanceRunMove && renderLocalShare()}
          </View>
          {__DEV__ && <Text style={s.workoutLiveDescription}>
            {localDisplayStatus==='sharing'?'Laptop connected · timer updates active':localDisplayStatus==='connecting'?'Connecting to laptop…':localDisplayStatus==='error'?'Unable to reach the laptop relay':'Local emulator-to-laptop test · start node tv-preview/local-relay.mjs on your laptop'}
          </Text>}
          {__DEV__ && !!localDisplayError && <Text style={s.hrError}>{localDisplayError}</Text>}
          <Text style={s.workoutLiveDescription}>Start or pause the Guided Timer below. Activity recording begins only when you start your workout. Real heart-rate data is never sent through the local demo link.</Text>
        </View>}


        {!recommendsConnected && !distanceRunMove && starterSecondsLeft!==null && (
          <View style={s.workoutLiveCard}>
            <Text style={s.workoutLiveHeading}>GET READY · {starterSecondsLeft}</Text>
            <Text style={s.workoutLiveDescription}>Five, four, three, two, one, GO! Your timer and activity record begin after GO.</Text>
            <Pressable accessibilityRole="button" onPress={cancelStarter} style={s.workoutLiveSecondaryButton}>
              <Text style={s.workoutLiveSecondaryText}>CANCEL START</Text>
            </Pressable>
          </View>
        )}
        {nextMove ? (
          <View style={s.card} onLayout={(event) => setMoveCardY(event.nativeEvent.layout.y)}>
            <Text style={s.moveTitle}>{nextMove.title}</Text>

            {timingPolicy.showEstimatedMinutes ? <Text style={s.minutes}>{nextMove.estimated_minutes} MIN</Text> : null}

            {steps.length > 0 ? (
              <View style={{ marginTop: 16, marginBottom: 4 }}>
                <View style={s.progressHead}>
                  <Text style={s.progressLabel}>CURRENT MOVE CHECKLIST</Text>
                  <Text style={s.progressCount}>
                    {simpleChecklistUI ? `${completedStepCount} of ${steps.length} checked`
                      : `${completedStepCount}/${steps.length} · ${moveProgress}%`}
                  </Text>
                </View>
                {!simpleChecklistUI && <View style={s.track}>
                  <View style={[s.fill, { width: `${moveProgress}%` }]} />
                </View>}
              </View>
            ) : null}

            {steps.length > 0 ? (
              <View style={{ marginTop: 18 }}>
                {steps.map((step, index) => {
                  const done = completedSteps.includes(step);
                  return (
                    <Pressable key={`${index}-${step}`} onPress={() => void toggleStep(step)} style={s.stepRow}>
                      <View style={[s.stepBox, done && { backgroundColor: G }]}>
                        {done ? <Text style={s.stepCheck}>✓</Text> : null}
                      </View>
                      <Text style={[s.stepText, done && s.stepTextDone]}>{step}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Text style={{ color: '#BDB6A9', fontSize: 12, lineHeight: 18, marginTop: 14 }}>
              {currentMoveIsPlanning
                ? 'This is a planning decision. Choosing a session can earn a small Path Stone, but it does not record a run or a distance. Use the activity tools or Record Result when you actually train.'
                : simpleChecklistUI
                  ? 'Tap a task when it is handled. When finished, choose Finish Current Move below.'
                  : "Check off steps as you go. When the real work is finished, confirm the Move below—even if you didn't tick every box."}
            </Text>
            <Pressable onPress={() => {
              if (completing) return;
              if(workoutBusy){Alert.alert('Finish or reset the workout first','Your recording is still active or paused.');return;}
              const incomplete = steps.length > 0 && moveProgress < 100;
              if (steps.length > 0 && !mustConfirmFinish(steps, completedSteps)) {
                void completeNextMove(); // the explicit tap already confirmed a fully checked list
                return;
              }
              Alert.alert(currentMoveIsPlanning ? 'Did you make this decision?' : 'Did you finish this Move?',
                currentMoveIsPlanning
                  ? `${incomplete ? `You checked ${completedStepCount} of ${steps.length} steps. ` : ''}Confirm only if you actually chose your next session. This records a planning Path Stone—not a workout, distance, or milestone.`
                  : (incomplete
                    ? `You checked ${completedStepCount} of ${steps.length} steps. If you completed the work without checking every box, you can still confirm it. Your milestone and goal remain separate.`
                    : 'Confirm that you completed this Move. Your milestone and goal remain separate.'), [
                    { text: 'Keep working', style: 'cancel' },
                    { text: currentMoveIsPlanning ? 'Yes, decision made' : 'Yes, Move complete', onPress: () => { void completeNextMove(); } },
                  ]);
            }} disabled={completing} style={[s.completeBtn, completing && { opacity: 0.6 }]}>
              <Text style={s.completeText}>{completing ? 'COMPLETING...' : completionLabel}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={s.card}>
            <Text style={s.emptyText}>No Current Move is ready for this milestone.</Text>
          </View>
        )}

        {/* tools */}
        <View onLayout={(event) => setToolsCardY(event.nativeEvent.layout.y)}
          style={{ marginTop: 20, marginBottom: 12 }}>
          <Text style={s.toolsTitle}>TOOLS FOR THIS MOVE</Text>
          <Text style={{ color: '#D8C8A5', fontSize: 12, marginBottom: 12, lineHeight: 18 }}>{toolProfile.prompt} Tools are optional.</Text>
          {recommendsDrawerLayout && <DrawerLayoutHelper />}
          <Pressable accessibilityRole="button" onPress={() => setShowLearningResources(value => !value)}
            style={{ borderWidth: 1, borderColor: '#50462F', backgroundColor: '#14130F', padding: 12, borderRadius: 11, marginBottom: 7 }}>
            <Text style={{ color: G, fontSize: 11, fontWeight: '900' }}>
              {showLearningResources ? '− HIDE EXAMPLES & GUIDES' : '+ EXAMPLES, VIDEOS & GUIDES (OPTIONAL)'}
            </Text>
          </Pressable>
          {showLearningResources && <View style={{ borderWidth: 1, borderColor: '#5B4B2F', borderRadius: 14, padding: 13, marginBottom: 12, backgroundColor: '#171510' }}>
            <Text style={{ color: G, fontSize: 12, fontWeight: '900', marginBottom: 5 }}>LEARN HOW · EXAMPLES & RESOURCES</Text>
            <Text style={{ color: '#C7C3B8', fontSize: 12, lineHeight: 18, marginBottom: 10 }}>
              Find demonstrations and references for this goal and Current Move. These open search results, not Coach-verified recommendations.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([
                ['video', '▶ VIDEOS'],
                ['images', '▧ PICTURES'],
                ['guide', '≡ GUIDES'],
              ] as const).map(([kind, label]) => (
                <Pressable key={kind} accessibilityRole="button" onPress={() => void openResourceSearch(kind)}
                  style={{ borderWidth: 1, borderColor: G, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12 }}>
                  <Text style={{ color: G, fontWeight: '800', fontSize: 12 }}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ color: '#999', fontSize: 11, marginTop: 10, lineHeight: 16 }}>
              Check the source, suitability, and safety before following instructions. Searches open outside GOAL'D IN.
            </Text>
          </View>}
          <Text style={{ color: G, fontSize: 11, fontWeight: '900', marginBottom: 8 }}>RECOMMENDED FOR THIS MOVE</Text>
          {recommendedCount === 0 && !recommendsDrawerLayout && (
            <Text style={{ color: '#BEB9AF', fontSize: 12, lineHeight: 18, marginBottom: 9 }}>
              No specialized device or music tool needed for this Move. Use the resources above, or ask Coach for specific help.
            </Text>
          )}
          {recommendsRhythm && <RhythmTool />}
          {recommendsTuner && (
            <>
              <Pressable accessibilityRole="button" onPress={() => setShowInstrumentTuner(v => !v)}
                style={{ paddingVertical: 11, paddingHorizontal: 12, alignSelf: 'flex-start' }}>
                <Text style={{ color: G, fontSize: 12, fontWeight: '800' }}>
                  {showInstrumentTuner ? 'HIDE INSTRUMENT TUNER ↑' : '♪ OPEN INSTRUMENT TUNER'}
                </Text>
              </Pressable>
              {showInstrumentTuner && <InstrumentTuner />}
            </>
          )}
          {recommendsConnected && <Text style={{color:'#AA9F87',fontSize:11,marginBottom:12,lineHeight:17}}>
            Connect or change your heart-rate monitor in the workout controls above. Set your target near Coach’s workout guidance. Additional tools are below.
          </Text>}
          {timingPolicy.reason !== 'sensitive' && timingPolicy.reason !== 'administrative' && <Pressable accessibilityRole="button" onPress={() => setShowManualRhythm(v => !v)}
            style={{ paddingVertical: 10, paddingHorizontal: 12, alignSelf: 'flex-start' }}>
            <Text style={{ color: '#BFB7A6', fontSize: 11, fontWeight: '800' }}>
              {showManualRhythm ? 'HIDE OTHER TOOLS ↑' : '+ OTHER TOOLS (IF NEEDED)'}
            </Text>
          </Pressable>}
          {timingPolicy.reason !== 'sensitive' && timingPolicy.reason !== 'administrative' && showManualRhythm && (
            <View style={{ paddingLeft: 9, marginBottom: 12, borderLeftWidth: 1, borderLeftColor: '#54452B' }}>
              {!recommendsRhythm && <RhythmTool />}
              {!recommendsTuner && (
                <>
                  <Pressable onPress={() => setShowInstrumentTuner(v => !v)} style={{ paddingVertical: 9 }}>
                    <Text style={{ color: G }}>{showInstrumentTuner ? 'HIDE TUNER ↑' : '+ INSTRUMENT TUNER'}</Text>
                  </Pressable>
                  {showInstrumentTuner && <InstrumentTuner />}
                </>
              )}
              {!recommendsConnected && (
                <Pressable onPress={() => setShowExtraTools(v => !v)} style={{ paddingVertical: 9 }}>
                  <Text style={{ color: G }}>{showExtraTools ? 'HIDE CONNECTED TOOLS ↑' : '+ CONNECTED TOOLS'}</Text>
                </Pressable>
              )}
              {__DEV__ && <Pressable accessibilityRole="button" onPress={() => router.push('/live-preview' as any)} style={{ paddingVertical: 9 }}>
                <Text style={{color:G}}>+ DEMO GROUP LAYOUT (NOT CONNECTED)</Text>
              </Pressable>}
            </View>
          )}
          {showExtraTools && (<View style={s.hrPanel}>
            <Text style={s.hrHeading}>HEART RATE · BLUETOOTH LE</Text>
            <Text style={s.hrHelper}>Real Bluetooth readings require a compatible heart-rate sensor. Emulator testing can preview the display without a physical device.</Text>
            <Text style={s.hrHelper}>Set or edit your target near Coach’s workout guidance above.</Text>
            {__DEV__ && <View style={s.hrDemoPanel}>
              <Text style={s.hrDemoHeading}>DEVELOPER PREVIEW · SIMULATED BPM</Text>
              <Text style={s.hrHelper}>Test the visual heart-rate display in the emulator. This is NOT a Bluetooth connection and the values are never saved to activities or health history.</Text>
              {demoHeartRateEnabled && <View style={s.hrReading}>
                <Text style={s.hrReadingLabel}>SIMULATED HEART RATE · NOT LIVE DATA</Text>
                <Text style={s.hrReadingNumber}>{demoBpm} <Text style={s.hrBpmUnits}>BPM</Text></Text>
              </View>}
              <Pressable accessibilityRole="button" onPress={() => setDemoHeartRateEnabled(current => !current)} style={s.hrDemoButton}>
                <Text style={s.hrDemoButtonText}>{demoHeartRateEnabled ? 'STOP SIMULATED BPM' : 'PREVIEW BPM DISPLAY'}</Text>
              </Pressable>
            </View>}
            <Text style={s.hrHelper}>Connect, change, or disconnect a live monitor in the workout controls above.</Text>
            <Pressable accessibilityRole="button" style={s.hrHistoryButton} onPress={() => Alert.alert(
              'Older watches · Health updates',
              'For an older Garmin Instinct, sync your watch with Garmin Connect. On supported Android phones, Garmin Connect can share recorded heart rate, steps, sleep and activity history with Health Connect after a successful sync.\n\nThese are historical health updates, not live workout BPM. GOAL’D IN does not read Health Connect yet; that requires a separate, opt-in health-data integration. You can still use the guided timer now.',
              [{text:'GOT IT'}],
            )}>
              <Text style={s.hrHistoryText}>OLDER WATCH? · HEALTH UPDATES  ›</Text>
            </Pressable>
          </View>)}
          {toolSuggestions.map((tool) =>
  tool.type === 'guidance' ? (
    <Pressable
      key={tool.id}
      onPress={() => setShowGuidance((current) => !current)}
      style={s.timerToggle}
    >
      <Text style={s.timerToggleText}>
        💡 {tool.label}
      </Text>
    </Pressable>
  ) : tool.type === 'timer' || tool.type === 'activity_tracking' || !showExtraTools ? null : (
  <View key={tool.id} style={s.toolHint}>
    <Text style={s.toolHintText}>{tool.label}</Text>
  </View>
)
)}
{showGuidance && (
  <View style={{ marginBottom: 16, padding: 14, borderWidth: 1, borderColor: G, borderRadius: 12 }}>
    <Text style={{ color: G, fontWeight: 'bold', marginBottom: 8 }}>
      ASK YOUR COACH ABOUT THIS MOVE
    </Text>
    <Text style={{ color: '#FFFFFF', marginBottom: 8 }}>
      {nextMove?.title ?? 'What would you like to accomplish?'}
    </Text>
    <Text style={{ color: '#FFFFFF' }}>
      What would you like help planning or doing? What resources do you have?
    </Text>
    <TextInput
  value={guidanceAnswer}
  onChangeText={setGuidanceAnswer}
  placeholder="e.g., Build a Couch-to-5K plan, or tell me what you have..."
  placeholderTextColor="#888888"
  style={s.timerInput}
  multiline
/>
 <Pressable onPress={() => setProgramResearchOptIn((value) => !value)} style={{ flexDirection: 'row', gap: 8, paddingVertical: 10, alignItems: 'flex-start' }}>
   <Text style={{ color: programResearchOptIn ? G : '#999999' }}>{programResearchOptIn ? '☑' : '☐'}</Text>
   <Text style={{ color: '#9E9E9E', fontSize: 11, flex: 1, lineHeight: 16 }}>Optional public web research (sends only the goal title if a search service is connected; off by default)</Text>
 </Pressable>
<Pressable
  onPress={requestGuidance}
  disabled={guidanceLoading || !guidanceAnswer.trim()}
  style={[s.timerToggle, { marginTop: 12 }]}
>
  <Text style={s.timerToggleText}>
    {guidanceLoading ? 'COACH THINKING...' : 'GET GUIDANCE'}
  </Text>
</Pressable>

{guidanceResponse ? (
  <Text style={{ color: '#FFFFFF', marginTop: 12, lineHeight: 22 }}>
    {guidanceResponse}
  </Text>
) : null}
{programDraft ? (
  <View style={{ marginTop: 14, gap: 12 }}>
    <Text style={{ color: G, fontSize: 17, fontWeight: '900' }}>{programDraft.title}</Text>
    {programDraft.summary ? <Text style={{ color: '#D6D6D8', lineHeight: 21 }} numberOfLines={3}>{programDraft.summary}</Text> : null}
     {programDraft.scheduleAdvice && (
       <View style={{ borderWidth: 1, borderColor: '#655126', borderRadius: 12, padding: 12, backgroundColor: '#232015', gap: 6 }}>
         <Pressable onPress={() => setShowProgramSchedule((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
           <View style={{ flex: 1 }}>
             <Text style={{ color: G, fontSize: 11, fontWeight: '900' }}>OPTIONAL COACHING ON YOUR SCHEDULE</Text>
             <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13, marginTop: 4 }}>{programDraft.scheduleAdvice.headline}</Text>
           </View>
           <Text style={{ color: G }}>{showProgramSchedule ? '−' : '+'}</Text>
         </Pressable>
         {showProgramSchedule && (
           <View style={{ gap: 7, paddingTop: 6 }}>
             <Text style={{ color: '#CCCCCC', fontSize: 13, lineHeight: 19 }}>{programDraft.scheduleAdvice.explanation}</Text>
             {programDraft.scheduleAdvice.optionalChange ? <Text style={{ color: '#E2C06C', fontSize: 13 }}>{programDraft.scheduleAdvice.optionalChange}</Text> : null}
             <Text style={{ color: '#999999', fontSize: 11 }}>Your schedule remains unchanged until you choose to edit it.</Text>
           </View>
         )}
       </View>
     )}
     <Pressable onPress={() => setShowProgramSources((show) => !show)} style={{ paddingVertical: 9 }}>
       <Text style={{ color: G, fontWeight: '800', fontSize: 12 }}>{showProgramSources ? 'HIDE RESEARCH' : `WHY THIS PLAN? · ${(programDraft.sources ?? []).length} SOURCES`}</Text>
     </Pressable>
     {showProgramSources && (
       <View style={{ gap: 10, backgroundColor: '#191919', borderRadius: 10, padding: 12 }}>
         {(programDraft.sources ?? []).length ? programDraft.sources!.map((source, index) => (
           <View key={`${index}-${source.url}`} style={{ gap: 4 }}>
             <Text style={{ color: '#F0D06A', fontWeight: '800', fontSize: 12 }}>{source.organization} · {source.title}</Text>
             <Text style={{ color: '#C4C4C4', fontSize: 12, lineHeight: 17 }}>{source.note}</Text>
             <Pressable onPress={() => void Linking.openURL(source.url).catch(() => Alert.alert('Could not open source'))}>
               <Text style={{ color: '#A3BAD2', fontSize: 11, textDecorationLine: 'underline' }}>OPEN SOURCE ↗</Text>
             </Pressable>
             {source.origin === 'search' ? <Text style={{ color: '#929292', fontSize: 11 }}>Search result — review relevance.</Text> : null}
           </View>
         )) : <Text style={{ color: '#999999', fontSize: 12 }}>No external evidence found for this goal. Treat these as Coach suggestions.</Text>}
       </View>
     )}
    {programDraft.estimatedWeeks ? (
      <Text style={{ color: '#A5A5AA' }}>Suggested timeframe: approximately {programDraft.estimatedWeeks} weeks — adjustable</Text>
    ) : null}
    {programDraft.phases.map((phase, index) => (
      <View key={`${index}-${phase.title}`} style={{ borderWidth: 1, borderColor: '#5B4B2F', borderRadius: 15, padding: 14, gap: 8, backgroundColor: '#171510' }}>
        <Pressable onPress={() => setExpandedProgramPhase((current) => current === index ? null : index)} style={{ paddingVertical: 5 }}>
          <Text style={{ color: '#E4C477', fontWeight: '900', fontSize: 15 }}>{String(index + 1).padStart(2, '0')}  {phase.title}  {expandedProgramPhase === index ? '−' : '+'}</Text>
          <Text style={{ color: '#999999', marginTop: 3, fontSize: 12 }}>{phase.moves.length} proposed sessions · Tap to {expandedProgramPhase === index ? 'collapse' : 'review'}</Text>
        </Pressable>
        {expandedProgramPhase === index && (
        <>
        {phase.description ? <Text style={{ color: '#BBBBBB', marginTop: 4 }}>{phase.description}</Text> : null}
        {phase.moves.map((move, i) => {
          const moveKey = `${index}:${i}`;
          const selected = selectedProgramMoves.includes(moveKey);
          return (
            <Pressable key={`${i}-${move.title}`}
              onPress={() => setSelectedProgramMoves((current) => current.includes(moveKey)
                ? current.filter((key) => key !== moveKey) : [...current, moveKey])}
              style={{ marginTop: 8, paddingLeft: 8 }}>
              <Text style={{ color: selected ? G : '#BBBBBB', fontWeight: '800' }}>
                {selected ? '☑' : '☐'} {move.title}
              </Text>
              {move.steps.map((step, j) => (
                <Text key={`${j}-${step}`} style={{ color: '#B8B8BD', marginTop: 3, paddingLeft: 12 }}>– {step}</Text>
              ))}
            </Pressable>
          );
        })}
        </>
        )}
      </View>
    ))}
    <Text style={{ color: '#AAAAAA', fontSize: 12, lineHeight: 18 }}>
      Tap sessions to include or exclude them. Approval adds the selected sessions as upcoming Moves in this milestone. Existing milestones, schedules and completed actions stay unchanged.
    </Text>
    <Pressable onPress={() => void approveProgram()} disabled={programSaving}
      style={{ backgroundColor: G, padding: 14, borderRadius: 12, alignItems: 'center', opacity: programSaving ? 0.6 : 1 }}>
      <Text style={{ color: '#0B0B0B', fontWeight: '900' }}>
        {programSaving ? 'SAVING PROGRAM...' : 'APPROVE & ADD PROGRAM TO PATH ✓'}
      </Text>
    </Pressable>
    <Pressable onPress={() => { setProgramDraft(null); setGuidanceResponse('No changes were made.'); }} disabled={programSaving}
      style={{ padding: 9, alignItems: 'center' }}>
      <Text style={{ color: '#A5A5AA' }}>NOT NOW</Text>
    </Pressable>
  </View>
) : null}
  </View>
)}
{!distanceRunMove && timingPolicy.offerTimer && (timerSuggestion?.timerStages?.length ?? 0) > 1 && (
  <View style={s.guidedTimerPreview}>
    <Text style={s.guidedTimerTitle}>
      GUIDED TIMER · {Math.floor((timerSuggestion?.suggestedSeconds ?? 0) / 60)}:{String((timerSuggestion?.suggestedSeconds ?? 0) % 60).padStart(2, '0')} TOTAL
    </Text>

    {(showAllTimerStages
      ? timerSuggestion!.timerStages!
      : timerSuggestion!.timerStages!.slice(0, 3)
    ).map((stage, index) => (
      <View key={`${stage.label}-${index}`} style={s.guidedTimerStage}>
        <Text style={s.guidedTimerStageName}>
          {index + 1}. {stage.label}
        </Text>

        <Text style={s.guidedTimerStageTime}>
          {stage.seconds >= 60
            ? `${Math.floor(stage.seconds / 60)}:${String(stage.seconds % 60).padStart(2, '0')}`
            : `${stage.seconds} SEC`}
        </Text>
      </View>
    ))}
    {(timerSuggestion?.timerStages?.length ?? 0) > 3 && (
      <Pressable
        onPress={() => setShowAllTimerStages((current) => !current)}
        style={{ marginTop: 10, paddingVertical: 10 }}
      >
        <Text style={{ color: G, fontWeight: '800', textAlign: 'center' }}>
          {showAllTimerStages ? 'SHOW LESS' : `VIEW ALL ${timerSuggestion!.timerStages!.length} STAGES`}
        </Text>
      </Pressable>
    )}
  </View>
)}
          {!distanceRunMove && explicitWorkoutSeconds===null && timingPolicy.offerTimer && (!recommendsConnected || (timerSuggestion?.timerStages?.length ?? 0)<=1) && <Pressable
  onPress={() => {
  const stages = timerSuggestion?.timerStages;

if (stages && stages.length > 1) {
  if (endAt!==null || secondsLeft>0) { Alert.alert('Workout already active','Pause, resume, or finish the current workout first.'); return; }
  if (timerMismatch) { Alert.alert('Review workout timing','The guided timer does not match the Move estimate. Use the editable timer or ask Coach to clarify the plan.'); return; }
  startGuidedTimer(stages);
  return;
}

  // A single clearly timed move should prefill the actual suggested length,
  // not leave the editor at its unrelated default of ten minutes.
  if (timerSuggestion?.suggestedSeconds && !showTimerMenu) {
    const seconds = Math.round(timerSuggestion.suggestedSeconds);
    setTimerMinutes(String(Math.floor(seconds / 60)));
    setTimerSeconds(String(seconds % 60));
  }
  setShowTimerMenu((c) => !c);
}}
  style={s.timerToggle}
>
  <Text style={s.timerToggleText}>
    {(timerSuggestion?.timerStages?.length ?? 0) > 1
  ? '▶ START GUIDED TIMER'
  : showTimerMenu
    ? 'CLOSE TIMER'
    : timerSuggestion
      ? '⏱ SET SUGGESTED TIMER'
      : 'SET TIMER'}
  </Text>
  
</Pressable>}

          {!distanceRunMove && timingPolicy.offerTimer && showTimerMenu && (
            <View style={s.timerMenu}>
              <Text style={s.timerMenuLabel}>Timer duration (minutes)</Text>
              <TextInput
                value={timerMinutes}
                onChangeText={(v) => setTimerMinutes(v.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                placeholder="10"
                placeholderTextColor="#888888"
                style={s.timerInput}
              />
              <Text style={s.timerMenuLabel}>Seconds (0–59)</Text>
<TextInput
  value={timerSeconds}
  onChangeText={(v) =>
    setTimerSeconds(v.replace(/[^0-9]/g, ''))
  }
  keyboardType="number-pad"
  placeholder="0"
  placeholderTextColor="#888888"
  style={s.timerInput}
/>
             <Pressable onPress={() => startTimer()} style={s.startBtn}>
                <Text style={s.startText}>START TIMER</Text>
              </Pressable>
            </View>
          )}
        </View>

       {timingPolicy.mayStartEstimatedTimer && explicitWorkoutSeconds===null && !distanceRunMove && nextMove && nextMove.estimated_minutes > 0 && endAt === null && secondsLeft === 0 && !timerDone && (timingNeedsReview || !timerSuggestion?.timerStages || timerSuggestion.timerStages.length<=1 || timerMismatch) && (
         <Pressable
           onPress={() => {
             const duration = Number(nextMove.estimated_minutes);
             if (Number.isFinite(duration) && duration > 0) startTimer(Math.round(duration * 60));
           }}
           style={s.primaryAction}
           accessibilityRole="button"
         >
           <Text style={s.primaryActionText}>▶ {/(guitar|chord|piano|music|instrument|drum|sing|practice)/i.test(`${milestone.title} ${nextMove.title}`) ? 'START PRACTICE' : /\b(run|jog|walk)\b/i.test(nextMove.title) ? 'START ACTIVITY' : 'START MOVE TIMER'}</Text>
           <Text style={s.primaryActionSub}>{nextMove.estimated_minutes} MIN · Timer and activity recording start together</Text>
         </Pressable>
       )}

       {!recommendsConnected && (endAt !== null || timerDone || secondsLeft > 0) && (
          <View style={s.timerCard}>
            {timerDone ? (
              <Text style={s.timerDone}>Time's up.</Text>
            ) : (
              <Text style={s.timerClock}>{`${mm}:${ss}`}</Text>
            )}
            <Pressable
  onPress={
  timerDone
    ? dismissTimer
    : endAt !== null
    ? pauseTimer
    : resumeTimer
}
  hitSlop={10}
  style={{ marginTop: 10 }}
>
  <Text style={s.timerPause}>
    {timerDone ? 'RESET TIMER' : endAt !== null ? 'PAUSE' : 'RESUME'}
  </Text>
</Pressable>
{!timerDone && (
  <Pressable
    onPress={()=>Alert.alert('Reset workout timer?','End this timer and preserve recorded activity in history. You can start again here.',[{text:'Keep',style:'cancel'},{text:'Reset',onPress:dismissTimer}])}
    hitSlop={10}
    style={{ marginTop: 12, alignItems: 'center', padding: 12 }}
  >
    <Text style={s.timerPause}>↻ END & RESET TIMER</Text>
  </Pressable>
)}
          </View>
        )}


        {/* record progress */}
        <View style={s.recordCard} onLayout={(event) => setProgressCardY(event.nativeEvent.layout.y)}>
          <Pressable onPress={() => setShowProgressForm((open) => !open)} accessibilityRole="button" style={s.recordHeader}>
            <View style={{ flex: 1 }}>
              <Text style={s.recordTitle}>✦ RECORD PROGRESS</Text>
              <Text style={s.recordHelp}>Tell Coach what happened. Every step forward counts.</Text>
            </View>
            <Text style={s.recordChevron}>{showProgressForm ? '−' : '+'}</Text>
          </Pressable>
          {showProgressForm && <>
          <View style={s.chips}>
            {PROGRESS_TYPES.map((type) => {
              const selected = progressType === type;
              return (
                <Pressable
                  key={type}
                  onPress={() => setProgressType(type)}
                  style={[s.chip, selected && { borderColor: G, backgroundColor: G }]}
                >
                  <Text style={[s.chipText, selected && { color: '#0B0B0B' }]}>{type.toUpperCase()}</Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={progressText}
            onChangeText={setProgressText}
            placeholder="What happened? What worked, or what got in the way?"
            placeholderTextColor="#666666"
            multiline
            style={s.recordInput}
          />

          <Pressable onPress={() => void recordProgress()} disabled={!canRecord} style={[s.recordBtn, canRecord && { backgroundColor: G }]}>
            <Text style={[s.recordBtnText, canRecord && { color: '#0B0B0B' }]}>
              {savingProgress ? 'SAVING...' : 'SAVE PROGRESS ✓'}
            </Text>
          </Pressable>
          </>}
        </View>

        {lastRecordedProgress ? (
          <View style={s.progressCoachCard}>
            <Text style={s.progressCoachKicker}>PROGRESS SAVED ✓</Text>
            <Text style={s.progressCoachText}>
              {lastRecordedProgress.entry_type === 'blocker'
                ? 'You recorded a blocker. Want the Coach to suggest a way forward?'
                : 'Your progress is in this milestone history. Want the Coach to suggest what comes next?'}
            </Text>
            {lastRecordedProgress.entry_type === 'blocker' && !!milestone.goal_id && (
              <Pressable
                onPress={() => router.push({ pathname: '/circle', params: {
                  shareGoalId: String(milestone.goal_id), shareKind: 'help',
                } } as any)}
                accessibilityRole="button"
                style={[s.progressCoachAction, { borderWidth: 1, borderColor: G, backgroundColor: '#1B180F', marginBottom: 10 }]}
              >
                <Text style={[s.progressCoachActionText, { color: G }]}>ASK MY GOAL CIRCLE FOR HELP →</Text>
              </Pressable>
            )}
            {nextMove ? <Pressable
              onPress={() => void reviewRecordedProgress()}
              disabled={reviewingProgress}
              style={s.progressCoachAction}
            >
              <Text style={s.progressCoachActionText}>
                {reviewingProgress ? 'COACH THINKING...' : 'ASK COACH TO REVIEW →'}
              </Text>
            </Pressable> : <Text style={s.progressCoachHint}>
              Your result is recorded. Return to YOUR PATH to review goal completion,
              or ask Coach above for another Move if this milestone is still active.
            </Text>}
            {progressCoachMessage ? (
              <>
                <Text style={[s.progressCoachText, { color: '#FFFFFF', marginTop: 10 }]}>
                  {progressCoachMessage}
                </Text>
                <Text style={s.progressCoachHint}>
                  Nothing was marked complete or changed automatically.
                </Text>
                {reviewedMove && nextMove ? (
                  <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: '#49402A', paddingTop: 12 }}>
                    <Text style={s.progressCoachKicker}>PROPOSED CURRENT MOVE CHANGE · REVIEW FIRST</Text>
                    <Text style={[s.progressCoachText, { color: '#FFFFFF', fontWeight: '800' }]}>
                      {reviewedMove.title}
                    </Text>
                    {timingPolicy.offerTimer && reviewedMove.minutes ? (
                      <Text style={s.progressCoachHint}>Suggested timed session: about {reviewedMove.minutes} minutes</Text>
                    ) : null}
                    {reviewedMove.steps.map((step, index) => (
                      <Text key={`${index}-${step}`} style={s.progressCoachText}>
                        {index + 1}. {step}
                      </Text>
                    ))}
                    <Text style={[s.progressCoachHint, { marginTop: 10 }]}>
                      Approval updates only the current pending Move. Completed work and the
                      original instructions are preserved; your existing schedule is untouched.
                    </Text>
                    <Pressable
                      onPress={() => void approveReviewedMove()}
                      disabled={approvingReviewedMove}
                      style={[s.startBtn, { opacity: approvingReviewedMove ? 0.6 : 1 }]}
                    >
                      <Text style={s.startText}>
                        {approvingReviewedMove ? 'SAVING ADJUSTMENT...' : 'APPROVE MOVE CHANGE ✓'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setReviewedMove(null);
                        setCanRequestAlternative(false);
                        setProgressCoachMessage('Your Current Move is unchanged.');
                      }}
                      disabled={approvingReviewedMove}
                      style={[s.timerToggle, { marginTop: 10 }]}
                    >
                      <Text style={s.timerToggleText}>KEEP CURRENT MOVE</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setReviewedMove(null)}
                      disabled={approvingReviewedMove}
                      style={{ alignItems: 'center', paddingVertical: 10 }}
                    >
                      <Text style={s.progressCoachHint}>NOT NOW</Text>
                    </Pressable>
                  </View>
                ) : canRequestAlternative && nextMove ? (
                  <Pressable
                    onPress={() => void reviewRecordedProgress(true)}
                    disabled={reviewingProgress}
                    style={[s.timerToggle, { marginTop: 12 }]}
                  >
                    <Text style={s.timerToggleText}>SUGGEST A SPECIFIC ALTERNATIVE →</Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}

        {progressEntries.length > 0 ? (
          <View style={{ marginTop: 24 }}>
            <Text style={s.recordedLabel}>RECENT PROGRESS · YOUR STORY</Text>
            {(showAllProgress ? progressEntries : progressEntries.slice(0, 2)).map((entry, index) => (
              <View key={entry.id} style={s.entry}>
                <Text style={s.entryType}>{(entry.entry_type ?? 'note').toUpperCase()}</Text>
                <Text style={s.entryContent}>{entry.content}</Text>
                <Text style={s.entryDate}>{new Date(entry.created_at).toLocaleString()}</Text>
                {index === 0 && !lastRecordedProgress && nextMove ? (
                  <Pressable
                    onPress={() => void reviewRecordedProgress(false, {
                      id: String(entry.id),
                      entry_type: PROGRESS_TYPES.includes(entry.entry_type as ProgressEntryType)
                        ? entry.entry_type as ProgressEntryType : 'note',
                      content: String(entry.content ?? ''),
                    })}
                    disabled={reviewingProgress}
                    style={{ marginTop: 9, paddingVertical: 8 }}
                  >
                    <Text style={s.progressCoachActionText}>
                      {reviewingProgress ? 'COACH THINKING...' : 'REVIEW THIS SAVED ENTRY →'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {progressEntries.length > 2 ? (
              <Pressable onPress={() => setShowAllProgress((value) => !value)} style={{ paddingVertical: 12, alignItems: 'center' }}>
                <Text style={s.progressCoachActionText}>{showAllProgress ? 'SHOW LESS ↑' : `SEE ALL ${progressEntries.length} ENTRIES →`}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

      </ScrollView>
      </KeyboardModalBody>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pathTextInput:{borderWidth:1,borderColor:'#776039',borderRadius:11,color:'#FFF7E8',
    backgroundColor:'#211B12',padding:12,fontSize:14,minHeight:45,textAlignVertical:'top'},
  pathGoldButton:{minHeight:48,backgroundColor:G,borderRadius:11,alignItems:'center',
    justifyContent:'center',padding:12},
  pathGoldButtonText:{color:'#211708',fontWeight:'900',fontSize:12,textAlign:'center'},
  pathOutlineButton:{borderWidth:1,borderColor:'#856E41',borderRadius:11,padding:12,
    alignItems:'center',justifyContent:'center'},
  pathOutlineText:{color:'#EACB85',fontWeight:'900',fontSize:11,textAlign:'center'},
  workoutLiveCard:{padding:14,borderRadius:17,backgroundColor:'#15120C',borderWidth:1,borderColor:'#AE8741',marginBottom:15,gap:10},
  workoutLiveHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
  workoutLiveHeading:{color:'#FFE09A',fontSize:14,fontWeight:'900',letterSpacing:1},
  workoutLiveStatus:{fontSize:10,fontWeight:'900',letterSpacing:.45},
  workoutLiveMetrics:{flexDirection:'row',gap:8},
  workoutLiveMetric:{flex:1,minWidth:0,backgroundColor:'#101417',borderWidth:1,borderColor:'#66522D',padding:12,borderRadius:12},
  workoutLiveMetricLabel:{color:'#BBAF97',fontSize:10,fontWeight:'800',letterSpacing:.35},
  workoutLiveMetricValue:{color:'#FFF2CF',fontSize:28,fontWeight:'900',marginTop:5,fontVariant:['tabular-nums']},
  workoutLiveBpmUnit:{color:'#C9B688',fontSize:11,fontWeight:'800'},
  workoutLiveMetricSub:{color:'#B5AD9B',fontSize:10,fontWeight:'700',marginTop:2},
  workoutLiveZone:{fontSize:12,fontWeight:'900',letterSpacing:.3},
  workoutLiveZoneLegend:{flexDirection:'row',gap:4,marginTop:2},
  workoutLiveZonePill:{flex:1,minWidth:0,alignItems:'center',justifyContent:'center',paddingVertical:9,borderRadius:7},
  workoutLiveZonePillText:{color:'#101013',fontSize:8,fontWeight:'900',textAlign:'center'},
  workoutLiveAudioActions:{flexDirection:'row',gap:6,flexWrap:'wrap'},
  workoutLiveAudioButton:{flexGrow:1,flexBasis:90,minHeight:42,paddingVertical:10,paddingHorizontal:7,borderWidth:1,borderColor:'#B78C43',borderRadius:10,justifyContent:'center',backgroundColor:'#201B12'},
  workoutLiveAudioTest:{backgroundColor:'#3D301D'},
  workoutLiveAudioText:{color:'#FFE1A0',textAlign:'center',fontSize:10,fontWeight:'900'},
  workoutLiveAudioHelp:{color:'#BDB39E',fontSize:10,lineHeight:16},
  workoutLiveDescription:{color:'#B7AC92',fontSize:10,lineHeight:16},
  workoutLiveActions:{flexDirection:'row',flexWrap:'wrap',gap:8},
  workoutLiveSecondaryButton:{flexGrow:1,flexBasis:120,borderColor:'#81652F',borderWidth:1,borderRadius:10,paddingVertical:12,paddingHorizontal:8,justifyContent:'center'},
  workoutLiveSecondaryText:{color:'#FFE09A',fontSize:10,fontWeight:'900',textAlign:'center'},
  workoutLivePrimaryButton:{flexGrow:1,flexBasis:120,borderRadius:10,backgroundColor:'#F5CB65',paddingVertical:12,paddingHorizontal:8,justifyContent:'center'},
  workoutLivePrimaryText:{color:'#0E0C09',fontSize:10,fontWeight:'900',textAlign:'center'},
  workoutLiveStopButton:{backgroundColor:'#352819',borderWidth:1,borderColor:'#CDA257'},
  liveStatusBar:{paddingVertical:10,paddingHorizontal:12,borderRadius:12,backgroundColor:'#15130F',borderWidth:1,borderColor:'#4D3D22',marginBottom:12},
  liveStatusPrimary:{fontSize:12,fontWeight:'900',color:'#FFDC7D',letterSpacing:.35},
  liveStatusSecondary:{fontSize:11,color:'#AEA28B',marginTop:4},
  liveToolButton:{padding:12,backgroundColor:'#17150F',borderColor:'#8E6D30',borderWidth:1,borderRadius:12},
  liveToolButtonText:{color:'#FFDD87',fontSize:12,fontWeight:'900',letterSpacing:.2},
  liveToolSub:{color:'#B8B1A1',fontSize:11,marginTop:5,lineHeight:16},
  hrPanel:{marginTop:8,marginBottom:10,borderWidth:1,borderColor:'#946E2F',borderRadius:15,padding:12,backgroundColor:'#15120B'},
  hrDemoPanel:{marginVertical:9,padding:12,borderWidth:1,borderColor:'#665B44',borderRadius:12,backgroundColor:'#14171A'},
  hrDemoHeading:{color:'#D3D9E4',fontSize:11,fontWeight:'900',letterSpacing:.7},
  hrDemoButton:{marginTop:5,borderColor:'#8A784E',borderWidth:1,borderRadius:10,paddingVertical:11,paddingHorizontal:12},
  hrDemoButtonText:{color:'#FFE5A1',fontSize:11,fontWeight:'900',textAlign:'center'},
  hrHeading:{color:'#FFE5A1',fontSize:12,fontWeight:'900',letterSpacing:.7,marginBottom:6},
  hrHelper:{color:'#C6B99D',fontSize:11,lineHeight:17,marginTop:6,marginBottom:8},
  hrError:{color:'#FFD394',fontSize:12,lineHeight:19,marginVertical:10},
  hrDevice:{borderWidth:1,borderColor:'#57482C',borderRadius:11,padding:12,flexDirection:'row',gap:8,alignItems:'center',backgroundColor:'#211C13'},
  hrDeviceName:{color:'#FFF0C9',fontSize:13,fontWeight:'800'},
  hrDeviceSub:{color:'#B8AB91',fontSize:10,marginTop:3},
  hrConnectButton:{color:'#FFE08A',fontSize:11,fontWeight:'900'},
  hrReading:{borderWidth:1,borderColor:'#CFAB51',borderRadius:13,padding:13,alignItems:'center',marginVertical:8,backgroundColor:'#221B0F'},
  hrReadingLabel:{color:'#E6D0A2',fontSize:10,fontWeight:'800',textAlign:'center'},
  hrReadingNumber:{color:'#FFF0B8',fontSize:34,fontWeight:'900',marginTop:5},
  hrBpmUnits:{fontSize:12,color:'#E8C77E'},
  hrDisconnect:{borderWidth:1,borderColor:'#9B7C40',borderRadius:9,paddingVertical:9,paddingHorizontal:18,marginTop:8},
  hrDisconnectText:{color:'#FFE08A',fontSize:11,fontWeight:'900'},
  hrHistoryButton:{borderTopWidth:1,borderTopColor:'#57482C',paddingVertical:12,marginTop:11},
  hrHistoryText:{color:'#EAD29B',fontSize:11,fontWeight:'800'},
  page: { flex: 1, backgroundColor: '#0B0B0B', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 0 },
  center: { justifyContent: 'center', alignItems: 'center' },
  scroll: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 72 },
  loadingText: { color: '#8E8E93', marginTop: 12 },
  backPlain: { color: G, fontWeight: '900' },
  errTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 30 },
  errText: { color: '#8E8E93', marginTop: 10 },
  back: { marginTop: 4, marginBottom: 20, paddingVertical: 12, paddingHorizontal: 8, alignSelf: 'flex-start' },
  backText: { color: G, fontWeight: '900' },
  kicker: { color: G, fontSize: 12, fontWeight: '900', letterSpacing: 1.6 },
  title: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', lineHeight: 31, marginTop: 10 },
  desc: { color: '#A5A5AA', fontSize: 15, lineHeight: 22, marginTop: 12 },
  divider: { height: 1, backgroundColor: '#302B20', marginVertical: 24 },
  label: { color: G, fontSize: 12, fontWeight: '900', letterSpacing: 1.4, marginBottom: 10 },
  card: { backgroundColor: '#171510', borderWidth: 1.5, borderColor: '#B48A2C', borderRadius: 20, padding: 19 },
  moveTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', lineHeight: 28 },
  minutes: { color: G, fontSize: 12, fontWeight: '800', marginTop: 7 },
  emptyText: { color: '#FFFFFF', fontWeight: '800' },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  progressLabel: { color: '#8E8E93', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  progressCount: { color: G, fontSize: 12, fontWeight: '900' },
  track: { height: 6, backgroundColor: '#292929', borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: G, borderRadius: 999 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  stepBox: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: G, marginRight: 10, marginTop: 2, alignItems: 'center', justifyContent: 'center' },
  stepCheck: { color: '#0B0B0B', fontSize: 12, fontWeight: '900' },
  stepText: { flex: 1, color: '#D6D6D8', fontSize: 15, lineHeight: 21 },
  stepTextDone: { color: '#8E8E93', textDecorationLine: 'line-through' },
  completeBtn: { marginTop: 10, minHeight: 52, borderRadius: 12, backgroundColor: G, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  completeText: { color: '#0B0B0B', fontSize: 14, fontWeight: '900', letterSpacing: 1 },
  toolsTitle: {
  color: G,
  fontSize: 13,
  fontWeight: '900',
  letterSpacing: 1.4,
  marginBottom: 10,
},
toolHint: {
  marginTop: -2,
  marginBottom: 12,
  paddingHorizontal: 4,
},

toolHintText: {
  color: '#8E8E93',
  fontSize: 12,
  lineHeight: 17,
  fontWeight: '600',
},
bleStatus: {
  color: '#8E8E93',
  fontSize: 12,
  lineHeight: 17,
  marginTop: 2,
  marginBottom: 12,
  paddingHorizontal: 4,
},
guidedTimerPreview: {
  backgroundColor: '#111111',
  borderWidth: 1,
  borderColor: '#3A321F',
  borderRadius: 12,
  padding: 14,
  marginBottom: 10,
},

guidedTimerTitle: {
  color: G,
  fontSize: 12,
  fontWeight: '900',
  letterSpacing: 1.2,
  marginBottom: 10,
},

guidedTimerStage: {
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  paddingVertical: 6,
},

guidedTimerStageName: {
  flex: 1,
  color: '#D6D6D8',
  fontSize: 14,
  lineHeight: 19,
},

guidedTimerStageTime: {
  color: G,
  fontSize: 12,
  fontWeight: '900',
  marginLeft: 12,
},
timerToggle: {
  borderWidth: 1,
  borderColor: '#4A4025',
  backgroundColor: '#111111',
  borderRadius: 12,
  paddingVertical: 13,
  paddingHorizontal: 14,
  marginBottom: 8,
},

timerToggleText: {
  color: G,
  fontSize: 12,
  fontWeight: '900',
  letterSpacing: 0.7,
  textAlign: 'center',
},
  timerMenu: { marginBottom: 16, padding: 16, backgroundColor: '#111111', borderRadius: 12 },
  timerMenuLabel: { color: '#FFFFFF', marginBottom: 10 },
  timerInput: { color: '#FFFFFF', borderWidth: 1, borderColor: G, borderRadius: 8, padding: 12 },
  startBtn: { backgroundColor: G, borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  startText: { color: '#0B0B0B', fontWeight: '900' },
  timerCard: { backgroundColor: '#111111', borderWidth: 1, borderColor: G, borderRadius: 12, padding: 16, marginBottom: 16, alignItems: 'center' },
  timerClock: { color: G, fontSize: 32, fontWeight: '900' },
  timerDone: { color: G, fontSize: 24, fontWeight: '900' },
  timerPause: { color: '#8E8E93', fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  progressCoachCard: { marginTop: 12, borderWidth: 1.5, borderColor: '#B48A2C', borderRadius: 18, padding: 17, backgroundColor: '#1B180F' },
   progressCoachKicker: { color: G, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
   progressCoachText: { color: '#C9C9C9', fontSize: 14, lineHeight: 21, marginTop: 7 },
   progressCoachAction: { alignSelf: 'flex-start', paddingVertical: 12, paddingRight: 12, marginTop: 3 },
   progressCoachActionText: { color: G, fontSize: 12, fontWeight: '900', letterSpacing: 0.6 },
   progressCoachHint: { color: '#8E8E93', fontSize: 12, lineHeight: 17, marginTop: 8 },
   musicToolNote: { marginBottom: 12, padding: 14, backgroundColor: '#171510', borderWidth: 1, borderColor: '#5B4B2F', borderRadius: 12 },
  musicToolNoteTitle: { color: G, fontSize: 13, fontWeight: '900', letterSpacing: 1, marginBottom: 5 },
  musicToolNoteBody: { color: '#C7C3B8', fontSize: 12, lineHeight: 18 },
  recordCard: { marginTop: 6, borderWidth: 1.5, borderColor: '#B48A2C', borderRadius: 20, padding: 18, backgroundColor: '#181610' },
  recordHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  recordChevron: { color: G, fontSize: 28, fontWeight: '700', marginLeft: 14 },
  primaryAction: { marginTop: 8, marginBottom: 18, backgroundColor: G, borderRadius: 18, paddingVertical: 17, paddingHorizontal: 12, alignItems: 'center' },
  primaryActionText: { color: '#0B0B0B', fontSize: 17, fontWeight: '900', letterSpacing: 0.7 },
  primaryActionSub: { color: '#171208', fontSize: 12, fontWeight: '800', marginTop: 7, textAlign: 'center' },
  recordTitle: { color: G, fontSize: 17, fontWeight: '900', letterSpacing: 1.1 },
  recordHelp: { color: '#C7C3B8', fontSize: 13, lineHeight: 20, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: '#3A3426', backgroundColor: '#111111' },
  chipText: { color: '#A5A5AA', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  recordInput: { marginTop: 14, minHeight: 100, borderWidth: 1, borderColor: '#3A3426', borderRadius: 12, padding: 12, color: '#FFFFFF', fontSize: 15, lineHeight: 21, textAlignVertical: 'top' },
  recordBtn: { marginTop: 14, backgroundColor: '#393939', paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
  recordBtnText: { color: '#777777', fontWeight: '900', letterSpacing: 1 },
  recordedLabel: { color: '#8E8E93', fontSize: 12, fontWeight: '900', letterSpacing: 1.3, marginBottom: 10 },
  entry: { borderLeftWidth: 2, borderLeftColor: G, paddingLeft: 12, marginBottom: 18 },
  entryType: { color: G, fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 5 },
  entryContent: { color: '#FFFFFF', fontSize: 14, lineHeight: 20 },
  entryDate: { color: '#666666', fontSize: 11, marginTop: 6 },
});
