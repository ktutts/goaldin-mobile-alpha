import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, Image, ImageBackground, } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router';
import { supabase } from '@/lib/supabase';
import type { JourneyStyle } from '@/lib/journeyStyle';
import { Action, Goal } from '@/types/models';
import { confirmMilestone } from '../../lib/confirmMilestone';
import { isMilestoneReadyForReview } from '../../lib/milestoneReview';
import GoalTimePicker from '../../components/GoalTimePicker';
import { KeyboardModalBody } from '@/components/KeyboardModalBody';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cancelGoalReminders } from '../../lib/goalReminderLifecycle';
import { getCapacityForDate, capacityLabels } from '@/lib/capacity';
import Constants from 'expo-constants';
import { getGoalCoachResponse, getGoalProgramProposal, getQuickMoveProposal, getMoveAssistance } from "@/lib/goalCoach";
import type { MoveAssistance } from "@/lib/goalCoach";
import WhatCanHelp from "@/components/WhatCanHelp";
import { confirmedMoveAcknowledgement } from "@/lib/goalSupport";
import { checklistCounts } from "@/lib/checklistSimplicity";
import { getMoveTimingPolicy } from '@/lib/smartTools/moveTimingPolicy';
import type { CoachEvidence, CoachScheduleAdvice } from "@/lib/goalCoach";
import { prepareWorkout } from '@/lib/workoutPreparation';
import { prepareNextMoveLaunch } from '@/lib/workoutLaunch';
import { ensureNextMoveReady } from '@/lib/nextMoveReadiness';
import { discoveryGoalContextKey, normalizeDiscoveryGoalContext } from '../../lib/discoveryGoal';
import type { DiscoveryGoalContext } from '../../lib/discoveryGoal';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';


type NewMoveDraft = { title: string; steps: string[]; minutes: number | null };
// A proposal is only a draft until the user approves it.
type NewMilestoneDraft = {
  title: string;
  description: string;
  moves: NewMoveDraft[];
};
type DayTime = { day: number; times: string[] };
type SavedGoalSchedule = {
  version: 2;
  dayTimes: DayTime[];
  notificationIds: string[];
};
// Time-only pickers start at a predictable, editable 12:00 AM rather than
// the current hour/minute. Previously saved times are never changed.
function defaultTimePickerDate(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Canonical clock values use 24-hour HH:mm; old versions also saved display times.
function clock24(value: string): string | null {
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour < 0) return null;
  const meridiem = match[3]?.toUpperCase();
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (meridiem === 'PM' ? 12 : 0);
  } else if (hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
function clockLabel(value: string): string {
  const time = clock24(value);
  if (!time) return value;
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
function cleanDayTimes(value: unknown): DayTime[] {
  if (!Array.isArray(value)) return [];
  const results = new Map<number, Set<string>>();
  for (const item of value) {
    const day = Number(item?.day);
    if (!Number.isInteger(day) || day < 1 || day > 7) continue;
    const times = Array.isArray(item?.times) ? item.times : [];
    const bucket = results.get(day) ?? new Set<string>();
    for (const raw of times) {
      if (typeof raw !== 'string') continue;
      const normalized = clock24(raw);
      if (normalized) bucket.add(normalized);
    }
    results.set(day, bucket);
  }
  return [...results].sort(([a], [b]) => a - b).map(([day, times]) => ({
    day, times: [...times].sort(),
  }));
}
function readStoredDayTimes(value: any): DayTime[] {
  if (Array.isArray(value?.dayTimes)) return cleanDayTimes(value.dayTimes);
  if (Array.isArray(value?.schedule_days)) return cleanDayTimes(value.schedule_days);
  // Backward compatibility with the original detail screen's shared times model.
  if (Array.isArray(value?.days) && Array.isArray(value?.times)) {
    return cleanDayTimes(value.days.map((day: number) => ({day, times: value.times})));
  }
  return [];
}
const getNotifications = async () => {
  try {
    return await import('expo-notifications');
  } catch {
    return null;
  }
};


// ─────────────────────────────────────────────────────────────────────────────
// GOAL'D IN — Living Path V2. Scenic backgrounds are decorative local assets.
// Every Path Stone is backed by a saved Move / progress entry / logged reading.
// Milestones are never marked done merely because a Move was completed.
// A finite goal has a summit; an ongoing practice has a continuing loop.
// ─────────────────────────────────────────────────────────────────────────────
type LivingPathMilestone = { id: string; title: string; description?: string | null; status: string; position?: number };
type LivingPathProgress = {
  id: string; entry_type: string; content: string; created_at: string | null;
  milestone_id: string | null; action_id?: string | null;
  metadata?: {source?:string;elapsed_seconds?:number;distance_km?:number}|null;
};
// Only server-saved, owner-scoped sessions are shown. A completed timer is
// a recorded session, NOT automatic proof that its Current Move or Milestone
// was achieved. Session-linked completed Moves share one Path Stone.
type LivingPathActivity = {
  id: string;
  status: string;
  action_id: string | null;
  milestone_id: string | null;
  ended_at: string | null;
  metrics: { duration_seconds?: number | string; distance_meters?: number | string } | null;
};
type LivingPathPoint = {
  id: string;
  kind: 'stone' | 'milestone' | 'summit';
  status: 'done' | 'current' | 'future' | 'recorded';
  title: string;
  description?: string;
  date?: string | null;
  milestoneId?: string;
  milestoneNumber?: number;
  isMove?: boolean;
};
const PATH_GOLD = '#E6B950';
const PATH_GOLD_LIGHT = '#FFE4A0';
const SUMMIT_WAYPOINTS: Array<[number, number]> = [
  [.10, .88], [.19, .86], [.32, .82], [.47, .77], [.68, .72],
  [.83, .64], [.79, .57], [.62, .53], [.40, .50], [.32, .43],
  [.42, .36], [.60, .32], [.76, .23], [.90, .10],
];
function pathDateLabel(value?: string | null) {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString();
}
// Interpolate the mountainside switchbacks into a smooth-looking illuminated
// trail, without introducing an SVG or graphics package dependency.
function smoothTrail(waypoints: Array<[number, number]>, detail = 5): Array<[number, number]> {
  const result: Array<[number, number]> = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const p0 = waypoints[Math.max(0, i-1)];
    const p1 = waypoints[i];
    const p2 = waypoints[i+1];
    const p3 = waypoints[Math.min(waypoints.length-1, i+2)];
    for (let k = 0; k < detail; k++) {
      const t = k/detail, t2 = t*t, t3 = t2*t;
      const interpolated = [0,1].map(j => .5 * (
        2*p1[j] + (-p0[j]+p2[j])*t +
        (2*p0[j]-5*p1[j]+4*p2[j]-p3[j])*t2 +
        (-p0[j]+3*p1[j]-3*p2[j]+p3[j])*t3
      )) as [number,number];
      result.push(interpolated);
    }
  }
  result.push(waypoints[waypoints.length-1]);
  return result;
}
const SCENIC_SUMMIT_ROUTE = smoothTrail(SUMMIT_WAYPOINTS, 5);
const CONTINUING_LOOP_ROUTE: Array<[number,number]> = Array.from({length: 65},(_,i) => {
  // Traversal remains cyclic. No "last" point or artificial destination.
  const theta = Math.PI * .76 + i / 64 * Math.PI * 2;
  return [.50 + .405*Math.cos(theta), .53 + .36*Math.sin(theta)];
});
function GoldenTrailSegment({from, to, width, height, reached}: {
  from:[number,number];to:[number,number];width:number;height:number;reached:boolean;
}) {
  const aX=from[0]*width,aY=from[1]*height,bX=to[0]*width,bY=to[1]*height;
  const length=Math.hypot(bX-aX,bY-aY);
  const angle=`${Math.atan2(bY-aY,bX-aX)*180/Math.PI}deg`;
  const base={position:'absolute' as const,left:(aX+bX-length)/2,top:(aY+bY)/2,
    width:length,transform:[{rotate:angle}]};
  return <View pointerEvents="none" style={{position:'absolute',top:0,left:0}}>
    <View style={[base,{height:reached?8:5,marginTop:reached?-4:-2.5,
      backgroundColor:reached?'rgba(244,187,69,0.15)':'rgba(133,100,50,0.14)',borderRadius:8}]} />
    <View style={[base,{height:reached?3:2,marginTop:reached?-1.5:-1,
      backgroundColor:reached?'#F2C76A':'#685330',borderRadius:4}]} />
  </View>;
}
function LivingPathMap(props: {
  goalTitle: string;
  isPractice: boolean;
  goalComplete: boolean;
  milestones: LivingPathMilestone[];
  actions: Action[];
  progress: LivingPathProgress[];
  sessions: LivingPathActivity[];
  loggedMetric?: {name:string;latest:number|null;unit:string;loggedToday:boolean}|null;
  readyMilestoneId?: string;
  onReviewMilestone: (milestone:{id:string;title:string}) => void;
  onOpenMetric: () => void;
}) {
  const {goalTitle,isPractice,goalComplete,milestones,actions,progress,sessions,
    loggedMetric,readyMilestoneId,onReviewMilestone,onOpenMetric}=props;
  const activeIndex=milestones.findIndex(m=>m.status==='active');
  const firstUnfinished=milestones.findIndex(m=>m.status!=='completed');
  const defaultChapter=goalComplete ? Math.max(0,milestones.length-1) :
    Math.max(0,activeIndex>=0?activeIndex:firstUnfinished>=0?firstUnfinished:milestones.length-1);
  const [chapter,setChapter]=useState(defaultChapter);
  const [mapWidth,setMapWidth]=useState(320);
  const [chosen,setChosen]=useState<LivingPathPoint|null>(null);
  useEffect(()=>{setChapter(defaultChapter);setChosen(null);},[defaultChapter]);
  const focusIndex=Math.min(Math.max(0,chapter),Math.max(0,milestones.length-1));
  const focusMilestone=milestones[focusIndex];
  const lastMilestone=milestones[focusIndex-1];
  const nextMilestone=milestones[focusIndex+1];
  const completedMoveIds=new Set(actions.filter(a=>a.status==='completed').map(a=>a.id));
  // A finished timer is an activity record. Unless the person also completes
  // the Move, the session is never described as a completed Move or milestone.
  const recordedSessions = sessions.filter(session => session.status === 'completed' &&
    !!session.ended_at && !completedMoveIds.has(session.action_id ?? ''));
  const relevantSessions = recordedSessions.filter(session =>
    !focusMilestone || session.milestone_id === focusMilestone.id ||
      session.milestone_id === lastMilestone?.id);
  const minutesLabel = (seconds: unknown) => {
    const n = Number(seconds);
    return Number.isFinite(n) && n > 0 ? `${Math.max(1, Math.round(n / 60))} min` : null;
  };
  // Generic notes and blockers are NOT earned Path Stones. Older completed
  // Moves still count, even if their progress logs have since rolled out of view.
  const relevantEntries=progress.filter(entry=>
    (/^(progress|win|completed|activity|workout|practice|measurement|achievement)$/i.test(entry.entry_type) ||
      (entry.entry_type === 'result' && entry.metadata?.source === 'user_confirmed_5k')) &&
    !!String(entry.content??'').trim() &&
    (!entry.action_id||!completedMoveIds.has(entry.action_id)) &&
    (!focusMilestone||entry.milestone_id===focusMilestone.id||entry.milestone_id===lastMilestone?.id)
  );
  const completedMoves=actions.filter(action=>action.status==='completed' &&
    (!focusMilestone||action.milestone_id===focusMilestone.id||action.milestone_id===lastMilestone?.id));
  const recordedPoints:LivingPathPoint[]=[
    ...completedMoves.map(action=>{
      // A manually confirmed result attached to a completed Move enriches the
      // SAME Path Stone, instead of drawing a second, misleading achievement.
      const linkedResult=progress.find(entry=>entry.action_id===action.id &&
        entry.metadata?.source==='user_confirmed_5k' &&
        typeof entry.metadata?.elapsed_seconds==='number');
      const linkedSession = sessions.find(session => session.action_id === action.id &&
        session.status === 'completed' && !!session.ended_at);
      const sessionTime = minutesLabel(linkedSession?.metrics?.duration_seconds);
      const elapsed=linkedResult?.metadata?.elapsed_seconds;
      const elapsedLabel=typeof elapsed==='number'&&elapsed>0
        ? `${Math.floor(elapsed/60)}:${String(Math.round(elapsed)%60).padStart(2,'0')}` : null;
      return {
        id:`move-${action.id}`,kind:'stone' as const,status:'done' as const,
        title:action.title,
        description:elapsedLabel?`Completed Move · Confirmed 5K time: ${elapsedLabel}`:
          sessionTime?`Completed Move · Recorded activity: ${sessionTime}`:'Completed Move',
        date:(action as any).completed_at??null,milestoneId:action.milestone_id??undefined,
      };
    }),
    ...relevantEntries.map(entry=>({
      id:`progress-${entry.id}`,kind:'stone' as const,status:'recorded' as const,
      title:entry.content,description:`Saved ${entry.entry_type}`,
      date:entry.created_at,milestoneId:entry.milestone_id??undefined,
    })),
    ...relevantSessions.map(session=>({
      id:`session-${session.id}`,kind:'stone' as const,status:'recorded' as const,
      title:'Recorded activity session',
      description:`Timer/activity recorded${minutesLabel(session.metrics?.duration_seconds) ?
        ` · ${minutesLabel(session.metrics?.duration_seconds)}` : ''} · Move not marked complete`,
      date:session.ended_at,milestoneId:session.milestone_id??undefined,
    })),
  ];
  if(loggedMetric?.loggedToday&&loggedMetric.latest!==null&&
    (focusMilestone?.status==='active'||(!focusMilestone&&!goalComplete))){
    recordedPoints.push({id:'today-metric',kind:'stone',status:'recorded',
      title:`${loggedMetric.name}: ${loggedMetric.latest} ${loggedMetric.unit}`,
      description:'Saved measurement',date:new Date().toISOString()});
  }
  recordedPoints.sort((a,b)=>(a.date??'').localeCompare(b.date??''));
  const visibleStones=recordedPoints.slice(-6);
  const olderStoneCount=recordedPoints.length-visibleStones.length;
  const pendingMove=actions.find(a=>a.status==='pending'&&
    (!focusMilestone||a.milestone_id===focusMilestone.id));
  const showCurrentMove=!!pendingMove&&(!focusMilestone||focusMilestone.status==='active')&&!goalComplete;
  const markerFor=(m:LivingPathMilestone):LivingPathPoint=>({
    id:`milestone-${m.id}`,kind:'milestone',
    status:m.status==='completed'?'done':m.status==='active'?'current':'future',
    title:m.title,description:m.description??undefined,milestoneId:m.id,
    milestoneNumber:Math.max(1,milestones.findIndex(item=>item.id===m.id)+1),
  });
  const pathPoints:LivingPathPoint[]=[
    ...(lastMilestone?[markerFor(lastMilestone)]:[]),
    ...visibleStones,
    ...(showCurrentMove?[{id:`now-${pendingMove!.id}`,kind:'stone' as const,
      status:'current' as const,title:pendingMove!.title,
      description:'Current Move · ready when you are',
      milestoneId:pendingMove!.milestone_id??undefined,isMove:true}]:[]),
    ...(focusMilestone?[markerFor(focusMilestone)]:[]),
    ...(nextMilestone?[markerFor(nextMilestone)]:[]),
    ...(!isPractice?[{id:'summit',kind:'summit' as const,
      status:goalComplete?'done' as const:'future' as const,title:goalTitle,
      description:goalComplete?'Your goal was confirmed achieved':'The destination · confirmed only when you achieve it'}]:[]),
  ];
  const route=isPractice?CONTINUING_LOOP_ROUTE:SCENIC_SUMMIT_ROUTE;
  const routeEnd=route.length-1;
  const positions=pathPoints.map((point,i)=>({
    ...point,
    xy:route[pathPoints.length===1?Math.floor(routeEnd*.44):
      Math.round(i*routeEnd/(pathPoints.length-1))],
  }));
  const lastReachedIndex=positions.reduce((max,item,i)=>
    item.status==='done'||item.status==='recorded'||item.status==='current'&&item.kind==='stone'?i:max,-1);
  const reachedRouteIndex=lastReachedIndex<0?-1:Math.round(lastReachedIndex*routeEnd/Math.max(1,positions.length-1));
  const height=262;
  const familyTheme=/\b(family|kids?|child(?:ren)?|sons?|daughters?|parents?|spouse|wife|husband|together|grandkids?|grandchildren)\b/i.test(goalTitle);
  const background=isPractice?
    (familyTheme?require('../../assets/path/ongoing-scene.jpg'):require('../../assets/path/ongoing-ambient.jpg')):
    require('../../assets/path/summit-scene.jpg');
  // Tapping a Path Stone or future Milestone shows its meaning HERE.
  // The ONE primary Current Move button sits below the mountain. Never send a
  // user to an unrelated workspace just for inspecting a recorded stone.
  const selectedReadyMilestone=chosen?.kind==='milestone'&&chosen.milestoneId===readyMilestoneId
    ? milestones.find(m=>m.id===chosen.milestoneId) : null;
  const canOpenMetric=chosen?.id==='today-metric';
  const confirmedStoneCount=actions.filter(a=>a.status==='completed').length;
  const sevenDaysAgo=Date.now()-7*24*60*60*1000;
  const recentMoveCount=actions.filter(a=>{
    if(a.status!=='completed')return false;
    const doneAt=new Date((a as any).completed_at??'').getTime();
    return Number.isFinite(doneAt)&&doneAt>=sevenDaysAgo&&doneAt<=Date.now();
  }).length;
  return <View style={{gap:9}}>
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
      <Text style={{color:PATH_GOLD,fontSize:12,fontWeight:'900',letterSpacing:1.4}}>
        {isPractice?'∞  YOUR LIVING PATH':'▲  YOUR SUMMIT PATH'}
      </Text>
      <Text style={{color:'#D6BF88',fontSize:10,fontWeight:'800'}}>
        {isPractice?'NO FINISH LINE':goalComplete?'SUMMIT REACHED':'THE CLIMB'}
      </Text>
    </View>
    <View style={{backgroundColor:'#0D0E0D',borderRadius:16,borderWidth:1,
      borderColor:'#725629',overflow:'hidden'}}>
      <ImageBackground source={background} resizeMode="cover"
        imageStyle={{opacity: isPractice ? 0.92 : 0.83}}
        style={{height,position:'relative'}} onLayout={e=>{
          const measured=e.nativeEvent.layout.width;
          if(Math.abs(measured-mapWidth)>1)setMapWidth(measured);
        }}>
        <View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left:0,right:0,
          backgroundColor:isPractice?'rgba(9,8,5,.10)':'rgba(6,7,6,.19)'}} />
        {isPractice && <Text pointerEvents="none" style={{position:'absolute',left:mapWidth*.43,
          top:height*.49,color:'#DAB66B',fontWeight:'900',fontSize:26,textAlign:'center',width:mapWidth*.14}}>∞</Text>}
        {route.slice(0,-1).map((p,i)=><GoldenTrailSegment key={`trail-${i}`}
          from={p} to={route[i+1]} width={mapWidth} height={height}
          reached={goalComplete&&!isPractice||i<=reachedRouteIndex}/>)}
        {positions.map(point=>{
          const stone=point.kind==='stone';
          const summit=point.kind==='summit';
          const done=point.status==='done';
          const activeStone=stone&&point.status==='current';
          const isSelected=chosen?.id===point.id;
          const diskSize=summit?47:stone?(activeStone?24:15):40;
          const borderColor=isSelected||activeStone?'#FFF7CF':done?'#FFE3A4':'#E3B854';
          return <Pressable key={point.id} accessible accessibilityRole="button"
            accessibilityLabel={`${stone?'Path Stone':summit?'Summit':'Milestone'}: ${point.title}, ${point.status}`}
            accessibilityHint="Double tap for the details of this point in your Path"
            onPress={()=>setChosen(isSelected?null:point)}
            style={{position:'absolute',left:point.xy[0]*mapWidth-25,top:point.xy[1]*height-25,
              width:50,height:50,alignItems:'center',justifyContent:'center'}}>
            {activeStone&&<View pointerEvents="none" style={{position:'absolute',width:40,height:40,
              borderRadius:22,backgroundColor:'rgba(250,194,79,0.20)',borderColor:'rgba(255,232,166,.45)',borderWidth:1}}/>}
            {!stone&&!summit&&<View pointerEvents="none" style={{position:'absolute',bottom:2,
              width:12,height:12,backgroundColor:done?'#E7B950':'#44351D',transform:[{rotate:'45deg'}]}}/>}
            <View style={{width:diskSize,height:stone&&!activeStone?11:diskSize,
              borderRadius:stone?30:diskSize/2,
              backgroundColor:summit?'#171008':activeStone?'#FFE19A':done?'#E7B950':point.status==='recorded'?'#D9AC49':'#151512',
              borderWidth:stone?1.6:2.5,borderColor,
              shadowColor:PATH_GOLD,shadowOpacity: isSelected || activeStone ? 0.95 : !stone ? 0.52 : 0.20,
              shadowRadius: isSelected || activeStone ? 13 : 7, elevation: isSelected || activeStone ? 7 : 3,
              alignItems:'center',justifyContent:'center'}}>
              {summit?<Image source={require('../../assets/images/goaldin-crown.png')}
                resizeMode="contain" accessible={false} style={{width:34,height:34}}/>:null}
              {!stone&&!summit?<Text style={{fontSize:done?22:11,fontWeight:'900',
                color:done?'#2A1B09':'#FFE4A0'}}>{done?'✓':`M${point.milestoneNumber??''}`}</Text>:null}
              {activeStone?<View style={{width:7,height:7,borderRadius:4,backgroundColor:'#291C0C'}}/>:null}
            </View>
            {activeStone&&<Text pointerEvents="none" style={{position:'absolute',top:-10,
              color:'#FFE9AD',fontWeight:'900',fontSize:9,textShadowColor:'#000',textShadowRadius:5}}>NOW</Text>}
          </Pressable>;
        })}
      </ImageBackground>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:14,
        paddingVertical:9,backgroundColor:'rgba(14,13,11,.89)'}}>
        <Text style={{color:'#E3C891',fontSize:10}}>●  Path Stone</Text>
        <Text style={{color:'#E3C891',fontSize:10}}>◆  Milestone</Text>
        <Text style={{color:'#E3C891',fontSize:10}}>◉  Current Move</Text>
      </View>
    </View>
    {milestones.length>1&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <Pressable accessible accessibilityRole="button" accessibilityLabel="Previous Path chapter"
        disabled={focusIndex===0} onPress={()=>{setChapter(n=>Math.max(0,n-1));setChosen(null);}}
        style={{paddingVertical:7,paddingHorizontal:8,opacity: focusIndex===0 ? 0.3 : 1}}>
        <Text style={{color:PATH_GOLD,fontWeight:'900',fontSize:12}}>‹ EARLIER</Text>
      </Pressable>
      <Text style={{color:'#BCA986',fontSize:11}}>{goalComplete&&focusIndex===milestones.length-1?
        'FINAL CLIMB':`VIEWING CHAPTER ${focusIndex+1} OF ${milestones.length} · ${focusMilestone?.status === 'completed' ? 'EARLIER' : focusMilestone?.status === 'active' ? 'CURRENT' : 'AHEAD'}`}</Text>
      <Pressable accessible accessibilityRole="button" accessibilityLabel="Next Path chapter"
        disabled={focusIndex>=milestones.length-1}
        onPress={()=>{setChapter(n=>Math.min(milestones.length-1,n+1));setChosen(null);}}
        style={{paddingVertical:7,paddingHorizontal:8,opacity: focusIndex>=milestones.length-1 ? 0.3 : 1}}>
        <Text style={{color:PATH_GOLD,fontWeight:'900',fontSize:12}}>AHEAD ›</Text>
      </Pressable>
    </View>}
    <Text style={{color:'#CBB885',textAlign:'center',fontSize:11}}>
      {confirmedStoneCount} completed {confirmedStoneCount===1?'Move':'Moves'} recorded
      {recentMoveCount>0?` · ${recentMoveCount} in the last 7 days`:''}
      {recordedSessions.length>0?` · ${recordedSessions.length} other recorded session${recordedSessions.length===1?'':'s'}`:''}
      {olderStoneCount>0?` · ${olderStoneCount} earlier stones in this chapter`:''}
    </Text>
    {chosen&&<View style={{borderRadius:12,borderWidth:1,borderColor:'#957135',
      padding:12,gap:6,backgroundColor:'#211B11'}}>
      <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
        <Text style={{fontSize:11,fontWeight:'900',letterSpacing:1,color:PATH_GOLD}}>
          {chosen.kind==='stone'?'PATH STONE':chosen.kind==='milestone'?'MILESTONE':'THE SUMMIT'}
          {'  ·  '}{chosen.status==='done'?'ACHIEVED':chosen.status==='recorded'?'RECORDED':
            chosen.status==='current'?'CURRENT':'AHEAD'}
        </Text>
        <Pressable accessible accessibilityRole="button" accessibilityLabel="Close Path details"
          onPress={()=>setChosen(null)} style={{paddingVertical:4,paddingHorizontal:8}}>
          <Text style={{color:PATH_GOLD_LIGHT,fontSize:17}}>×</Text>
        </Pressable>
      </View>
      <Text style={{color:'#FFF5E0',fontSize:15,fontWeight:'800'}}>{chosen.title}</Text>
      {!!chosen.description&&<Text numberOfLines={3} style={{color:'#CEC0A4',fontSize:12}}>{chosen.description}</Text>}
      {!!chosen.date&&<Text style={{color:'#AD9D7B',fontSize:11}}>{pathDateLabel(chosen.date)}</Text>}
      {(canOpenMetric||selectedReadyMilestone)&&<Pressable accessible accessibilityRole="button"
        onPress={()=>{if(canOpenMetric)onOpenMetric();else if(selectedReadyMilestone)onReviewMilestone(selectedReadyMilestone);}}
        style={{marginTop:4,borderWidth:1,borderColor:PATH_GOLD,borderRadius:9,
          alignItems:'center',padding:11}}>
        <Text style={{color:PATH_GOLD,fontSize:12,fontWeight:'900'}}>
          {canOpenMetric?'OPEN TRACKER →':'REVIEW ACHIEVEMENT →'}
        </Text>
      </Pressable>}
    </View>}
  </View>;
}

export default function GoalDetail() {
  const params = useLocalSearchParams<{ id?: string; openNextMove?: string }>();
  const goalId = Array.isArray(params.id) ? params.id[0] : params.id;
  const openedReminderMove = useRef(false);
  const [suggestedCompletedSteps, setSuggestedCompletedSteps] =
  useState<string[]>([]);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [journeyStyle, setJourneyStyle] = useState<JourneyStyle>('guided');
  const [checklistDraft, setChecklistDraft] = useState('');
  const [checklistEditing, setChecklistEditing] = useState<{ original: string; text: string } | null>(null);
  const [checklistSaving, setChecklistSaving] = useState(false);
  const [editingChecklistItems, setEditingChecklistItems] = useState(false);
  const [completingSimpleMove, setCompletingSimpleMove] = useState(false);
  const [assistingItem, setAssistingItem] = useState<string | null>(null);
  const [assistance, setAssistance] = useState<{ item: string; result: MoveAssistance } | null>(null);
  const [assistanceError, setAssistanceError] = useState<{ item: string; message: string } | null>(null);
  const [actions, setActions] = useState<Action[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [milestones, setMilestones] = useState<any[]>([]);
  // A number tracker is owner-private and deliberately separate from milestone
  // completion and Circle activity.  Missing migration never blocks YOUR PATH.
  const [metricPreview, setMetricPreview] = useState<{
    id: string; key: string; name: string; unit: string; target: number;
    latest: number | null; loggedToday: boolean;
  } | null>(null);

  // Owner-only Path history. These entries are never exposed by Circle sharing.
  // A Discovery converted to a goal keeps the actual experience and tools.
  const [discoveryContext, setDiscoveryContext] = useState<DiscoveryGoalContext | null>(null);
  const [showDiscoveryAllSteps, setShowDiscoveryAllSteps] = useState(false);
  const [showDiscoveryWhy, setShowDiscoveryWhy] = useState(false);
  const [discoveryAskOpen, setDiscoveryAskOpen] = useState(false);
  const [discoveryQuestion, setDiscoveryQuestion] = useState('');
  const [discoveryCoachBusy, setDiscoveryCoachBusy] = useState(false);
  const [discoveryCoachTurns, setDiscoveryCoachTurns] = useState<Array<{
    question: string; answer: string; resourceSearch?: string;
  }>>([]);
  const [showFullPath, setShowFullPath] = useState(false);
  // Detailed Move/Coach/Schedule controls remain available, but no longer
  // compete with the one-glance Path. Existing proposals stay visible.
  const [showMoveDetails, setShowMoveDetails] = useState(false);
  const [showProgressHistory, setShowProgressHistory] = useState(false);
  const [pathSessions, setPathSessions] = useState<LivingPathActivity[]>([]);
  const [pathProgress, setPathProgress] = useState<Array<{
    id: string; entry_type: string; content: string; created_at: string | null; milestone_id: string | null; action_id?: string | null;
    metadata?: {source?:string;elapsed_seconds?:number;distance_km?:number}|null;
  }>>([]);
  const [timerRunning, setTimerRunning] = useState(false);
  const [moveStarted, setMoveStarted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
const [showCoachInput, setShowCoachInput] = useState(false);
  const [showReminderMenu, setShowReminderMenu] = useState(false);
  const [showScheduleBuilder, setShowScheduleBuilder] = useState(false);
  const [editingDayTimes, setEditingDayTimes] = useState<DayTime[]>([]);
  const [activeReminderDay, setActiveReminderDay] = useState<number | null>(null);
  const [savingReminder, setSavingReminder] = useState(false);
  const [pendingTime, setPendingTime] = useState<Date>(defaultTimePickerDate);
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [savedSchedule, setSavedSchedule] = useState<SavedGoalSchedule | null>(null);
  const [autoRoutine, setAutoRoutine] = useState(false);
  const [changingAutoRoutine, setChangingAutoRoutine] = useState(false);
  const [legacyScheduleUntracked, setLegacyScheduleUntracked] = useState(false);
  useEffect(() => {
    if (!goalId) return;
    let alive = true;
    setDiscoveryContext(null);
    setDiscoveryCoachTurns([]);
    setShowDiscoveryAllSteps(false);
    const loadDiscoveryContext = async () => {
      // Load private local copy immediately; Supabase events provide a
      // cross-device copy if available. No third-party services or Circle reads.
      try {
        const cached = await AsyncStorage.getItem(discoveryGoalContextKey(goalId));
        if (alive && cached) {
          const context = normalizeDiscoveryGoalContext(JSON.parse(cached));
          if (context) setDiscoveryContext(context);
        }
      } catch (error) { console.warn('Private Discovery cache unavailable:', error); }
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !alive) return;
        const { data, error } = await supabase.from('events')
          .select('metadata').eq('object_id', goalId).eq('user_id', user.id)
          .eq('event_type', 'goal_created').order('created_at', { ascending: false }).limit(5);
        if (error) return;
        const entry = (data ?? []).find((row: any) => row.metadata?.source === 'discovery');
        const context = normalizeDiscoveryGoalContext(entry?.metadata?.discovery_context);
        if (context && alive) {
          setDiscoveryContext(context);
          void AsyncStorage.setItem(discoveryGoalContextKey(goalId), JSON.stringify(context)).catch(() => {});
        }
      } catch (error) { console.warn('Private Discovery Journey unavailable:', error); }
    };
    void loadDiscoveryContext();
    return () => { alive = false; };
  }, [goalId]);

  const openDiscoverySearch = async (asImages = false) => {
    const phrase = discoveryContext?.experience.resourceSearch?.trim();
    if (!phrase) return;
    const url = asImages
      ? `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(phrase)}`
      : `https://www.youtube.com/results?search_query=${encodeURIComponent(phrase)}`;
    try { await Linking.openURL(url); }
    catch { Alert.alert('Could not open search', 'Try again later. These links open search results, not verified tutorials.'); }
  };

  const askDiscoveryCoachFromPath = async () => {
    const question = discoveryQuestion.trim();
    if (!discoveryContext || !question || discoveryCoachBusy) return;
    setDiscoveryCoachBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('goal-coach', {
        body: {
          mode: 'discovery-followup',
          title: discoveryContext.title, idea: discoveryContext.idea,
          category: discoveryContext.category,
          question: question.slice(0, 700),
          experience: discoveryContext.experience,
          history: discoveryCoachTurns.slice(-5).map(({ question, answer }) => ({ question, answer })),
        },
      });
      if (error || data?.error || typeof data?.reply?.answer !== 'string' || !data.reply.answer.trim()) {
        throw new Error(data?.error || error?.message || 'Coach could not answer.');
      }
      setDiscoveryCoachTurns(turns => [...turns, {
        question,
        answer: String(data.reply.answer).slice(0, 2000),
        resourceSearch: typeof data.reply.resourceSearch === 'string' ? data.reply.resourceSearch.slice(0, 220) : '',
      }].slice(-8));
      setDiscoveryQuestion('');
    } catch (error: any) {
      Alert.alert('Coach unavailable', error?.message || 'Your Current Move is safe. Try again.');
    } finally { setDiscoveryCoachBusy(false); }
  };

  // Older goals are opt-in, never silently switched to automatic progression.
  useEffect(() => {
    if (!goalId) return;
    let cancelled = false;
    const loadPreference = async () => {
      try {
        const local = await AsyncStorage.getItem(`goaldin-auto-prepare-${goalId}`);
        const { data } = await supabase.from('events')
          .select('event_type,metadata').eq('object_id', goalId)
          .in('event_type', ['goal_created','goal_preparation_preference_updated'])
          .order('created_at', { ascending: false }).limit(3);
        const latest = (data ?? [])[0];
        const cloudChoice = latest?.event_type === 'goal_created'
          ? latest.metadata?.when_context?.auto_prepare_routine
          : latest?.metadata?.enabled;
        const enabled = typeof cloudChoice === 'boolean' ? cloudChoice : local === 'true';
        if (!cancelled) setAutoRoutine(enabled);
      } catch (error) { console.warn('Could not read Coach readiness preference:', error); }
    };
    void loadPreference();
    return () => { cancelled = true; };
  }, [goalId]);
  const changeAutoRoutine = async () => {
    if (!goalId || changingAutoRoutine) return;
    const enabled = !autoRoutine;
    setChangingAutoRoutine(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in first.');
      const { error } = await supabase.from('events').insert({
        user_id: user.id, object_id: goalId,
        event_type: 'goal_preparation_preference_updated',
        metadata: { enabled },
      });
      if (error) throw error;
      await AsyncStorage.setItem(`goaldin-auto-prepare-${goalId}`, String(enabled));
      setAutoRoutine(enabled);
      if (enabled) {
        void ensureNextMoveReady(goalId).then((result) => {
          if (result.state === 'prepared') setRefreshKey((n) => n + 1);
        }).catch((error) => console.warn('Could not prepare enabled Next Move:', error));
      }
    } catch (error: any) {
      Alert.alert('Could not change Coach setting', error?.message ?? 'Try again.');
    } finally { setChangingAutoRoutine(false); }
  };
  const [showScheduleSavedModal, setShowScheduleSavedModal] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [showGoalCardChecklist, setShowGoalCardChecklist] = useState(false);
  const [showGoalCardCoachOptions, setShowGoalCardCoachOptions] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState('10');
  const [showMilestoneConfirmed, setShowMilestoneConfirmed] = useState(false);
  // Shown only after an actual, user-confirmed milestone.
  const [confirmedMilestoneTitle, setConfirmedMilestoneTitle] = useState('');
  const [reviewDeferredMilestoneId, setReviewDeferredMilestoneId] = useState<string | null>(null);
  const [coachMessage, setCoachMessage] = useState<string | null>(null);
  const [coachThinking, setCoachThinking] = useState(false);
  const [adaptedMove, setAdaptedMove] = useState<{
  title: string;
  minutes: number;
  steps: string[];
} | null>(null);
const [adaptedCompletedSteps, setAdaptedCompletedSteps] = useState<number[]>([]);
  const [showObstacleMenu, setShowObstacleMenu] = useState(false);
  const [showChangedMenu, setShowChangedMenu] = useState(false);
  const [showPriorityMenu, setShowPriorityMenu] = useState(false);
  const [showMoveCheckMenu, setShowMoveCheckMenu] = useState(false);
  const [showBetterMoveMenu, setShowBetterMoveMenu] = useState(false);
  const [coachInput, setCoachInput] = useState('');
  const [adaptationCompleted, setAdaptationCompleted] = useState(false);
  // Coach suggestions are drafts until the user explicitly approves them.
  const [continuationDraft, setContinuationDraft] = useState<NewMoveDraft | null>(null);
  const [continuationNote, setContinuationNote] = useState('');
  const [continuationDraftMessage, setContinuationDraftMessage] = useState('');
  const [continuationLoading, setContinuationLoading] = useState(false);
  const [continuationSaving, setContinuationSaving] = useState(false);
  const continuationSaveLock = useRef(false);
  const [continuationError, setContinuationError] = useState<string | null>(null);
  // When every milestone is confirmed but the GOAL is still active, propose
  // new milestones instead of leaving the user at a dead end.
  const [pathDraft, setPathDraft] = useState<NewMilestoneDraft[] | null>(null);
  const [pathSummary, setPathSummary] = useState('');
  const [draftCoachNote, setDraftCoachNote] = useState<{ index: number; text: string } | null>(null);
  const [pathScheduleAdvice, setPathScheduleAdvice] = useState<CoachScheduleAdvice | null>(null);
  const [pathSources, setPathSources] = useState<CoachEvidence[]>([]);
  const [showEvidence, setShowEvidence] = useState(false);
  const [showScheduleReason, setShowScheduleReason] = useState(false);
  const [showPathSummary, setShowPathSummary] = useState(false);
  const [showPathContext, setShowPathContext] = useState(false);
  // When a saved health-related blocker may change the next action, the Coach
  // asks one useful question instead of treating old notes as a permanent fact.
  const [readinessPromptVisible, setReadinessPromptVisible] = useState(false);
  const [kneeReadiness, setKneeReadiness] = useState<'still' | 'better' | 'unsure' | null>(null);
  // User-initiated sharing. No private WHY, notes, schedule, health data or
  // recipients are exposed without an explicit choice.
  const [showJourneyShare, setShowJourneyShare] = useState(false);
  const [shareGoalName, setShareGoalName] = useState(false);
  const [shareJourneyProgress, setShareJourneyProgress] = useState(false);
  const [allowPublicResearch, setAllowPublicResearch] = useState(false);
  const [selectedPathPhases, setSelectedPathPhases] = useState<number[]>([]);
  const [expandedPathPhase, setExpandedPathPhase] = useState<number | null>(0);
  const [pathPreference, setPathPreference] = useState('');
  // A user asking for a push NOW is not asking to regenerate an entire Path.
  const [showQuickPanel, setShowQuickPanel] = useState(false);
  const [quickMinutes, setQuickMinutes] = useState('5');
  const [quickRequest, setQuickRequest] = useState('I have time now and want one useful action toward my goal.');
  const [quickDraft, setQuickDraft] = useState<NewMilestoneDraft | null>(null);
  const [quickCoachNote, setQuickCoachNote] = useState('');
  const [quickTotalMinutes, setQuickTotalMinutes] = useState<number | null>(null);
  const [quickThinking, setQuickThinking] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  const [pathThinking, setPathThinking] = useState(false);
  const [pathSaving, setPathSaving] = useState(false);
  const [outcomeSaving, setOutcomeSaving] = useState(false);
  // A finished goal remains achieved. Any extra finish result is recorded only
  // after the person explicitly enters and saves it; no timer/HR data invented.
  const [outcomeResultOpen, setOutcomeResultOpen] = useState(false);
  const [outcomeResultDraft, setOutcomeResultDraft] = useState('');
  const [outcomeResultSaving, setOutcomeResultSaving] = useState(false);
  const [pathError, setPathError] = useState<string | null>(null);
  const pathSaveLock = useRef(false);
  const [savingAdjustedMove, setSavingAdjustedMove] = useState(false);
  const submitCoachInput = async () => {
  const response = coachInput.trim();
  if (!response || coachThinking) return;

  setCoachThinking(true);

  try {
    let workspaceProgress: any[] = [];

if (workspaceMilestone?.id) {
  const { data: progressData, error: progressError } = await supabase
    .from('progress_entries')
    .select('entry_type, content, created_at')
    .eq('milestone_id', workspaceMilestone.id)
    .order('created_at', { ascending: true })
    .limit(20);

  if (progressError) {
    console.error(
      'Could not load workspace progress for coach:',
      progressError
    );
  } else {
    workspaceProgress = progressData ?? [];
  }
}
    const aiResponse = await getGoalCoachResponse({
      goalId: goalId,
      goalTitle: goal?.title ?? '',
      nextMoveTitle: displayedMoveTitle ?? '',
      nextMoveMinutes: displayedMoveMinutes ?? null,
      nextMoveSteps: displayedMoveSteps,
completedSteps: Array.isArray(nextPending?.completed_steps)
  ? nextPending.completed_steps
  : [],
      milestones: milestones.map((m) => m.title),
      progressEntries: workspaceProgress ?? [],
      userMessage: response,
    });

    if (!aiResponse) {
      setCoachMessage(
        "I couldn't reach the coach right now. Your progress is still saved."
      );
      return;
    }
if (aiResponse.recordedProgress && workspaceMilestone?.id) {
  const {
  data: { user },
} = await supabase.auth.getUser();
if (
  aiResponse.need &&
  !aiResponse.recordedProgress &&
  workspaceMilestone?.id
) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { error: needError } = await supabase
      .from('progress_entries')
      .insert({
        user_id: user.id,
        goal_id: goal?.id,
        milestone_id: workspaceMilestone.id,
        action_id: nextPending?.id ?? null,
        entry_type: 'note',
        content: aiResponse.need.title,
        metadata: {
          need: aiResponse.need,
        },
      });

    if (needError) {
      console.error('Could not record need:', needError);
    } else {
      console.log('NEED RECORDED:', aiResponse.need);
    }
  }
}
if (!user) {
  console.error('Could not record progress: no authenticated user');
  return;
}
  const { error: recordError } = await supabase
    .from('progress_entries')
    .insert({
  user_id: user.id,
  goal_id: goal?.id,
  milestone_id: workspaceMilestone.id,
  action_id: nextPending?.id ?? null,
  entry_type: aiResponse.recordedProgress.entryType,
  content: aiResponse.recordedProgress.content,
  metadata: aiResponse.need
  ? {
      need: aiResponse.need,
    }
  : {},
});

  if (recordError) {
    console.error('Could not record progress:', recordError);
  } else {
    console.log(
      'PROGRESS RECORDED:',
      aiResponse.recordedProgress
    );
    setRefreshKey((n) => n + 1); // Refresh real saved Path Stones.
  }
}
if (aiResponse.suggestedCompletedSteps?.length) {
  const validSuggestions = aiResponse.suggestedCompletedSteps.filter(
    (step: string) =>
      displayedMoveSteps.includes(step) &&
      !nextPending?.completed_steps?.includes(step)
  );

  setSuggestedCompletedSteps(validSuggestions);
} else {
  setSuggestedCompletedSteps([]);
}
   if (aiResponse.proposedMove) {
  const completedSteps = Array.isArray(nextPending?.completed_steps)
  ? nextPending.completed_steps
  : [];

const remainingSteps = aiResponse.proposedMove.steps ?? [];

const updatedMove = {
  ...aiResponse.proposedMove,
minutes: 0,
  steps: [
    ...completedSteps,
    ...remainingSteps.filter(
      (step: string) => !completedSteps.includes(step)
    ),
  ],
};

  setAdaptedMove(updatedMove);
  // Do NOT update Supabase here. Show the draft and obtain approval first.
}

    setCoachMessage(aiResponse.message);
    // Clean up Course Correction after a successful coach response
    setCoachInput('');
    setShowChangedMenu(false);
  } catch (error) {
    console.error('GOAL COACH ERROR:', error);
    setCoachMessage("I couldn't reach the coach right now. Try again.");
  } finally {
    setCoachThinking(false);
  }
};
  const [coachListening, setCoachListening] = useState(false);

useSpeechRecognitionEvent('start', () => {
  setCoachListening(true);
});

useSpeechRecognitionEvent('end', () => {
  setCoachListening(false);
});

useSpeechRecognitionEvent('result', (event) => {
  const spokenText = event.results?.[0]?.transcript?.trim();

  if (!spokenText) return;

  setCoachInput((current) => {
    const existing = current.trim();

    return existing
      ? `${existing} ${spokenText}`
      : spokenText;
  });
});
const startCoachListening = async () => {
  const permission =
    await ExpoSpeechRecognitionModule.requestPermissionsAsync();

  if (!permission.granted) {
    Alert.alert(
      'Microphone permission needed',
      "Allow microphone access to tell GOAL'D IN what happened."
    );
    return;
  }

  ExpoSpeechRecognitionModule.start({
    lang: 'en-US',
    interimResults: true,
    continuous: false,
  });
};
  const deleteGoal = () => {
  if (!goalId) return;
 

  Alert.alert(
    'Delete Goal?',
    'This will permanently delete this goal and its moves. This cannot be undone.',
    [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!goalId) return;
          const { error } = await supabase
            .from('goals')
            .delete()
            .eq('id', goalId);

          if (error) {
            Alert.alert('Could not delete goal', error.message);
            return;
          }

          const cleanup = await cancelGoalReminders(goalId);
          if (cleanup.failed) console.warn('Goal deleted; some local reminders could not be cleared.');
          router.replace('/today' as any);
        },
      },
    ]
  );
};
const archiveGoal = async () => {
  if (!goalId) return;

  const { error } = await supabase
    .from('goals')
    .update({
  status: 'archived',
  archived_at: new Date().toISOString(),
})
    .eq('id', goalId);

  if (error) {
    Alert.alert('Could not archive achievement', error.message);
    return;
  }

  const cleanup = await cancelGoalReminders(goalId);
  if (cleanup.failed) Alert.alert('Achievement archived', 'Some reminders could not be cleared on this device. Please check notification settings.');
  router.replace('/today' as any);
};
const journeyShareText = () => {
  const lines = ["I'm making meaningful progress with GOAL'D IN."];
  if (shareGoalName && goal?.title) lines.push(`My goal: ${goal.title}`);
  if (shareJourneyProgress) {
    const confirmed = milestones.filter((m) => m.status === 'completed').length;
    lines.push(`${confirmed} milestone${confirmed === 1 ? '' : 's'} reached on my journey.`);
  }
  lines.push('Stay Ready. Stay GOAL’D IN.');
  return lines.join('\n');
};
const shareJourney = async () => {
  try {
    // Native share sheet opens only on this explicit press; user picks the
    // recipient. Circle sharing is NOT simulated or done in the background.
    await Share.share({ message: journeyShareText() });
  } catch (error) {
    Alert.alert('Unable to open sharing', 'Please try again.');
  }
};
const shareAchievement = async () => {
  try {
    await Share.share({
      message: `I just completed "${goal?.title ?? 'a goal'}". Stay Goal'D In.`,
    });
  } catch {
    Alert.alert('Could not share achievement');
  }
};
// A reached summit must remain a permanent achievement. Continuing from it
// always opens a NEW user-reviewed GOAL IT flow; never reactivate the old goal,
// clone stale training milestones, or create a new commitment behind the scenes.
const beginNextPath = () => {
  if (!goal || goal.status !== 'completed') return;
  router.push({
    pathname: '/goal-it',
    params: {
      buildFromGoal: goal.title,
      parentGoalId: goal.id,
    },
  } as any);
};

const keepGoalGoing = () => beginNextPath();
const renewGoal = () => beginNextPath();

// Optional finish/result note, e.g., an actual 5K time or what was achieved.
// This is not a simulated workout, inferred heart rate, or goal confirmation.
const saveOutcomeResult = async () => {
  const content = outcomeResultDraft.trim();
  if (!goal || !goalId || goal.status !== 'completed' || !content || outcomeResultSaving) return;
  setOutcomeResultSaving(true);
  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw authError ?? new Error('Sign in before saving your result.');
    const { error: recordError } = await supabase.from('progress_entries').insert({
      user_id: user.id,
      goal_id: goalId,
      milestone_id: null,
      action_id: null,
      entry_type: 'result',
      content: content.slice(0, 1200),
      metadata: { source: 'user_confirmed_finish_result', recorded_at: new Date().toISOString() },
    });
    if (recordError) throw recordError;
    setOutcomeResultDraft('');
    setOutcomeResultOpen(false);
    setRefreshKey(value => value + 1);
    Alert.alert('Result saved', 'Your entry is preserved with this achieved goal.');
  } catch (error: any) {
    Alert.alert('Result not saved', error?.message ?? 'Please try again. Your achieved goal is unchanged.');
  } finally {
    setOutcomeResultSaving(false);
  }
};

// Checklist task edits change only the pending Move, never achieved history.
// The user decides which suggestions apply; nothing is silently completed.
const saveChecklistItems = async (nextSteps: string[]) => {
  if (!nextPending || !goalId || !goal || goalComplete || checklistSaving) return false;
  if (!nextSteps.length) { Alert.alert('Keep one item', 'A checklist needs at least one action.'); return false; }
  const cleaned = nextSteps.map(item => item.trim()).filter(Boolean).slice(0, 30);
  if (cleaned.length !== nextSteps.length || new Set(cleaned.map(v => v.toLowerCase())).size !== cleaned.length) {
    Alert.alert('Check the list', 'Remove blank or duplicate items before saving.'); return false;
  }
  setAssistance(null);
  setChecklistSaving(true);
  try {
    const { data, error } = await supabase.from('actions').update({ steps: cleaned })
      .eq('id', nextPending.id).eq('goal_id', goalId).eq('user_id', goal.user_id).eq('status', 'pending')
      .select('id,steps').single();
    if (error || !data?.id) throw error ?? new Error('The checklist could not be confirmed saved.');
    setActions(current => current.map(action => action.id === nextPending.id ? { ...action, steps: cleaned } : action));
    return true;
  } catch (error: any) {
    Alert.alert('Checklist not saved', error?.message ?? 'Try again.');
    return false;
  } finally { setChecklistSaving(false); }
};

const toggleNextMoveStep = async (step: string) => {
  if (!nextPending || goalComplete || checklistSaving || completingSimpleMove) return;
  setChecklistSaving(true);

  const completedSteps = Array.isArray(nextPending.completed_steps)
    ? nextPending.completed_steps
    : [];

  const isCompleted = completedSteps.includes(step);

  const updatedSteps = isCompleted
    ? completedSteps.filter((item: string) => item !== step)
    : [...completedSteps, step];

  const { data, error } = await supabase
    .from('actions')
    .update({
      completed_steps: updatedSteps,
    })
    .eq('id', nextPending.id)
    .eq('goal_id', nextPending.goal_id)
    .eq('user_id', nextPending.user_id)
    .select('id,completed_steps').single();

  setChecklistSaving(false);
  if (error || !data?.id) {
    Alert.alert('Could not update step', error?.message ?? 'The save was not confirmed. Please try again.');
    return;
  }

  setAssistance(null);
  setActions((current) =>
    current.map((action) =>
      action.id === nextPending.id
        ? {
            ...action,
            completed_steps: updatedSteps,
          }
        : action
    )
  );
};

// User-selected context. Read-only assistance: never silently tick an item or
// share its text with anyone in Circle. The recipient is selected separately.
const askCoachAboutItem = async (item: string) => {
  if (!goal || !goalId || !nextPending || goalComplete || assistingItem) return;
  setAssistance(null);
  setAssistanceError(null);
  setAssistingItem(item);
  try {
    const result = await getMoveAssistance({
      goalId, goalTitle: goal.title, moveTitle: nextPending.title,
      item, completedItems: Array.isArray(nextPending.completed_steps) ? nextPending.completed_steps : [],
    });
    if (!result) { setAssistanceError({ item, message: 'Coach is unavailable right now. Your checklist has not changed.' }); return; }
    setAssistance({ item, result });
  } catch {
    setAssistanceError({ item, message: 'Could not load help. Your progress and privacy settings are unchanged.' });
  } finally { setAssistingItem(null); }
};

const completeMove = async (actionId: string) => {
  if (!nextPending || !goalId || actionId !== nextPending.id || completingSimpleMove || checklistSaving) return;
  setCompletingSimpleMove(true);
  try {
    const { data, error: actionError } = await supabase
      .from('actions')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', actionId)
      .eq('goal_id', goalId)
      .eq('user_id', nextPending.user_id)
      .eq('status', 'pending')
      .select('id').single();
    if (actionError || !data?.id) throw actionError ?? new Error('This Move could not be confirmed.');
  } catch (err: any) {
    Alert.alert('Could not finish Move', err?.message ?? 'Please try again.');
    setCompletingSimpleMove(false);
    return;
  }
  setCompletingSimpleMove(false);

  const remainingPending = actions.filter(
  (action) =>
    action.id !== actionId &&
    action.milestone_id === nextPending?.milestone_id &&
    action.status === 'pending'
);

 
const completedMove = actions.find((action) => action.id === actionId);
const upcomingMove = remainingPending[0];

if (upcomingMove) {
  setActions((current) =>
  current.map((action) =>
    action.id === actionId
      ? { ...action, status: 'completed' as const }
      : action
  )
);
  setCoachMessage(
    confirmedMoveAcknowledgement({ goalTitle: goal?.title ?? '', pathStyle: journeyStyle,
      moveTitle: completedMove?.title ?? 'Current Move', upcomingTitle: upcomingMove.title })
  );
} else if (goalId) {  setActions((current) =>
    current.map((action) =>
      action.id === actionId
        ? { ...action, status: 'completed' as const }
        : action
    )
  );

  setCoachMessage(
    confirmedMoveAcknowledgement({ goalTitle: goal?.title ?? '', pathStyle: journeyStyle,
      moveTitle: completedMove?.title ?? 'Current Move', autoPrepare: autoRoutine })
  );
  // A simple finite checklist does not need an automatic replacement task.
  // The owner may review the real outcome or explicitly ask Coach for help.
  if (journeyStyle === 'checklist') return;
  // Non-blocking: the user is free to leave. This never marks the milestone achieved.
  void ensureNextMoveReady(goalId).then((result) => {
    if (result.state === 'prepared' || result.state === 'ready') setRefreshKey((n) => n + 1);
    else if (result.state === 'review_milestone') setCoachMessage('Your progress may meet this milestone. Review and confirm it when ready.');
    else if (result.state === 'needs_review') setCoachMessage('Next Move complete. Your next action needs a quick review in YOUR PATH.');
  }).catch((error) => console.warn('Could not prepare future Next Move:', error));

  return;
}
};

  // The Next Move can be complete while its milestone and goal stay active.
  // Propose a new move in the same milestone; NEVER create it without consent.
  const askCoachForContinuation = async (ownDraft?: NewMoveDraft) => {
    const activeMilestone = milestones.find((m) => m.status === 'active');
    if (!goalId || !goal || goal.status === 'completed' || !activeMilestone ||
        actions.some((a) => a.status === 'pending' && a.milestone_id === activeMilestone.id) || continuationLoading) return;

    setContinuationLoading(true);
    setContinuationError(null);
    if (!ownDraft) { setContinuationDraft(null); setContinuationDraftMessage(''); }
    try {
      const { data: previousProgress, error: progressError } = await supabase
        .from('progress_entries')
        .select('entry_type, content, created_at')
        .eq('milestone_id', activeMilestone.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (progressError) throw progressError;

      const completedMoves = actions
        .filter((a) => a.milestone_id === activeMilestone.id && a.status === 'completed')
        .sort((a, b) => Number((a as any).position ?? 0) - Number((b as any).position ?? 0));
      const latestMove = completedMoves[completedMoves.length - 1];
      const scheduleText = savedSchedule?.dayTimes
        .map((item) => `${WEEKDAY_NAMES[item.day - 1]} ${item.times.map(clockLabel).join(', ')}`)
        .join('; ') || 'No recurring schedule on this device';

      const userMessage = [
        'CONTINUE AN UNFINISHED MILESTONE; DO NOT CLOSE IT OR THE GOAL.',
        `Current goal: ${goal.title}`,
        `Current, unachieved milestone: ${activeMilestone.title}`,
        `Milestone explanation: ${activeMilestone.description ?? ''}`,
        `Most recent completed Next Move: ${latestMove?.title ?? 'none'}`,
        `Prior completed Next Moves: ${completedMoves.map((a) => a.title).join('; ') || 'none'}`,
        `Chosen recurring practice schedule: ${scheduleText}`,
        `Goal type: ${goal.is_practice ? 'ongoing practice' : 'finite outcome'}`,
        'Recognize the specific completed action as a Path Stone. A planning action is not evidence of a finished run or achieved milestone.',
        'Keep the praise proportionate to real evidence and the person’s experience. Do not promise shirts or prizes.',
        'Suggest ONE NEW, concrete Current Move to make continued progress in THIS milestone.',
        'Return proposedMove as an object with title, minutes (null is fine), and 1-4 actionable steps.',
        'Do not repeat a completed move, change the schedule, mark completion, or insert a new action.',
        'Consider the recent progress_entries, especially blockers. Never encourage exercising through pain; for injury concerns prioritize recovery and appropriate professional assessment instead of additional running.',
        continuationNote.trim() ? `Additional user preference: ${continuationNote.trim()}` : '',
      ].filter(Boolean).join('\n');

      // Continuation needs a dedicated mode. Routine coaching intentionally
      // returns proposedMove:null for a move that was just completed.
      const { data: response, error: continuationError } = await supabase.functions.invoke('goal-coach', {
        body: {
          mode: 'continue-milestone', goalId, goalTitle: goal.title,
          goalKind: goal.is_practice ? 'ongoing' : 'finite',
          draftKind: ownDraft ? 'move' : null,
          userDirection: ownDraft ? [ownDraft.title, ...ownDraft.steps, continuationNote.trim()].filter(Boolean).join('\n') : continuationNote.trim(),
          currentMilestone: activeMilestone.title,
          milestoneDescription: activeMilestone.description ?? '',
          completedMoves: completedMoves.map((move) => move.title),
          scheduleSummary: scheduleText,
          progressEntries: previousProgress ?? [],
          userMessage,
        },
      });
      if (continuationError || response?.error) {
        throw continuationError ?? new Error(String(response.error));
      }
      if (response?.milestoneReached === true) {
        setCoachMessage(response.message ?? 'You may have reached this milestone. Review and confirm it when ready.');
        setContinuationError('The Coach sees evidence that this milestone may have been reached. Review it instead of adding another task.');
        return;
      }
      const suggestion = response?.proposedMove;
      const title = typeof suggestion?.title === 'string' ? suggestion.title.trim() : '';
      const steps = Array.isArray(suggestion?.steps)
        ? suggestion.steps.filter((step: unknown): step is string => typeof step === 'string')
            .map((step: string) => step.trim()).filter(Boolean).slice(0, 5)
        : [];
      if (!title) {
        setContinuationError(response?.message
          ? `${response.message} You can write your own Next Move below.`
          : 'The Coach did not return a usable Next Move. You can write your own below.');
        return;
      }
      // Reject a simple repeat of the last completed action.
      if (completedMoves.some((move) => String(move.title).trim().toLowerCase() === (ownDraft?.title.trim() || title).toLowerCase())) {
        setContinuationError('The Coach repeated an earlier move. Add guidance and try again, or write your own.');
        return;
      }
      setContinuationDraft({ title: ownDraft?.title.trim() || title, steps, minutes: null });
      setContinuationDraftMessage(response?.message ?? 'Review the suggested Current Move before saving it.');
      setCoachMessage(response?.message ?? 'Review the suggested Next Move before saving it.');
    } catch (err) {
      console.error('Could not suggest next move:', err);
      setContinuationError('The Coach could not suggest a Next Move right now. You can still create one yourself.');
    } finally {
      setContinuationLoading(false);
    }
  };

  const saveContinuation = async () => {
    const activeMilestone = milestones.find((m) => m.status === 'active');
    const title = continuationDraft?.title.trim() ?? '';
    if (!goalId || !goal || goal.status === 'completed' || !activeMilestone || !title ||
        continuationLoading || continuationSaveLock.current) return;
    continuationSaveLock.current = true;
    setContinuationSaving(true);
    setContinuationError(null);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw authError ?? new Error('Sign in before saving.');

      // Check the database, not just local state, to avoid duplicate pending moves.
      const { data: existing, error: checkError } = await supabase
        .from('actions').select('id')
        .eq('goal_id', goalId).eq('milestone_id', activeMilestone.id)
        .eq('status', 'pending').limit(1);
      if (checkError) throw checkError;
      if ((existing?.length ?? 0) > 0) {
        setContinuationDraft(null);
        setRefreshKey((n) => n + 1);
        Alert.alert('Next Move already exists', 'The latest Next Move has been loaded instead.');
        return;
      }

      const position = Math.max(-1, ...actions.map((a) => Number((a as any).position ?? -1))) + 1;
      const { data: inserted, error: insertError } = await supabase
        .from('actions')
        .insert({
          user_id: user.id,
          goal_id: goalId,
          milestone_id: activeMilestone.id,
          title,
          steps: continuationDraft?.steps.filter(Boolean) ?? [],
          completed_steps: [],
          estimated_minutes: null,
          status: 'pending',
          type: 'task',
          position,
        }).select('*').single();
      if (insertError || !inserted) throw insertError ?? new Error('Could not save Next Move.');

      setActions((current) => [...current, inserted as Action]);
      setContinuationDraft(null);
      setContinuationNote('');
      setCoachMessage('Your approved Next Move is saved. Your milestone is still in progress.');
      setRefreshKey((n) => n + 1);
    } catch (err: any) {
      console.error('Could not save approved Next Move:', err);
      setContinuationError(err?.message ?? 'Could not save Next Move.');
    } finally {
      continuationSaveLock.current = false;
      setContinuationSaving(false);
    }
  };

  // Called from the Goal Card or from the "Continue My Path" confirmation.
  // Always check the database because state may still be refreshing after confirmation.
  const suggestNextMilestones = async () => {
    if (!goal || !goalId || goal.status === 'completed' || pathThinking || pathSaving) return;
    setPathThinking(true);
    setPathError(null);
    setPathDraft(null);
    try {
      const { data: liveMilestones, error: milestonesError } = await supabase
        .from('milestones').select('id,title,description,position,status')
        .eq('goal_id', goalId).order('position', { ascending: true });
      if (milestonesError) throw milestonesError;
      const history = liveMilestones ?? [];
      if (history.some((m) => m.status !== 'completed')) {
        setPathError('Your Path already has a current or upcoming milestone. Open that milestone to continue.');
        setRefreshKey((value) => value + 1);
        return;
      }
      const { data: recentProgress, error: progressError } = await supabase
        .from('progress_entries').select('entry_type,content,created_at')
        .eq('goal_id', goalId).order('created_at', { ascending: false }).limit(30);
      if (progressError) throw progressError;

      // One context question when a recorded knee concern could change the
      // safety of the next action. A historical note isn't a diagnosis or a
      // permanent restriction. The user decides what is true now.
      const lastKneeEntry = (recentProgress ?? []).find((entry) =>
        /\b(knee|knees)\b/i.test(String(entry.content ?? '')));
      if (!goal.is_practice && lastKneeEntry && !kneeReadiness &&
          !/\b(knee (?:is|feels) (?:fine|better)|pain (?:has )?(?:resolved|gone)|no longer hurts)\b/i.test(pathPreference)) {
        setReadinessPromptVisible(true);
        return;
      }
      setReadinessPromptVisible(false);

      const scheduleSummary = savedSchedule?.dayTimes
        .map((entry) => `${WEEKDAY_NAMES[entry.day - 1]} at ${entry.times.map(clockLabel).join(', ')}`)
        .join('; ') || 'No confirmed schedule on this device; ask before assigning dates or times.';
      const latest = history[history.length - 1];
      const ongoing = goal.is_practice === true;
      const userMessage = ongoing
        ? [
            'The previous occurrence of this ONGOING PRACTICE is complete, but the practice has no finish line.',
            'Propose useful preparation and action for only the NEXT occurrence, not months of repetitive milestones.',
            'For example, a weekly Friday date could start by confirming plans; optional reminders, invitations and reservations require separate approval.',
            'Give one meaningful next cycle; never assume other people agreed or notifications were sent.',
          ].join(' ')
        : [
            'The last planned milestone was confirmed, but the original FINITE GOAL is NOT verified achieved.',
            `Last confirmed milestone: ${latest?.title ?? 'none'}.`,
            'Propose 2-4 NEW future milestones with distinct, actionable Next Moves to continue toward the actual goal outcome.',
            'Do not repeat completed milestones or treat a single training day as completing a long-term goal.',
            'If running pain or another blocker was recorded, do not assume it resolved: prioritize reassessment or appropriate professional care before further painful activity.',
            'A goal outcome requires separate confirmation, never automatic completion.',
          ].join(' ');
      const plan = await getGoalProgramProposal({
        goalId: goalId,
        goalTitle: goal.title,
        goalKind: ongoing ? 'ongoing' : 'finite',
        currentMilestone: latest?.title,
        existingMilestones: history.map((m) => m.title),
        scheduleSummary,
        researchOptIn: allowPublicResearch,
        kneeReadiness: kneeReadiness ?? undefined,
        progressEntries: (recentProgress ?? []).map((entry) => ({
          entry_type: String(entry.entry_type ?? 'note'),
          content: String(entry.content ?? ''),
          created_at: entry.created_at,
        })),
        userMessage: [
          userMessage,
          kneeReadiness === 'still' ? 'CURRENT USER UPDATE: My knee still bothers me. Do not schedule running. Propose a useful assessment/decision next action, and later phases only as conditional future possibilities.' :
            kneeReadiness === 'better' ? 'CURRENT USER UPDATE: My knee is feeling better. This does not establish medical clearance. Suggest one practical readiness decision and appropriately cautious progression, rather than assume I can safely run.' :
            kneeReadiness === 'unsure' ? 'CURRENT USER UPDATE: I am unsure how my knee is doing. Offer one safe clarification/assessment step before any running and preserve future goal direction.' : '',
          pathPreference.trim(),
        ].filter(Boolean).join('\n'),
      });
      if (!plan) {
        setPathError('The Coach could not build a usable continuation. Try again or write your own milestone.');
        return;
      }
      const usedTitles = new Set(history.map((m) => String(m.title).trim().toLowerCase()));
      const phases: NewMilestoneDraft[] = plan.phases
        .filter((phase) => ongoing || !usedTitles.has(phase.title.trim().toLowerCase()))
        .map((phase) => ({
          title: phase.title.trim(),
          description: phase.description?.trim() ?? '',
          moves: phase.moves.map((move) => ({
            title: move.title.trim(),
            steps: move.steps.filter((step) => typeof step === 'string').map((step) => step.trim()).filter(Boolean),
            minutes: typeof move.minutes === 'number' && move.minutes > 0 ? move.minutes : null,
          })),
        }));
      // A practice gets the next meaningful occurrence, rather than endlessly
      // appending multiple repeat cycles in advance.
      const nextPhases = ongoing ? phases.slice(0, 1) : phases;
      if (!nextPhases.length) {
        setPathError('The Coach repeated completed milestones. Adjust your request or write your own next milestone.');
        return;
      }
      setPathSummary(plan.summary);
      setPathScheduleAdvice(plan.scheduleAdvice ?? null);
      setPathSources(plan.sources ?? []);
      setShowEvidence(false);
      setPathDraft(nextPhases);
      setSelectedPathPhases(nextPhases.map((_, index) => index));
      setExpandedPathPhase(null); // See the whole Journey first, not a wall of input fields.
      setShowPathSummary(false);
      setShowScheduleReason(false);
      setShowPathContext(false);
    } catch (err) {
      console.error('Could not suggest next milestones:', err);
      setPathError('Could not reach the Coach. Your completed milestones are safe; you can still write your own.');
    } finally {
      setPathThinking(false);
    }
  };

  const suggestSomethingNow = async () => {
    if (!goal || !goalId || quickThinking) return;
    const chosenMinutes = Number(quickMinutes);
    if (!Number.isInteger(chosenMinutes) || chosenMinutes < 1 || chosenMinutes > 180) {
      setQuickError('Choose a duration between 1 and 180 minutes.');
      return;
    }
    setQuickThinking(true);
    setQuickError(null);
    setQuickDraft(null);
    try {
      const { data: entries, error: progressError } = await supabase
        .from('progress_entries')
        .select('entry_type,content,created_at')
        .eq('goal_id', goalId)
        .order('created_at', { ascending: false })
        .limit(15);
      if (progressError) throw progressError;
      const result = await getQuickMoveProposal({
        goalId: goalId,
        goalTitle: goal.title,
        userMessage: quickRequest.trim() || 'I have time now for one useful action.',
        activityMinutes: chosenMinutes,
        kneeReadiness: kneeReadiness ?? undefined,
        lastMilestone: [...milestones].filter((m) => m.status === 'completed').slice(-1)[0]?.title ?? '',
        previousActions: actions.filter((a) => a.status === 'completed').slice(-8).map((a) => a.title),
        progressEntries: entries ?? [],
      });
      if (!result) {
        setQuickError('The Coach could not suggest a specific Next Move. Try again or use the full Path builder.');
        return;
      }
      setQuickDraft({
        title: result.milestoneTitle,
        description: result.milestonePurpose,
        moves: [result.move],
      });
      setQuickCoachNote(result.note);
      setQuickTotalMinutes(result.totalMinutes);
    } catch (error) {
      console.error('Could not suggest an immediate activity:', error);
      setQuickError('Could not reach the Coach. Your progress and schedule are unchanged.');
    } finally {
      setQuickThinking(false);
    }
  };

  const startManualMilestone = () => {
    setPathError(null);
    setPathSummary('Your own next milestone. Nothing is saved until you approve.');
    setDraftCoachNote(null);
    setPathScheduleAdvice(null);
    setPathSources([]);
    setPathDraft([{ title: '', description: '', moves: [{ title: '', steps: [], minutes: null }] }]);
    setSelectedPathPhases([0]);
    setExpandedPathPhase(0);
    setShowPathContext(false);
  };

  // Build a draft around the user's milestone instead of rebuilding the entire Path.
  const askCoachForMilestoneDraft = async (index: number) => {
    const phase = pathDraft?.[index];
    if (!phase?.title.trim() || !goal || !goalId || pathThinking || pathSaving) return;
    setPathThinking(true);
    setPathError(null);
    try {
      const {data: entries,error: progressError} = await supabase.from('progress_entries').select('entry_type,content,created_at').eq('goal_id',goalId).order('created_at',{ascending:false}).limit(15);
      if (progressError) throw progressError;
      const {data: response,error: coachError} = await supabase.functions.invoke('goal-coach', { body: {
        mode: 'continue-milestone', goalId, goalTitle: goal.title,
        goalKind: goal.is_practice ? 'ongoing' : 'finite', draftKind: 'milestone',
        currentMilestone: phase.title.trim(), milestoneDescription: phase.description.trim(),
        completedMoves: actions.filter(a=>a.status==='completed').slice(-12).map(a=>a.title), progressEntries: entries ?? [],
        userDirection: [phase.title, phase.description, ...phase.moves.flatMap(move => [move.title, ...move.steps]), pathPreference].filter(Boolean).join('\n'),
        userMessage: ['Develop this owner-written UNSAVED milestone and propose one useful first Move. Keep the milestone title and purpose. Do not mark any work complete or change the Path.', `Existing milestone titles: ${milestones.map(m=>m.title).join('; ')}`].join(' ')
      }});
      if (coachError || response?.error) throw coachError ?? new Error(String(response.error));
      const proposed = response?.proposedMove;
      const title = typeof proposed?.title === 'string' ? proposed.title.trim() : '';
      const steps = Array.isArray(proposed?.steps) ? proposed.steps.filter((value: unknown): value is string => typeof value === 'string' && !!value.trim()).slice(0,5) : [];
      if (!title || !steps.length || response?.milestoneReached) throw new Error('Coach did not return a usable draft. Your milestone is unchanged.');
      setPathDraft(current => current?.map((item, i) => i === index && item === phase ? {
        ...item, moves: [{title: item.moves[0]?.title.trim() || title, steps, minutes: null}, ...item.moves.slice(1)]
      } : item) ?? null);
      setPathSummary(typeof response.message === 'string' ? response.message : 'Review the suggested first Move. Nothing is saved yet.');
      setShowPathSummary(true);
      setDraftCoachNote({ index, text: typeof response.message === 'string' ? response.message : 'Review the suggested first Move. Nothing is saved yet.' });
    } catch (err: any) { setPathError(err?.message || 'Coach is unavailable. Your milestone draft is unchanged.'); }
    finally { setPathThinking(false); }
  };

  const editPathPhase = (index: number, updater: (phase: NewMilestoneDraft) => NewMilestoneDraft) => {
    setPathDraft((current) => current?.map((phase, i) => i === index ? updater(phase) : phase) ?? null);
  };

  const saveNewMilestones = async (options?: { quickDraft?: NewMilestoneDraft; openWorkspace?: boolean }) => {
    const proposed = options?.quickDraft ? [options.quickDraft] : pathDraft;
    if (!goal || !goalId || !proposed || pathSaveLock.current || goal.status === 'completed') return;
    const chosen = proposed.filter((_, i) => !!options?.quickDraft || selectedPathPhases.includes(i))
      .map((phase) => ({
        title: phase.title.trim(),
        description: phase.description.trim(),
        moves: phase.moves.map((move) => ({
          title: move.title.trim(), steps: move.steps.map((step) => step.trim()).filter(Boolean),
          minutes: move.minutes,
        })),
      }));
    if (!chosen.length || chosen.some((phase) => !phase.title || !phase.moves.length ||
      phase.moves.some((move) => !move.title))) {
      setPathError('Choose at least one milestone, with a title and a real Next Move for each one.');
      return;
    }
    if (new Set(chosen.map((phase) => phase.title.toLowerCase())).size !== chosen.length) {
      setPathError('Give each new milestone a distinct title so the Path is easy to follow.');
      return;
    }
    pathSaveLock.current = true;
    setPathSaving(true);
    setPathError(null);
    let insertedIds: string[] = [];
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      const user = auth.user;
      if (authError || !user) throw authError ?? new Error('Sign in before saving.');
      const { data: currentGoal, error: goalError } = await supabase.from('goals')
        .select('status').eq('id', goalId).eq('user_id', user.id).single();
      if (goalError || !currentGoal || currentGoal.status !== 'active') {
        throw new Error('This goal is no longer active. Refresh it before continuing.');
      }
      // Server-side recheck: another device may have continued the Path.
      const { data: existing, error: existingError } = await supabase.from('milestones')
        .select('id,position,status,title').eq('goal_id', goalId).order('position', { ascending: true });
      if (existingError) throw existingError;
      if ((existing ?? []).some((m) => m.status !== 'completed')) {
        throw new Error('A new milestone already exists. Refresh your Path before adding another.');
      }
      const oldTitles = new Set((existing ?? []).map((m) => String(m.title).trim().toLowerCase()));
      if (!goal.is_practice && chosen.some((phase) => oldTitles.has(phase.title.toLowerCase()))) {
        throw new Error('A proposed milestone duplicates something you already completed. Rename it first.');
      }
      const firstPosition = Math.max(-1, ...(existing ?? []).map((m) => Number(m.position ?? -1))) + 1;
      const milestoneRows = chosen.map((phase, i) => ({
        user_id: user.id, goal_id: goalId, title: phase.title,
        description: phase.description || null, weight: 1,
        position: firstPosition + i, status: 'pending',
      }));
      const { data: inserted, error: insertError } = await supabase.from('milestones')
        .insert(milestoneRows).select('id,position');
      if (insertError || !inserted || inserted.length !== chosen.length) {
        throw insertError ?? new Error('Could not create the full Path.');
      }
      insertedIds = inserted.map((m) => m.id);
      const byPosition = new Map<number, string>(inserted.map((m): [number, string] => [Number(m.position), String(m.id)]));
      const { data: allActions, error: actionsError } = await supabase.from('actions')
        .select('position').eq('goal_id', goalId);
      if (actionsError) throw actionsError;
      let actionPosition = Math.max(-1, ...(allActions ?? []).map((a) => Number(a.position ?? -1))) + 1;
      const actionRows = chosen.flatMap((phase, i) => phase.moves.map((move) => ({
        user_id: user.id,
        goal_id: goalId,
        milestone_id: byPosition.get(firstPosition + i),
        title: move.title,
        steps: move.steps,
        completed_steps: [],
        // AI durations are not verified yet; Smart Tools will derive an
        // editable timer only when the step timing is unambiguous.
        estimated_minutes: null,
        status: 'pending', type: 'task', position: actionPosition++,
      })));
      if (actionRows.some((row) => !row.milestone_id)) throw new Error('Could not match new milestones to Next Moves.');
      const { error: actionInsertError } = await supabase.from('actions').insert(actionRows);
      if (actionInsertError) throw actionInsertError;
      // The next stage only becomes active after all its Next Moves are saved.
      const nextId = byPosition.get(firstPosition);
      const { data: activated, error: activateError } = await supabase.from('milestones')
        .update({status:'active'}).eq('id', nextId!).eq('status','pending')
        .select('id').maybeSingle();
      if (activateError || !activated) throw activateError ?? new Error('Could not activate the next milestone.');
      insertedIds = []; // Successfully saved; never roll back on optional history errors.
      const { error: historyError } = await supabase.from('events').insert({
        user_id: user.id, object_id: goalId, event_type: 'path_continued',
        metadata: { milestoneIds: inserted.map((m) => m.id), source: 'user_approved', ongoing: !!goal.is_practice },
      });
      if (historyError) console.warn('Path saved but continuation event could not be logged:', historyError.message);
      setPathDraft(null);
      setQuickDraft(null);
      setShowQuickPanel(false);
      setSelectedPathPhases([]);
      setPathPreference('');
      setCoachMessage(`Your approved Path is ready. ${chosen.length} milestone${chosen.length === 1 ? '' : 's'} added; completed work and existing reminders were preserved.`);
      setRefreshKey((value) => value + 1);
      if (options?.openWorkspace && nextId) {
        router.push(`/goal/milestone/${nextId}`);
      }
    } catch (err: any) {
      console.error('Could not save milestone continuation:', err);
      // Best-effort cleanup if action creation or activation failed. We never
      // touch prior milestones, actions, reminders or the user's progress.
      if (insertedIds.length) {
        const { error: removeActionsError } = await supabase.from('actions').delete().in('milestone_id', insertedIds);
        const { error: removeMilestonesError } = await supabase.from('milestones').delete().in('id', insertedIds);
        if (removeActionsError || removeMilestonesError) {
          setPathError('Save failed and cleanup was incomplete. Refresh the Path before retrying; do not approve it twice.');
        } else {
          setPathError(err?.message ?? 'The Path could not be saved. No existing progress was changed.');
        }
      } else {
        setPathError(err?.message ?? 'The Path could not be saved.');
      }
    } finally {
      pathSaveLock.current = false;
      setPathSaving(false);
    }
  };

  // The user's explicit confirmation owns the actual outcome, even when an
  // earlier-than-planned success leaves some proposed milestones unfinished.
  // Never silently complete or delete those unfinished milestone records.
  const finishConfirmedGoal = async () => {
    if (!goalId || outcomeSaving) return;
    setOutcomeSaving(true);
    try {
      const { data: finished, error: finishError } = await supabase
        .from('goals')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('id', goalId).eq('status', 'active')
        .select('id').maybeSingle();
      if (finishError || !finished) throw finishError ?? new Error('This goal has already changed. Refresh and try again.');
      // The achievement is saved in Supabase first; now stop its device-local
      // repeating reminders, preserving the Path and its original WHEN choices.
      const cleanup = await cancelGoalReminders(goalId);
      setPathDraft(null);
      setRefreshKey((value) => value + 1);
      Alert.alert('GOAL’D IN ✓', cleanup.failed
        ? 'Your achievement is saved, but a reminder could not be cleared. Check the app’s notification settings if an old reminder returns.'
        : 'Your achievement is saved and its reminders have been stopped. Find the Journey under ACHIEVED GOALS on TODAY.');
    } catch (err: any) {
      Alert.alert('Goal not updated', err?.message ?? 'Try again.');
    } finally {
      setOutcomeSaving(false);
    }
  };

  const confirmActualGoalOutcome = () => {
    if (!goal || !goalId || goal.is_practice || outcomeSaving) return;
    Alert.alert('Did you reach your actual goal?',
      `Have you genuinely achieved "${goal.title}"? A checklist or training milestone by itself is not the outcome.`, [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Yes, I achieved it', onPress: async () => {
          try {
            const { data: stages, error } = await supabase.from('milestones')
              .select('status').eq('goal_id', goalId);
            if (error) throw error;
            const unfinished = (stages ?? []).filter((stage) => stage.status !== 'completed').length;
            if (unfinished > 0) {
              Alert.alert('You finished ahead of your plan?',
                `${unfinished} planned milestone${unfinished === 1 ? '' : 's'} remain unfinished. If you really achieved the outcome, you can still confirm it. Your history will be preserved.`, [
                  {text: 'Review my Path', style: 'cancel'},
                  {text: 'Confirm actual achievement', onPress: () => {void finishConfirmedGoal();}},
                ]);
              return;
            }
            await finishConfirmedGoal();
          } catch (err: any) {
            Alert.alert('Could not check milestones', err?.message ?? 'Try again.');
          }
        }},
      ]);
  };

  const approveAdjustedMove = async () => {
    if (!nextPending || !adaptedMove || savingAdjustedMove) return;
    setSavingAdjustedMove(true);
    try {
      const steps = adaptedMove.steps.filter((x) => typeof x === 'string' && x.trim());
      const completed = Array.isArray(nextPending.completed_steps)
        ? nextPending.completed_steps.filter((step: string) => steps.includes(step))
        : [];
      const { data: changed, error: updateError } = await supabase
        .from('actions')
        .update({
          title: adaptedMove.title.trim(),
          steps,
          completed_steps: completed,
          estimated_minutes: adaptedMove.minutes > 0 ? adaptedMove.minutes : null,
        }).eq('id', nextPending.id).eq('status', 'pending')
        .select('*').single();
      if (updateError || !changed) throw updateError ?? new Error('The move is no longer pending.');
      setActions((current) => current.map((a) => a.id === nextPending.id ? (changed as Action) : a));
      setAdaptedMove(null);
      setAdaptedCompletedSteps([]);
      setCoachMessage('Your approved adjustment is saved.');
    } catch (err: any) {
      Alert.alert('Could not save adjustment', err?.message ?? 'Please try again.');
    } finally {
      setSavingAdjustedMove(false);
    }
  };

  useEffect(() => {
    if (!goalId) {
      setError('No goal selected');
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          router.replace('/');
          return;
        }

        const [goalRes, actionRes, milestoneRes, creationRes] = await Promise.all([
  supabase
    .from('goals')
    .select('*')
    .eq('id', goalId)
    .eq('user_id', user.id)
    .single(),

  supabase
    .from('actions')
    .select('*')
    .eq('goal_id', goalId)
    .eq('user_id', user.id)
    .order('position', { ascending: true }),

  supabase
    .from('milestones')
    .select('*')
    .eq('goal_id', goalId)
    .eq('user_id', user.id)
    .order('position', { ascending: true }),

  // New goals carry a private, user-specific Path display choice. Existing
  // goals stay unchanged; a missing event never guesses from a sensitive title.
  supabase.from('events').select('metadata').eq('user_id', user.id)
    .eq('event_type', 'goal_created').eq('object_id', goalId)
    .order('created_at', { ascending: false }).limit(1),
]);

        if (goalRes.error || !goalRes.data) {
          setError(goalRes.error?.message || 'Could not load goal');
          setGoal(null);
          setActions([]);
          setMilestones([]);
        } else {
  setGoal(goalRes.data as Goal);
  setAssistance(null);
  setAssistanceError(null);
  const styleFromEvent = (creationRes.data?.[0]?.metadata as any)?.goal_context?.path_style;
  setJourneyStyle(styleFromEvent === 'checklist' ? 'checklist' :
    styleFromEvent === 'ongoing' ? 'ongoing' : 'guided');
  setActions((actionRes.data || []) as Action[]);
  setMilestones(milestoneRes.data || []);
}

        await getCapacityForDate();
      } catch (err) {
        console.error(err);
        setError('Error loading goal');
      } finally {
        setLoading(false);
      

};
    };

    void load();
  }, [goalId, refreshKey]);
useFocusEffect(
  useCallback(() => {
    if (!goalId) return;

    let cancelled = false;

    const refreshActionProgress = async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      const userId = auth?.user?.id;
      if (authError || !userId || cancelled) return;
      const { data, error } = await supabase
        .from('actions')
        .select('*')
        .eq('goal_id', goalId)
        .eq('user_id', userId)
        .order('position', { ascending: true });

      if (error) {
        console.error('Could not refresh action progress:', error);
        return;
      }
const [milestoneResult, progressResult, sessionResult] = await Promise.all([
  supabase.from('milestones').select('*').eq('goal_id', goalId).eq('user_id', userId)
    .order('position', { ascending: true }),
  supabase.from('progress_entries')
    .select('id,entry_type,content,created_at,milestone_id,action_id,metadata')
    .eq('goal_id', goalId).eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(100),
  supabase.from('activity_sessions')
    .select('id,status,action_id,milestone_id,ended_at,metrics')
    .eq('goal_id', goalId).eq('user_id', userId).eq('status', 'completed')
    .order('ended_at', { ascending: false }).limit(100),
]);
const { data: milestoneData, error: milestoneError } = milestoneResult;
if (progressResult.error) console.warn('Could not load private Path history:', progressResult.error.message);
// A missing activity_sessions migration must not break the journey itself.
if (sessionResult.error) console.warn('Saved activity sessions unavailable:', sessionResult.error.message);

if (milestoneError) {
  console.error('Could not refresh milestones:', milestoneError);
}
     if (!cancelled) {
  setActions((data ?? []) as Action[]);
  setMilestones(milestoneData ?? []);
  setPathProgress((progressResult.data ?? []) as typeof pathProgress);
  setPathSessions((sessionResult.data ?? []) as LivingPathActivity[]);
}
    };

    void refreshActionProgress();

    return () => {
      cancelled = true;
    };
  }, [goalId, refreshKey])
);
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          setMoveStarted(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);

    return () => clearInterval(id);
  }, [timerRunning]);

  // Future milestones can hold preplanned actions. Only show the next
  // pending move in the ACTIVE milestone, not one from a later stage.
  const activeForNextMove = milestones.find((m) => m.status === 'active');
  const nextPending = activeForNextMove
    ? actions.find((a) => a.status === 'pending' && a.milestone_id === activeForNextMove.id)
    : actions.find((a) => a.status === 'pending');
const goalComplete =
  goal?.status === 'completed';
// An unfinished goal with no remaining milestones needs a real continuation.
const pathNeedsContinuation = !!goal && !goalComplete && milestones.length > 0 &&
  milestones.every((m) => m.status === 'completed') &&
  !actions.some((a) => a.status === 'pending');
const isPractice = goal?.is_practice === true;
 const displayedMoveTitle =
  adaptedMove?.title ?? nextPending?.title;
const workspaceMilestoneId = nextPending?.milestone_id ?? null;

const workspaceMilestone = workspaceMilestoneId
  ? milestones.find((m) => m.id === workspaceMilestoneId)
  : milestones.find((m) => m.status === 'active');
const displayedMoveMinutes =
  adaptedMove?.minutes ?? nextPending?.estimated_minutes;

const displayedMoveSteps =
  adaptedMove?.steps ??
  (Array.isArray(nextPending?.steps) ? nextPending.steps : []);
const displayedMoveTiming = getMoveTimingPolicy({
  goalTitle: String(goal?.title ?? ''),
  milestoneTitle: String(workspaceMilestone?.title ?? ''),
  nextMoveTitle: String(displayedMoveTitle ?? ''),
  steps: displayedMoveSteps,
  estimatedMinutes: displayedMoveMinutes ?? null,
});
 const preparedWorkoutPreview = prepareWorkout(displayedMoveSteps);
 // Reminder deep link resolves the CURRENT action on the device (not a stale
 // action frozen at the time the weekly reminder was scheduled).
 useEffect(() => {
   if (params.openNextMove !== '1' || !goalId || loading || openedReminderMove.current) return;
   openedReminderMove.current = true;
   if (!nextPending?.milestone_id) return; // Goal detail stays open if no move.
   void prepareNextMoveLaunch({
     goalId, milestoneId: nextPending.milestone_id, actionId: nextPending.id,
     actionTitle: nextPending.title,
     steps: Array.isArray(nextPending.steps) ? nextPending.steps : [],
   }).catch((error) => console.warn('Workout preparation unavailable:', error))
     .finally(() => router.replace(`/goal/milestone/${nextPending.milestone_id}` as any));
 }, [params.openNextMove, goalId, loading, nextPending?.id, nextPending?.milestone_id]);

 const openPreparedWorkspace = async () => {
   if (!goalId || !nextPending?.milestone_id) return;
   try {
     await prepareNextMoveLaunch({
       goalId, milestoneId: nextPending.milestone_id, actionId: nextPending.id,
       actionTitle: nextPending.title,
       steps: Array.isArray(nextPending.steps) ? nextPending.steps : [],
     });
   } catch (error) { console.warn('Could not cache prepared workout:', error); }
   router.push(`/goal/milestone/${nextPending.milestone_id}` as any);
 };
  const savedCompletedSteps = Array.isArray(nextPending?.completed_steps)
  ? nextPending.completed_steps
  : [];
const checklistSteps: string[] = Array.isArray(nextPending?.steps) ? nextPending.steps : [];

const unfinishedDisplayedSteps = displayedMoveSteps.filter(
  (step: string, index: number) => {
    if (adaptedMove) {
      return !adaptedCompletedSteps.includes(index);
    }

    return !savedCompletedSteps.includes(step);
  }
);

// A completed set of Moves invites a human milestone review; it does not
// establish that the outcome was actually achieved. Use the same test in the
// top-level completion panel and in YOUR PATH.
const readyToReviewMilestone = milestones.find((milestone) =>
  isMilestoneReadyForReview(milestone, actions)
);
const reviewDeferred = readyToReviewMilestone?.id === reviewDeferredMilestoneId;
const hasCompletedMove = actions.some((action) => action.status === 'completed');

const requestMilestoneReview = (milestone: { id: string; title: string }) => {
  Alert.alert(
    'Milestone review',
    `Have you actually achieved "${milestone.title}"? Completing planned actions alone does not necessarily mean the milestone is achieved.`,
    [
      {
        text: 'Not yet',
        onPress: () => setReviewDeferredMilestoneId(milestone.id),
      },
      {
        text: 'Yes, achieved',
        onPress: async () => {
          try {
            await confirmMilestone(milestone.id);
            setConfirmedMilestoneTitle(milestone.title);
            setReviewDeferredMilestoneId(null);
            setRefreshKey((current) => current + 1);
            setShowMilestoneConfirmed(true);
          } catch (error: any) {
            Alert.alert('Could not confirm milestone', error?.message ?? 'Please try again.');
          }
        },
      },
    ]
  );
};

const nextTwoSteps = unfinishedDisplayedSteps.slice(0, 2);

const displayedCompletedCount = adaptedMove
  ? adaptedCompletedSteps.length
  : displayedMoveSteps.filter((step: string) =>
      savedCompletedSteps.includes(step)
    ).length;

const displayedMoveProgress =
  displayedMoveSteps.length > 0
    ? Math.round(
        (displayedCompletedCount / displayedMoveSteps.length) * 100
      )
    : 0; 
const completedMilestones = milestones.filter(
  (m) => m.status === 'completed'
).length;
// The Path tells the truth about achieved OUTCOMES, not merely checked-off work.
// Coach proposals aren't counted here until the user actually approves/saves them.
const pathCurrent = activeForNextMove ??
  (readyToReviewMilestone && readyToReviewMilestone.status !== 'completed' ? readyToReviewMilestone : null);
const pathCurrentIndex = pathCurrent ? milestones.findIndex((m) => m.id === pathCurrent.id) : -1;
const pathLastAchieved = [...milestones].reverse().find((m) => m.status === 'completed') ?? null;
const pathUpcoming = pathCurrentIndex >= 0
  ? milestones.slice(pathCurrentIndex + 1).find((m) => m.status !== 'completed')
  : milestones.find((m) => m.status !== 'completed' && m.id !== pathCurrent?.id);
const pathCurrentActions = pathCurrent ? actions.filter((a) => a.milestone_id === pathCurrent.id) : [];
const pathFinishedMoves = pathCurrentActions.filter((a) => a.status === 'completed').length;
const pathReadyForReview = !!pathCurrent && readyToReviewMilestone?.id === pathCurrent.id;
// A step is an instruction, not a claim that the entire Move or milestone is done.
const pathNextChecklistStep = nextPending?.milestone_id === pathCurrent?.id
  ? unfinishedDisplayedSteps[0] ?? null : null;
// Most recent progress is a private record. It must never be mistaken for a confirmed milestone.
const pathLatestRecorded = pathProgress[0] ?? null;
// Keep the compact number preview fresh when returning from a weigh-in.
useFocusEffect(useCallback(() => {
  if (!goalId) return;
  let current = true;
  const readNumber = async () => {
    try {
      const { data: metrics, error: metricsError } = await supabase.from('goal_metrics')
        .select('id,metric_key,name,unit,target_value')
        .eq('goal_id', goalId).order('created_at', { ascending: true });
      if (metricsError || !current) return; // Older installations without SQL remain usable.
      const chosen = metrics?.find((m) => m.metric_key === 'weight') ?? metrics?.[0];
      if (!chosen) { if (current) setMetricPreview(null); return; }
      const { data: entries } = await supabase.from('goal_measurements')
        .select('entry_date,value').eq('metric_id',chosen.id)
        .order('entry_date',{ascending:false}).limit(1);
      const latest = entries?.[0] ?? null;
      const local = new Date();
      const today = `${local.getFullYear()}-${String(local.getMonth()+1).padStart(2,'0')}-${String(local.getDate()).padStart(2,'0')}`;
      if (current) setMetricPreview({ id: chosen.id, key: chosen.metric_key,
        name: chosen.name, unit: chosen.unit, target: Number(chosen.target_value),
        latest: latest ? Number(latest.value) : null, loggedToday: latest?.entry_date === today });
    } catch (error) { console.warn('Private number preview unavailable:',error); }
  };
  void readNumber();
  return () => { current = false; };
}, [goalId]));
const goToNumberTracker = () => {
  if (!goalId) return;
  const isWeight = /\b(weight|weigh|pounds|lbs?|kilograms?|kg)\b|lose.*(lb|pound|weight)/i.test(goal?.title ?? '');
  router.push({ pathname: '/goal/measure/[id]', params: { id: String(goalId),
    ...(isWeight ? { metric: 'weight' } : {}) } } as any);
};
const openPathBlocker = () => {
  if (!pathCurrent?.id) return;
  // Opens the existing private progress form, preselecting BLOCKER.
  // No note or Circle message is created until the user explicitly saves/sends it.
  router.push({ pathname: '/goal/milestone/[milestoneId]', params: {
    milestoneId: String(pathCurrent.id), openProgress: 'blocker',
  } } as any);
};


// Only user-confirmed milestones and actual goal outcomes count as achieved.
// A completed Move or partially checked checklist never implies a goal percentage.
  function addSelectedTimeFromDate(date: Date) {
    if (activeReminderDay === null) return;
    const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    setEditingDayTimes((current) => current.map((item) =>
      item.day === activeReminderDay
        ? { ...item, times: [...new Set([...item.times, time])].sort() }
        : item
    ));
    setPendingTime(date);
    setActiveReminderDay(null);
    setShowCustomPicker(false);
  }

  function cancelScheduleEditing() {
    setEditingDayTimes(savedSchedule?.dayTimes.map((item) => ({...item, times: [...item.times]})) ?? []);
    setActiveReminderDay(null);
    setShowCustomPicker(false);
    setShowScheduleBuilder(false);
  }

  function startScheduleEditing() {
    setEditingDayTimes(savedSchedule?.dayTimes.map((item) => ({...item, times: [...item.times]})) ?? []);
    setShowScheduleBuilder(true);
  }

  useEffect(() => {
    if (!goalId) return;
    let cancelled = false;
    async function loadSaved() {
      setSavedSchedule(null);
      setEditingDayTimes([]);
      setLegacyScheduleUntracked(false);
      try {
        const raw = await AsyncStorage.getItem(`goal-schedule-${goalId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          const dayTimes = readStoredDayTimes(parsed);
          if (dayTimes.length > 0) {
            if (!cancelled) {
              setSavedSchedule({
                version: 2, dayTimes,
                notificationIds: Array.isArray(parsed.notificationIds) ? parsed.notificationIds : [],
              });
              setEditingDayTimes(dayTimes);
              setLegacyScheduleUntracked(false);
            }
            return;
          }
        }
        // Existing goals were given WHEN context in goal_created events, but
        // reminders were not saved in AsyncStorage. Recover the chosen days.
        const { data, error } = await supabase
          .from('events')
          .select('event_type, metadata, created_at')
          .eq('object_id', goalId)
          .in('event_type', ['goal_created', 'goal_schedule_updated'])
          .order('created_at', { ascending: false })
          .limit(10);
        if (error) {
          console.warn('Could not load timing history:', error.message);
          return;
        }
        for (const row of data ?? []) {
          const when = row.event_type === 'goal_created'
            ? row.metadata?.when_context
            : row.metadata;
          const dayTimes = readStoredDayTimes(when);
          if (dayTimes.length > 0) {
            if (!cancelled) {
              setSavedSchedule({ version: 2, dayTimes, notificationIds: [] });
              setEditingDayTimes(dayTimes);
              setLegacyScheduleUntracked(row.event_type === 'goal_created');
            }
            break;
          }
        }
      } catch (e) {
        console.warn('Could not restore goal schedule:', e);
      }
    }
    void loadSaved();
    return () => { cancelled = true; };
  }, [goalId]);

  async function saveMoveSchedule() {
    if (!goalId || savingReminder) return;
    if (!goal || goal.status !== 'active' || goal.completed_at || goal.archived_at) {
      Alert.alert('Goal already achieved', 'This Path is no longer active. No new reminders were scheduled.');
      return;
    }
    const dayTimes = cleanDayTimes(editingDayTimes);
    if (dayTimes.length === 0 || dayTimes.some((item) => item.times.length === 0)) {
      Alert.alert('Choose a time', 'Select at least one time for each chosen day.');
      return;
    }
    setSavingReminder(true);
    const newIds: string[] = [];
    let notificationsActive = false;
    const Notifications = await getNotifications();
    try {
      if (Notifications) {
        const { status } = await Notifications.requestPermissionsAsync();
        notificationsActive = status === 'granted';
        if (notificationsActive) {
          // Make replacements before touching old reminders. If one fails,
          // cancel the partial batch and preserve the previous schedule.
          for (const item of dayTimes) {
            for (const time of item.times) {
              const [hour, minute] = time.split(':').map(Number);
              const id = await Notifications.scheduleNotificationAsync({
                content: {
                  title: `GOAL'D IN — ${goal?.title ?? 'YOUR GOAL'}`,
                  body: `Your next step is ready. Tap to open your goal and prepare your tools.`,
                  sound: true,
                  data: { goalId, source: 'goal-schedule', openNextMove: true },
                },
                trigger: {
                  type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                  weekday: item.day, hour, minute,
                },
              });
              newIds.push(id);
            }
          }
        }
      }
      const record: SavedGoalSchedule = { version: 2, dayTimes, notificationIds: newIds };
      // Saving a schedule is not dependent on notification permission.
      await AsyncStorage.setItem(`goal-schedule-${goalId}`, JSON.stringify(record));

      // Cancel only reminders provably owned by this goal: IDs stored by this
      // app and tagged notification data. Never cancel another goal by title.
      if (Notifications) {
        const existingIds = new Set(savedSchedule?.notificationIds ?? []);
        try {
          const scheduled = await Notifications.getAllScheduledNotificationsAsync();
          for (const request of scheduled) {
            if (request.content.data?.goalId === goalId && !newIds.includes(request.identifier)) {
              existingIds.add(request.identifier);
            }
          }
        } catch (err) {
          console.warn('Could not inspect existing reminders:', err);
        }
        for (const oldId of existingIds) {
          if (newIds.includes(oldId)) continue;
          try { await Notifications.cancelScheduledNotificationAsync(oldId); }
          catch (err) { console.warn('Could not cancel an old reminder:', err); }
        }
      }
      setSavedSchedule(record);
      setEditingDayTimes(dayTimes);
      setShowScheduleBuilder(false);
      setShowReminderMenu(false);
      setShowScheduleSavedModal(true);
      // Keep the server-side history when possible. Device-local save has
      // already succeeded, so a history failure must not undo the UI success.
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user) {
          const { error: historyError } = await supabase.from('events').insert({
            user_id: auth.user.id,
            event_type: 'goal_schedule_updated',
            object_id: goalId,
            metadata: { version: 2, schedule_days: dayTimes },
          });
          if (historyError) console.warn('Could not sync schedule history:', historyError.message);
        }
      } catch (syncError) {
        console.warn('Could not sync schedule history:', syncError);
      }
      if (legacyScheduleUntracked) {
        // Pre-update reminders have no stored ID/goal tag. We cannot safely
        // cancel them by title because two goals may share the same title.
        setLegacyScheduleUntracked(false);
      } else if (!notificationsActive) {
        Alert.alert('Schedule saved', 'Your days and times are saved on this device. Enable notifications to receive alerts.');
      }
    } catch (error) {
      console.error('Could not save schedule:', error);
      if (Notifications) {
        for (const id of newIds) {
          try { await Notifications.cancelScheduledNotificationAsync(id); }
          catch (cleanupError) { console.warn('Could not clean up new reminder:', cleanupError); }
        }
      }
      Alert.alert('Could not save schedule', 'Your previous schedule was left unchanged. Try again.');
    } finally {
      setSavingReminder(false);
    }
  }

  if (loading) return <View style={s.center}><ActivityIndicator color="#F0D06A" /></View>
  if (error) return (
    <View style={s.page}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Pressable style={s.backButton} onPress={() => router.back()}><Text style={s.backText}>← BACK</Text></Pressable>
        <View style={s.errorCard}><Text style={s.errorTitle}>Could not load</Text><Text style={s.errorCopy}>{error}</Text></View>
      </ScrollView>
    </View>
  );
  

  return (
    <SafeAreaView style={s.page} edges={["top"]}>
      <KeyboardModalBody typingBar>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none">
        <Pressable style={s.backButton} onPress={() => router.back()}><Text style={s.backText}>← BACK</Text></Pressable>

        <Text style={s.brand}>GOAL'D IN</Text>

        {/* V3: one glance = destination, current milestone, and one next action.
            No circular stage/percentage display for inherently qualitative goals. */}
        <View style={s.hero}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Goal options"
            onPress={() => Alert.alert('Goal Options', undefined, [
              { text: 'Delete Goal', style: 'destructive', onPress: deleteGoal },
              { text: 'Cancel', style: 'cancel' },
            ])}
            style={{ position: 'absolute', top: -3, right: 0, paddingHorizontal: 12, paddingVertical: 5, zIndex: 10 }}>
            <Text style={{ color: '#E9C568', fontSize: 23, fontWeight: '900', letterSpacing: 2 }}>•••</Text>
          </Pressable>
          <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 11, letterSpacing: 1.3, marginBottom: 8 }}>YOUR DESTINATION</Text>
          <Text style={[s.title, { paddingRight: 38, marginBottom: 5, fontSize: 24, lineHeight: 30 }]}>{goal?.title}</Text>
          <Text style={{ color: '#BEB3A0', fontSize: 13, lineHeight: 19 }}>
            {goalComplete ? 'Outcome confirmed by you · Your journey is preserved'
              : isPractice ? 'An ongoing practice · No artificial finish line'
              : 'Your destination stays clear. The route can change.'}
          </Text>
        </View>
        {discoveryContext && (
          <View style={{ marginBottom: 14, padding: 16, borderRadius: 18, backgroundColor: '#17140F',
            borderWidth: 1, borderColor: '#A5853F', gap: 11 }}>
            <Text style={{ color: '#E9C568', fontSize: 11, fontWeight: '900', letterSpacing: 1.4 }}>
              FROM DISCOVERY · YOUR CURRENT MOVE
            </Text>
            <Text style={{ color: '#FFFFFF', fontSize: 19, fontWeight: '900', lineHeight: 25 }}>
              LET'S EXPERIENCE IT
            </Text>
            {!!discoveryContext.experience.invitation && (
              <Text style={{ color: '#E0D8C7', fontSize: 14, lineHeight: 21 }}>
                {discoveryContext.experience.invitation}
              </Text>
            )}
            {!!discoveryContext.experience.tools.length && (
              <View style={{ gap: 5 }}>
                <Text style={{ color: '#E9C568', fontSize: 11, fontWeight: '900' }}>WHAT YOU NEED</Text>
                {discoveryContext.experience.tools.map((tool, index) => (
                  <Text key={`${index}-${tool}`} style={{ color: '#DDD4C1', fontSize: 13, lineHeight: 19 }}>• {tool}</Text>
                ))}
              </View>
            )}
            <Text style={{ color: '#E9C568', fontSize: 11, fontWeight: '900' }}>HOW TO START</Text>
            {(showDiscoveryAllSteps
              ? discoveryContext.experience.steps
              : discoveryContext.experience.steps.slice(0, 2)
            ).map((step, index) => (
              <Text key={`${index}-${step}`} style={{ color: '#F4EEE4', fontSize: 14, lineHeight: 21 }}>
                {index + 1}. {step}
              </Text>
            ))}
            {discoveryContext.experience.steps.length > 2 && (
              <Pressable accessibilityRole="button" onPress={() => setShowDiscoveryAllSteps(open => !open)}
                style={{ paddingVertical: 9 }}>
                <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 12 }}>
                  {showDiscoveryAllSteps ? 'SHOW LESS ↑' : `SHOW ALL ${discoveryContext.experience.steps.length} STEPS ↓`}
                </Text>
              </Pressable>
            )}
            {showDiscoveryAllSteps && !!discoveryContext.experience.safetyNote && (
              <View style={{ gap: 4 }}>
                <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 11 }}>KEEP IN MIND</Text>
                <Text style={{ color: '#D2C8B5', fontSize: 13, lineHeight: 19 }}>
                  {discoveryContext.experience.safetyNote}
                </Text>
              </View>
            )}
            {!!discoveryContext.experience.resourceLinks?.length && (
              <View style={{ gap: 7 }}>
                <Text style={{ color: '#E9C568', fontSize: 11, fontWeight: '900' }}>REAL-WORLD RESOURCES</Text>
                {discoveryContext.experience.resourceLinks.map((resource, index) => (
                  <Pressable key={`${index}-${resource.url}`} accessibilityRole="link"
                    onPress={() => void Linking.openURL(resource.url).catch(() =>
                      Alert.alert('Could not open the directory', 'Try searching JustServe.org directly.'))}
                    style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#937437' }}>
                    <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 12 }}>{resource.title.toUpperCase()} ↗</Text>
                  </Pressable>
                ))}
                <Text style={{ color: '#968D7E', fontSize: 11 }}>An external directory, not a confirmed placement. Verify current listings and requirements with the organizer.</Text>
              </View>
            )}
            {!!discoveryContext.experience.resourceSearch && (
              <View style={{ gap: 7 }}>
                <Text style={{ color: '#E9C568', fontSize: 11, fontWeight: '900' }}>EXAMPLES & GUIDES</Text>
                <Text style={{ color: '#BEB5A6', fontSize: 12, lineHeight: 17 }}>
                  Search: {discoveryContext.experience.resourceSearch}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable onPress={() => void openDiscoverySearch()}
                    accessibilityRole="button" style={{ flex: 1, borderWidth: 1, borderColor: '#937437', borderRadius: 10, padding: 12, alignItems: 'center' }}>
                    <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 12 }}>FIND VIDEOS ↗</Text>
                  </Pressable>
                  <Pressable onPress={() => void openDiscoverySearch(true)}
                    accessibilityRole="button" style={{ flex: 1, borderWidth: 1, borderColor: '#937437', borderRadius: 10, padding: 12, alignItems: 'center' }}>
                    <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 12 }}>SEE EXAMPLES ↗</Text>
                  </Pressable>
                </View>
                <Text style={{ color: '#968D7E', fontSize: 11 }}>Search results, not verified tutorials.</Text>
              </View>
            )}
            {!!discoveryContext.whyYou && (
              <View>
                <Pressable accessibilityRole="button" onPress={() => setShowDiscoveryWhy(open => !open)}
                  style={{ paddingVertical: 6 }}>
                  <Text style={{ color: '#E9C568', fontWeight: '800', fontSize: 12 }}>
                    {showDiscoveryWhy ? 'HIDE WHY THIS FITS ↑' : 'WHY THIS FITS YOUR JOURNEY ↓'}
                  </Text>
                </Pressable>
                {showDiscoveryWhy && (
                  <Text style={{ color: '#D2C8B5', fontSize: 13, lineHeight: 19 }}>{discoveryContext.whyYou}</Text>
                )}
              </View>
            )}
            {!goalComplete && !!nextPending && milestones.length === 0 && (
              <Pressable accessibilityRole="button" onPress={() => void openPreparedWorkspace()}
                style={{ backgroundColor: '#E8C267', paddingVertical: 15, borderRadius: 12, alignItems: 'center' }}>
                <Text style={{ color: '#141009', fontWeight: '900', fontSize: 14 }}>OPEN CURRENT MOVE →</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={() => setDiscoveryAskOpen(open => !open)}
              style={{ paddingVertical: 9, alignItems: 'center' }}>
              <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 13 }}>
                {discoveryAskOpen ? 'CLOSE COACH ↑' : 'ASK YOUR COACH ↓'}
              </Text>
            </Pressable>
            {discoveryAskOpen && (
              <View style={{ gap: 9 }}>
                <Text style={{ color: '#CFC4B1', fontSize: 12, lineHeight: 18 }}>
                  Ask about materials, alternatives, instructions or what to try next.
                </Text>
                {discoveryCoachTurns.map((turn, i) => (
                  <View key={`${i}-${turn.question}`} style={{ backgroundColor: '#242015', padding: 10, borderRadius: 10, gap: 5 }}>
                    <Text style={{ color: '#E9C568', fontSize: 12 }}>YOU: {turn.question}</Text>
                    <Text style={{ color: '#F2EBDC', fontSize: 13, lineHeight: 19 }}>{turn.answer}</Text>
                    {!!turn.resourceSearch && (
                      <Text style={{ color: '#B2A68E', fontSize: 11 }}>You can search: {turn.resourceSearch}</Text>
                    )}
                  </View>
                ))}
                <TextInput multiline value={discoveryQuestion} onChangeText={setDiscoveryQuestion}
                  placeholder="What would you like to know or try?" placeholderTextColor="#8E887F"
                  style={{ borderWidth: 1, borderColor: '#6B552F', borderRadius: 10, padding: 12,
                    color: '#FFFFFF', minHeight: 56, fontSize: 14 }} />
                <Pressable accessibilityRole="button" disabled={discoveryCoachBusy || !discoveryQuestion.trim()}
                  onPress={() => void askDiscoveryCoachFromPath()}
                  style={{ borderWidth: 1, borderColor: '#E9C568', borderRadius: 10, padding: 12, alignItems: 'center',
                    opacity: discoveryCoachBusy || !discoveryQuestion.trim() ? 0.6 : 1 }}>
                  <Text style={{ color: '#E9C568', fontWeight: '900' }}>
                    {discoveryCoachBusy ? 'COACH IS THINKING...' : 'ASK →'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
        {goal && journeyStyle !== 'checklist' && (!discoveryContext || !!metricPreview) && (
          <Pressable onPress={goToNumberTracker} accessibilityRole="button"
            accessibilityLabel={metricPreview ? `Open ${metricPreview.name} number tracker` : 'Set up a number tracker for this goal'}
            style={{ marginBottom: 13, borderRadius: 14, padding: 13, marginHorizontal: 0,
              borderWidth: 1, borderColor: '#63512D', backgroundColor: '#181610', gap: 7 }}>
            <View style={{ flexDirection:'row', alignItems:'center', justifyContent:'space-between' }}>
              <Text style={{ color:'#EBD08B', fontSize:11, fontWeight:'900', letterSpacing:1 }}>
                {metricPreview ? `${metricPreview.name.toUpperCase()} · NUMBER TRACKER` :
                  /\b(weight|weigh|pounds|lbs?|kg)\b|lose.*weight/i.test(goal.title) ? 'WEIGHT GOAL · DAILY TRACKER' : 'NUMBER TARGET · OPTIONAL'}
              </Text>
              <Text style={{ color:'#EAC367', fontSize:16 }}>→</Text>
            </View>
            {metricPreview ? (
              <>
                <Text style={{ color:'#F7F0DF', fontWeight:'900', fontSize:16 }}>
                  {metricPreview.latest != null ? `${metricPreview.latest} ${metricPreview.unit}` : 'Log your first reading'}
                  <Text style={{ color:'#BFB4A0', fontWeight:'500', fontSize:12 }}>  · Target: {metricPreview.target} {metricPreview.unit}</Text>
                </Text>
                <Text style={{ color:'#BFB4A0', fontSize:12 }}>
                  {metricPreview.loggedToday ? 'Today’s reading saved · View your trend' : `Log today's ${metricPreview.name.toLowerCase()} · See your trend`}
                </Text>
              </>
            ) : (
              <Text style={{ color:'#D2C6B0', fontSize:13 }}>
                {/\b(weight|weigh|pounds|lbs?|kg)\b|lose.*weight/i.test(goal.title)
                  ? 'Record your weight when you choose. See your target and real trend.'
                  : 'Track weight, savings, distance, or another measurable result.'}
              </Text>
            )}
          </Pressable>
        )}
        {goal && nextPending && !goalComplete && (
          <WhatCanHelp subject={`${goal.title} — ${nextPending.title}`} contextKind="move" goalId={goalId} />
        )}
        {goal && milestones.length > 0 && (
          <View style={{ marginBottom: 13, padding: 14, borderRadius: 18,
            borderWidth: 1, borderColor: '#7A5B2B', backgroundColor: '#14110D', gap: 12 }}>
            {journeyStyle === 'checklist' ? (
              <View style={{ gap: 12, padding: 4 }}>
                <Text style={{ color: '#EBC576', fontSize: 12, fontWeight: '900', letterSpacing: 1.5 }}>
                  YOUR CHECKLIST
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <Text style={{ flex: 1, color: '#F3E7D0', fontSize: 16, fontWeight: '800', lineHeight: 23 }}>
                    One thing at a time.
                  </Text>
                  {!goalComplete && <Pressable accessibilityRole="button"
                    accessibilityState={{ expanded: editingChecklistItems }}
                    onPress={() => setEditingChecklistItems(value => !value)}
                    style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
                    <Text style={{ color: '#D8C39A', fontSize: 11, fontWeight: '900' }}>
                      {editingChecklistItems ? 'DONE EDITING' : 'EDIT LIST'}
                    </Text>
                  </Pressable>}
                </View>
                <Text style={{ color: '#BFB3A1', fontSize: 13, lineHeight: 20 }}>
                  Tap a task when you have handled it. Nothing else is marked finished.
                </Text>
                {nextPending && checklistSteps.length > 0 ? (
                  <>
                    <Text style={{ color: '#E5C275', fontSize: 12, fontWeight: '800' }}>
                      {checklistSteps.filter(step => Array.isArray(nextPending.completed_steps) && nextPending.completed_steps.includes(step)).length} of {checklistSteps.length} checked
                    </Text>
                    {checklistSteps.map((step, i) => {
                      const checked = Array.isArray(nextPending.completed_steps) && nextPending.completed_steps.includes(step);
                      return <View key={`${i}-${step}`} style={{ borderTopWidth: 1, borderTopColor: '#3C352A', paddingTop: 11 }}>
                        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }}
                          disabled={goalComplete} onPress={() => void toggleNextMoveStep(step)}
                          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingVertical: 4 }}>
                          <Text style={{ color: checked ? '#EBC576' : '#F0E1C3', fontSize: 21 }}>{checked ? '☑' : '☐'}</Text>
                          <Text style={{ flex: 1, color: checked ? '#C5BBAA' : '#F4EDE0', fontSize: 14, lineHeight: 21,
                            textDecorationLine: checked ? 'line-through' : 'none' }}>{step}</Text>
                        </Pressable>
                        {!checked && !goalComplete && (
                          <View style={{ paddingLeft: 34, gap: 6 }}>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
                              <Pressable accessibilityRole="button" accessibilityLabel={`Ask Coach how to handle: ${step}`}
                                disabled={!!assistingItem} onPress={() => void askCoachAboutItem(step)} style={{ paddingVertical: 8 }}>
                                <Text style={{ color: '#E7C882', fontSize: 11, fontWeight: '900' }}>
                                  {assistingItem === step ? 'COACH THINKING...' : 'ASK COACH →'}
                                </Text>
                              </Pressable>
                              {!!goalId && <Pressable accessibilityRole="button"
                                accessibilityLabel={`Ask someone for help with: ${step}`}
                                onPress={() => router.push({ pathname: '/circle', params: {
                                  shareGoalId: goalId, shareKind: 'help', shareMove: step,
                                }} as any)} style={{ paddingVertical: 8 }}>
                                <Text style={{ color: '#CBB680', fontSize: 11, fontWeight: '800' }}>ASK FOR HELP →</Text>
                              </Pressable>}
                            </View>
                            {assistance?.item === step && (
                              <View style={{ borderColor: '#665536', borderWidth: 1, borderRadius: 12,
                                padding: 12, backgroundColor: '#211C15', gap: 9 }}>
                                <Text style={{ color: '#E7C67D', fontWeight: '900', fontSize: 11 }}>COACH · OPTIONAL HELP</Text>
                                <Text style={{ color: '#F2E9DC', lineHeight: 20, fontSize: 13 }}>{assistance.result.guidance}</Text>
                                {assistance.result.suggestedActions.map((action, actionIndex) => (
                                  <Text key={`${actionIndex}-${action}`} style={{ color: '#D8CFBD', lineHeight: 19, fontSize: 13 }}>
                                    • {action}
                                  </Text>
                                ))}
                                <Pressable onPress={() => void openPreparedWorkspace()} style={{ paddingVertical: 6 }}>
                                  <Text style={{ color: '#E7C67D', fontWeight: '900', fontSize: 11 }}>OPEN WORKSPACE & TOOLS →</Text>
                                </Pressable>
                                <Pressable onPress={() => setAssistance(null)} style={{ paddingVertical: 4 }}>
                                  <Text style={{ color: '#B9AD98', fontWeight: '800', fontSize: 11 }}>CLOSE SUGGESTION</Text>
                                </Pressable>
                                <Text style={{ color: '#968A77', fontSize: 11, lineHeight: 16 }}>
                                  Suggestions only. Nothing is checked, recorded, sent, or changed.
                                </Text>
                              </View>
                            )}
                            {assistanceError?.item === step && assistingItem === null && !assistance && (
                              <Text style={{ color: '#C3B6A2', fontSize: 11 }}>{assistanceError.message}</Text>
                            )}
                          </View>
                        )}
                        {!checked && !goalComplete && editingChecklistItems && (
                          <View style={{ paddingLeft: 34 }}>
                            {checklistEditing?.original === step ? (
                              <View style={{ gap: 8, paddingVertical: 8 }}>
                                <TextInput value={checklistEditing.text} maxLength={220}
                                  onChangeText={text => setChecklistEditing({ original: step, text })}
                                  accessibilityLabel="Edit checklist item"
                                  style={{ color: '#F4EBDD', borderWidth: 1, borderColor: '#79633E', borderRadius: 10, padding: 10 }} />
                                <View style={{ flexDirection: 'row', gap: 16 }}>
                                  <Pressable disabled={checklistSaving || !checklistEditing.text.trim()}
                                    onPress={async () => {
                                      const ok = await saveChecklistItems(checklistSteps.map(item =>
                                        item === step ? (checklistEditing?.text.trim() || step) : item));
                                      if (ok) setChecklistEditing(null);
                                    }}>
                                    <Text style={{ color: '#E7C16C', fontWeight: '900' }}>SAVE CHANGE</Text>
                                  </Pressable>
                                  <Pressable onPress={() => setChecklistEditing(null)}><Text style={{ color: '#B6AB9C' }}>CANCEL</Text></Pressable>
                                </View>
                              </View>
                            ) : (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
                                <Pressable onPress={() => setChecklistEditing({ original: step, text: step })}
                                  style={{ paddingVertical: 6 }}>
                                  <Text style={{ color: '#AFA28A', fontSize: 11, fontWeight: '800' }}>EDIT ITEM</Text>
                                </Pressable>
                                {checklistSteps.length > 1 && (
                                  <Pressable onPress={() => Alert.alert('Remove checklist item?', step, [
                                    { text: 'Keep', style: 'cancel' },
                                    { text: 'Remove', style: 'destructive', onPress: () => void saveChecklistItems(checklistSteps.filter(item => item !== step)) },
                                  ])} style={{ paddingVertical: 6 }}>
                                    <Text style={{ color: '#AFA28A', fontSize: 11, fontWeight: '800' }}>REMOVE</Text>
                                  </Pressable>
                                )}
                              </View>
                            )}
                          </View>
                        )}
                      </View>;
                    })}
                    {!goalComplete && editingChecklistItems && <View style={{ borderTopWidth: 1, borderTopColor: '#4E3F27', paddingTop: 12, gap: 9 }}>
                      <Text style={{ color: '#E2C077', fontSize: 11, fontWeight: '900' }}>ADD AN ITEM</Text>
                      <TextInput value={checklistDraft} onChangeText={setChecklistDraft} maxLength={220}
                        accessibilityLabel="New checklist item"
                        placeholder="Something else I need to handle..." placeholderTextColor="#857D70"
                        style={{ color: '#F4EBDD', borderWidth: 1, borderColor: '#79633E', borderRadius: 10, padding: 11 }} />
                      <Pressable disabled={!checklistDraft.trim() || checklistSaving}
                        onPress={async () => {
                          const ok = await saveChecklistItems([...checklistSteps, checklistDraft.trim()]);
                          if (ok) setChecklistDraft('');
                        }} style={{ borderWidth: 1, borderColor: '#BEA05F', borderRadius: 9, padding: 11, alignItems: 'center',
                          opacity: !checklistDraft.trim() || checklistSaving ? .5 : 1 }}>
                        <Text style={{ color: '#EBC576', fontWeight: '900', fontSize: 12 }}>
                          {checklistSaving ? 'SAVING...' : '+ ADD TO MY LIST'}
                        </Text>
                      </Pressable>
                    </View>}
                  </>
                ) : (
                  <Text style={{ color: '#C8BDAA', fontSize: 13, lineHeight: 19 }}>
                    {goalComplete ? 'Your finished goal remains in your history.' :
                      'Review the outcome or ask Coach for a useful continuation. No task is marked done automatically.'}
                  </Text>
                )}
                {!goalComplete && !!nextPending && (
                  <Pressable accessibilityRole="button" disabled={completingSimpleMove || checklistSaving}
                    onPress={() => {
                      const ready = checklistCounts(checklistSteps,
                        Array.isArray(nextPending.completed_steps) ? nextPending.completed_steps : []).allChecked;
                      if (ready) { void completeMove(nextPending.id); return; }
                      Alert.alert('Finish this Current Move?',
                        'Some tasks are still unchecked. If you handled the work another way or those items are no longer needed, you can finish this Move now. Your milestone and goal stay open.', [
                          { text: 'Keep working', style: 'cancel' },
                          { text: 'Yes, finished', onPress: () => void completeMove(nextPending.id) },
                        ]);
                    }}
                    style={{ borderWidth: 1, borderColor: '#B9944D',
                      backgroundColor: checklistCounts(checklistSteps,
                        Array.isArray(nextPending.completed_steps) ? nextPending.completed_steps : []).allChecked ? '#E6BE55' : '#211B12',
                      borderRadius: 11, paddingVertical: 13, alignItems: 'center',
                      opacity: completingSimpleMove || checklistSaving ? 0.6 : 1 }}>
                    <Text style={{ color: checklistCounts(checklistSteps,
                      Array.isArray(nextPending.completed_steps) ? nextPending.completed_steps : []).allChecked ? '#17120B' : '#E6BE55',
                      fontSize: 12, fontWeight: '900' }}>
                      {completingSimpleMove ? 'SAVING...' : 'FINISH THIS CURRENT MOVE ✓'}
                    </Text>
                  </Pressable>
                )}
                <Text style={{ color: '#A89F91', fontSize: 12, lineHeight: 18 }}>
                  Your checklist saves as you go. Finishing the Move is a separate choice; your goal stays open until you confirm its outcome.
                </Text>
                {!goalComplete && !!nextPending && (
                  <Pressable accessibilityRole="button" onPress={() => void openPreparedWorkspace()}
                    style={{ alignItems: 'center', paddingVertical: 9 }}>
                    <Text style={{ color: '#BBAA89', fontSize: 11, fontWeight: '800' }}>
                      MORE OPTIONS · RECORD PROGRESS →
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : <LivingPathMap key={goalId} goalTitle={goal.title} isPractice={isPractice}
              goalComplete={goalComplete} milestones={milestones} actions={actions}
              progress={pathProgress} sessions={pathSessions} loggedMetric={metricPreview}
              readyMilestoneId={readyToReviewMilestone?.id}
              onOpenMetric={goToNumberTracker}
              onReviewMilestone={requestMilestoneReview} />}
            {!goalComplete && (pathReadyForReview || nextPending) && !(
              journeyStyle === 'checklist' && !!nextPending
            ) && (
              <Pressable accessibilityRole="button"
                onPress={() => {
                  if (nextPending) {
                    void openPreparedWorkspace();
                  } else {
                    // Completing planned actions never forces a milestone review.
                    // Invite continued coaching first; the human may review a
                    // genuine milestone separately when its outcome is reached.
                    setShowMoveDetails(true);
                    if (!continuationLoading) void askCoachForContinuation();
                  }
                }}
                style={{ backgroundColor: '#E6BE55', borderRadius: 11, paddingVertical: 14, alignItems: 'center' }}>
                <Text style={{ color: '#1B1407', fontSize: 13, fontWeight: '900' }}>
                  {nextPending ? (journeyStyle === 'checklist' ? 'OPEN CHECKLIST WORKSPACE →' : 'OPEN CURRENT MOVE →') : 'ASK COACH WHAT’S NEXT →'}
                </Text>
              </Pressable>
            )}
            {!goalComplete && !!nextPending && journeyStyle !== 'checklist' && (
              <View style={{ gap: 7 }}>
                <Pressable accessibilityRole="button" disabled={!!assistingItem}
                  onPress={() => void askCoachAboutItem(nextPending.title)}
                  style={{ alignItems: 'center', padding: 9 }}>
                  <Text style={{ color: '#E5C67C', fontSize: 12, fontWeight: '900' }}>
                    {assistingItem === nextPending.title ? 'COACH THINKING...' : 'ASK COACH FOR HELP WITH THIS CURRENT MOVE →'}
                  </Text>
                </Pressable>
                {assistance?.item === nextPending.title && (
                  <View style={{ backgroundColor: '#211C15', borderWidth: 1,
                    borderColor: '#665536', padding: 13, borderRadius: 12, gap: 9 }}>
                    <Text style={{ color: '#E5C67C', fontWeight: '900', fontSize: 11 }}>COACH · OPTIONAL HELP</Text>
                    <Text style={{ color: '#F2E9DC', lineHeight: 20, fontSize: 13 }}>
                      {assistance.result.guidance}
                    </Text>
                    {assistance.result.suggestedActions.map((action, actionIndex) => (
                      <Text key={`${actionIndex}-${action}`} style={{ color: '#D8CFBD', lineHeight: 19, fontSize: 13 }}>
                        • {action}
                      </Text>
                    ))}
                    <Pressable onPress={() => void openPreparedWorkspace()} style={{ paddingVertical: 5 }}>
                      <Text style={{ color: '#E5C67C', fontWeight: '900', fontSize: 11 }}>
                        OPEN WORKSPACE & TOOLS →
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => setAssistance(null)} style={{ paddingVertical: 5 }}>
                      <Text style={{ color: '#AAA098', fontWeight: '800', fontSize: 11 }}>CLOSE SUGGESTION</Text>
                    </Pressable>
                    <Text style={{ color: '#968A77', fontSize: 11 }}>Suggestions only; no Move, sharing or records changed.</Text>
                  </View>
                )}
                {assistanceError?.item === nextPending.title && !assistingItem && !assistance && (
                  <Text style={{ color: '#C3B6A2', fontSize: 11 }}>{assistanceError.message}</Text>
                )}
              </View>
            )}
            {!goalComplete && pathReadyForReview && pathCurrent && (
              <Pressable accessibilityRole="button"
                onPress={() => requestMilestoneReview(pathCurrent)}
                style={{paddingVertical:7,alignItems:'center'}}>
                <Text style={{color:'#CDB780',fontSize:11,fontWeight:'800'}}>
                  ACTUALLY REACHED THIS MILESTONE? REVIEW IT (OPTIONAL) →
                </Text>
              </Pressable>
            )}
            {!goalComplete && !!nextPending && !!goalId && (
              <Pressable accessibilityRole="button" onPress={() => router.push({
                pathname: '/circle', params: {
                  shareGoalId: goalId, shareKind: 'help', shareMove: nextPending.title,
                },
              } as any)} style={{alignItems:'center',paddingVertical:8}}>
                <Text style={{color:'#E4C47D',fontWeight:'800',fontSize:12}}>
                  ASK SOMEONE FOR HELP WITH THIS MOVE →
                </Text>
              </Pressable>
            )}
            {!goalComplete && !nextPending && !pathReadyForReview && pathNeedsContinuation && (
              <Text style={{ color: '#CBB885', fontSize: 12, lineHeight: 18 }}>
                {isPractice ? 'Your ongoing Path is ready for another meaningful moment.' :
                  'Your planned milestones are finished. Confirm your destination or continue your Path below.'}
              </Text>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
              {journeyStyle !== 'checklist' && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFullPath }}
                onPress={() => setShowFullPath((old) => !old)} style={{ padding: 10 }}>
                <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 11 }}>
                  {showFullPath ? 'HIDE MILESTONES ↑' : 'VIEW MILESTONES ↓'}
                </Text>
              </Pressable>}
              <Pressable accessibilityRole="button" onPress={openPathBlocker} style={{ padding: 10 }}>
                <Text style={{ color: '#CFB77B', fontWeight: '800', fontSize: 11 }}>NEED ANOTHER WAY? →</Text>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" onPress={() => { if(goalId) router.push({pathname:'/circle',params:{focusPathId:goalId}} as any); }} style={{paddingVertical:8,alignItems:'center'}}>
              <Text style={{color:'#E9C568',fontWeight:'900',fontSize:12}}>MY PATH CIRCLE →</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setShowJourneyShare((old) => !old)}
              style={{ paddingVertical: 6, alignItems: 'center' }}>
              <Text style={{ color: '#BFB3A0', fontSize: 11, fontWeight: '800' }}>
                {showJourneyShare ? 'HIDE SHARING ↑' : 'SHARE THIS JOURNEY (OPTIONAL) ↓'}
              </Text>
            </Pressable>
            {showJourneyShare && (
              <View style={{ padding: 12, gap: 9, backgroundColor: '#1F1B15', borderRadius: 11 }}>
                <Text style={{ color: '#E1D7C6', fontSize: 12 }}>
                  Sharing is optional. Private WHY, notes, schedule and health details are excluded.
                </Text>
                <Pressable accessibilityRole="button" onPress={() => {
                  if (goalId) router.push({ pathname: '/circle', params: { shareGoalId: goalId,
                    shareKind: 'progress' } } as any);
                }} style={{ borderWidth: 1, borderColor: '#A58B50', borderRadius: 9, padding: 12, alignItems: 'center' }}>
                  <Text style={{ color: '#EFD18B', fontWeight: '900' }}>SHARE WITH MY CIRCLE →</Text>
                </Pressable>
                <Pressable onPress={() => setShareGoalName((v) => !v)} style={{ paddingVertical: 3 }}>
                  <Text style={{ color: '#EFE7D8' }}>{shareGoalName ? '☑' : '☐'} Include goal title</Text>
                </Pressable>
                <Pressable onPress={() => setShareJourneyProgress((v) => !v)} style={{ paddingVertical: 3 }}>
                  <Text style={{ color: '#EFE7D8' }}>{shareJourneyProgress ? '☑' : '☐'} Include confirmed milestones</Text>
                </Pressable>
                <Text style={{ color: '#D9CCB5', fontSize: 13 }}>{journeyShareText()}</Text>
                <Pressable accessibilityRole="button" onPress={() => void shareJourney()}
                  style={{ borderWidth: 1, borderColor: '#A58B50', borderRadius: 9, padding: 12, alignItems: 'center' }}>
                  <Text style={{ color: '#EFD18B', fontWeight: '900' }}>CHOOSE WHO TO SHARE WITH ↗</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
{showFullPath && journeyStyle !== 'checklist' && milestones.length > 0 && (
          <View style={{ marginTop: 12, marginBottom: 14, borderRadius: 16,
            backgroundColor: '#12110F', borderWidth: 1, borderColor: '#59482C', padding: 14, gap: 12 }}>
            <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 13, letterSpacing: 1.1 }}>
              YOUR MILESTONES · ACTUAL ACHIEVEMENTS
            </Text>
            <Pressable onPress={() => void changeAutoRoutine()} disabled={changingAutoRoutine}
              accessibilityRole="switch" accessibilityState={{ checked: autoRoutine, disabled: changingAutoRoutine }}
              style={{ borderWidth: 1, borderColor: '#54462B', borderRadius: 11, padding: 12 }}>
              <Text style={{ color: '#F0D06A', fontSize: 12, fontWeight: '800' }}>
                {autoRoutine ? '☑' : '☐'} COACH PREPARES ROUTINE MOVES
              </Text>
              <Text style={{ color: '#B7B7B7', fontSize: 12, marginTop: 5, lineHeight: 17 }}>
                Coach can prepare a future routine action, but never changes your schedule or starts a tool for you.
              </Text>
            </Pressable>
            {milestones.map((milestone, index) => {
              const done = milestone.status === 'completed';
              const active = milestone.status === 'active';
              const ready = readyToReviewMilestone?.id === milestone.id;
              return <View key={milestone.id} style={{ padding: 13, borderRadius: 12,
                borderWidth: 1, borderColor: done ? '#8C713E' : active ? '#C19C49' : '#464035',
                backgroundColor: active ? '#262014' : '#1A1916', gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                  <View style={{ width: 32, height: 32, borderRadius: 16,
                    alignItems: 'center', justifyContent: 'center',
                    backgroundColor: done ? '#DDBC60' : '#17140E', borderWidth: 1.5, borderColor: '#C69D43' }}>
                    <Text style={{ color: done ? '#1B170D' : '#F0D077', fontSize: 15, fontWeight: '900' }}>
                      {done ? '✓' : '◆'}
                    </Text>
                  </View>
                  <Text numberOfLines={2} style={{ flex: 1, color: '#F1E9DA', fontSize: 15, fontWeight: '800' }}>
                    {milestone.title}
                  </Text>
                  <Text style={{ color: done ? '#E9C568' : '#AFA187', fontSize: 10, fontWeight: '900' }}>
                    {done ? 'REACHED' : active ? 'CURRENT' : 'AHEAD'}
                  </Text>
                </View>
                {!!milestone.description && <Text style={{ color: '#BFB4A2', fontSize: 12, lineHeight: 18 }}>
                  {milestone.description}
                </Text>}
                {!!milestone.target_date && <Text style={{ color: '#AD9C7C', fontSize: 11 }}>
                  Target: {pathDateLabel(milestone.target_date)}
                </Text>}
                {ready && <Pressable accessibilityRole="button"
                  onPress={() => requestMilestoneReview(milestone)}
                  style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12 }}>
                  <Text style={{ color: '#E9C568', fontSize: 12, fontWeight: '900' }}>
                    REVIEW ACHIEVEMENT →
                  </Text>
                </Pressable>}
              </View>;
            })}
          </View>
        )}
{pathProgress.length > 0 && (
          <View style={{ marginTop: 12, marginHorizontal: 16, marginBottom: 14, padding: 16,
            borderRadius: 16, backgroundColor: '#141311', borderWidth: 1, borderColor: '#413728' }}>
            <Text style={{ color: '#D8B24A', fontWeight: '900', fontSize: 11, letterSpacing: 1.5, marginBottom: 6 }}>RECENT PROGRESS · PRIVATE</Text>
            <Text style={{ color: '#AAA399', fontSize: 12, lineHeight: 18, marginBottom: 10 }}>Your latest recorded results, lessons and blockers. Private unless you explicitly choose to share a message.</Text>
            {pathProgress.slice(0, showProgressHistory ? 20 : 3).map((entry) => (
              <View key={entry.id} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#373127' }}>
                <Text style={{ color: entry.entry_type === 'blocker' ? '#F0CB76' : '#D8B24A', fontSize: 10, fontWeight: '900', letterSpacing: 1 }}>
                  {String(entry.entry_type || 'note').toUpperCase()}
                  {entry.created_at && !Number.isNaN(new Date(entry.created_at).getTime()) ? ` · ${new Date(entry.created_at).toLocaleDateString()}` : ''}
                </Text>
                <Text style={{ color: '#F0ECE3', fontSize: 13, lineHeight: 20, marginTop: 6 }} numberOfLines={3}>{entry.content}</Text>
              </View>
            ))}
            {pathProgress.length > 3 && (
              <Pressable accessibilityRole="button" onPress={() => setShowProgressHistory((open) => !open)}
                style={{ marginTop: 5, paddingVertical: 10, alignItems: 'center' }}>
                <Text style={{ color: '#FFE08A', fontSize: 12, fontWeight: '900' }}>
                  {showProgressHistory ? 'SHOW RECENT THREE ↑' : `SEE RECENT ${pathProgress.length} ENTRIES ↓`}
                </Text>
              </Pressable>
            )}
            {pathProgress.some((entry) => entry.entry_type === 'blocker') && !!goalId && (
              <Pressable onPress={() => router.push({ pathname: '/circle', params: {
                shareGoalId: goalId, shareKind: 'help', shareMove: nextPending?.title ?? '',
              }} as any)} accessibilityRole="button" style={{ paddingVertical: 12, marginTop: 5 }}>
                <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '900' }}>ASK MY GOAL CIRCLE FOR HELP →</Text>
              </Pressable>
            )}
          </View>
        )}
{goalComplete && !isPractice && (
  <View
    style={{
      marginTop: 18,
      marginBottom: 18,
      padding: 18,
      borderWidth: 1,
      borderColor: '#D8B24A',
      borderRadius: 16,
      backgroundColor: '#111111',
    }}
  >
    <Text
      style={{
        color: '#D8B24A',
        fontSize: 13,
        fontWeight: '900',
        letterSpacing: 1.5,
        marginBottom: 8,
      }}
    >
      WHAT'S NEXT?
    </Text>

    <Text
      style={{
        color: '#FFFFFF',
        fontSize: 20,
        fontWeight: '800',
        marginBottom: 8,
      }}
    >
      You reached this goal.
    </Text>

    <Text
      style={{
        color: '#AAAAAA',
        fontSize: 14,
        lineHeight: 20,
      }}
    >
      This achievement stays yours. If you choose to continue, you'll create a separate Path and decide its direction.
    </Text>
    <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: '#3D3322', paddingTop: 12 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: outcomeResultOpen }}
        onPress={() => setOutcomeResultOpen(value => !value)} style={{ paddingVertical: 10 }}>
        <Text style={{ color: '#EBC674', fontWeight: '900', fontSize: 12 }}>
          {outcomeResultOpen ? 'CLOSE RESULT ENTRY ↑' : 'RECORD A FINISH RESULT +'}
        </Text>
      </Pressable>
      {outcomeResultOpen && <View style={{ gap: 9 }}>
        <Text style={{ color: '#C5B8A0', fontSize: 12, lineHeight: 18 }}>
          Optional. Enter your real finish time, distance, or result. Connected heart-rate and recovery data are not inferred here.
        </Text>
        <TextInput multiline maxLength={1200} value={outcomeResultDraft}
          onChangeText={setOutcomeResultDraft}
          accessibilityLabel="Actual finish result"
          placeholder="Example: 5K in 24:18 — felt strong at the finish"
          placeholderTextColor="#898070"
          style={{ minHeight: 69, borderWidth: 1, borderColor: '#6E552B', borderRadius: 10,
            padding: 11, fontSize: 13, lineHeight: 19, textAlignVertical: 'top', color: '#FFF5E2' }} />
        <Pressable accessibilityRole="button" disabled={!outcomeResultDraft.trim() || outcomeResultSaving}
          onPress={() => void saveOutcomeResult()}
          style={{ backgroundColor: '#D8B24A', paddingVertical: 12, borderRadius: 10,
            opacity: !outcomeResultDraft.trim() || outcomeResultSaving ? 0.5 : 1 }}>
          <Text style={{ color: '#1B1306', fontWeight: '900', textAlign: 'center', fontSize: 12 }}>
            {outcomeResultSaving ? 'SAVING...' : 'SAVE MY REAL RESULT'}
          </Text>
        </Pressable>
      </View>}
    </View>
    <View style={{ marginTop: 12, gap: 10 }}>
  <Pressable
  onPress={() => beginNextPath()}
    style={{
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 12,
      backgroundColor: '#D8B24A',
    }}
  >
    <Text
      style={{
        color: '#000000',
        fontWeight: '900',
        textAlign: 'center',
      }}
    >
      BUILD ON THIS
    </Text>
  </Pressable>

  <Pressable
  onPress={keepGoalGoing}
  >
    <Text
      style={{
        color: '#D8B24A',
        fontWeight: '900',
        textAlign: 'center',
      }}
    >
      PLAN AN ONGOING PATH
    </Text>
  </Pressable>

  <Pressable
  onPress={() => {
    router.back();
  }}
  style={{
      paddingVertical: 12,
    }}
  >
    <Text
      style={{
        color: '#888888',
        fontWeight: '700',
        textAlign: 'center',
      }}
    >
      I'M GOOD HERE ✓
    </Text>
  </Pressable>
</View>
  </View>
)}
        <Pressable accessibilityRole="button"
          accessibilityState={{ expanded: showMoveDetails }}
          onPress={() => setShowMoveDetails((open) => !open)}
          style={{ borderWidth: 1, borderColor: '#3D3525', borderRadius: 12, padding: 14, marginTop: 8, marginBottom: 10 }}>
          <Text style={{ color: '#E9C568', fontWeight: '900', fontSize: 13 }}>
            {showMoveDetails ? 'HIDE MOVE DETAILS, COACH & SCHEDULE ↑' : 'MOVE DETAILS, COACH & SCHEDULE ↓'}
          </Text>
          <Text style={{ color: '#AFA596', fontSize: 12, lineHeight: 18, marginTop: 4 }}>
            Checklist, additional coaching options, and your commitments
          </Text>
        </Pressable>
        {(showMoveDetails || !!coachMessage || !!adaptedMove || !!continuationDraft || (!nextPending && !goalComplete)) && (
        <View style={s.nextMoveCard}>
          {coachMessage && (
  <View
    style={{
      marginBottom: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: '#D8B24A',
      borderRadius: 16,
      backgroundColor: '#111111',
    }}
  >
    <Text
      style={{
        color: '#D8B24A',
        fontSize: 12,
        fontWeight: '900',
        letterSpacing: 2,
        marginBottom: 8,
      }}
    >
      GOAL'D IN COACH
    </Text>

    <Text
      style={{
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
        lineHeight: 23,
      }}
    >
      {coachMessage}
    </Text>
  </View>
)} 
{adaptationCompleted && (
  <View
    style={{
      marginBottom: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: '#D8B24A',
      borderRadius: 12,
    }}
  >
    <Text
      style={{
        color: '#FFFFFF',
        fontSize: 17,
        fontWeight: '800',
        marginBottom: 6,
      }}
    >
      YOU MADE PROGRESS TODAY
    </Text>

    <Text
      style={{
        color: '#E8E8E8',
        fontSize: 15,
        lineHeight: 21,
        marginBottom: 16,
      }}
    >
      Want to keep going, or call today's move complete?
    </Text>

  

    <Pressable
      onPress={() => {
        setAdaptationCompleted(false);
        setCoachMessage(
          "Good work. You adjusted, made progress, and stayed on your path."
        );
      }}
      style={{
        marginTop: 10,
        paddingVertical: 12,
        alignItems: 'center',
      }}
    >
      <Text
        style={{
          color: '#D8B24A',
          fontWeight: '800',
          fontSize: 15,
        }}
      >
        DONE FOR TODAY
      </Text>
    </Pressable>
  </View>
)} 
          <Text style={s.nextMoveLabel}>⚡  CURRENT MOVE</Text>

          {nextPending ? (
            <>
            <Text style={s.nextMoveTitle}>{displayedMoveTitle}</Text>
<Text style={s.nextMoveMeta}>
  {displayedMoveTiming.showEstimatedMinutes
    ? `ABOUT ${displayedMoveMinutes} MIN`
    : displayedMoveSteps.length > 0
    ? `${displayedMoveSteps.length} STEP${displayedMoveSteps.length === 1 ? '' : 'S'}`
    : 'READY WHEN YOU ARE'}
</Text>
{adaptedMove ? (
  <View style={{ marginTop: 12, borderWidth: 1, borderColor: '#D8B24A', borderRadius: 12, padding: 12, gap: 9 }}>
    <Text style={{ color: '#D8B24A', fontWeight: '900' }}>COACH SUGGESTION — NOT SAVED</Text>
    <Text style={{ color: '#C8C8C8', fontSize: 12 }}>Review this adjustment before it replaces your existing Next Move.</Text>
    <Pressable onPress={() => void approveAdjustedMove()} disabled={savingAdjustedMove}
      style={{ backgroundColor: '#D8B24A', paddingVertical: 12, borderRadius: 10, alignItems: 'center' }}>
      <Text style={{ color: '#111111', fontWeight: '900' }}>
        {savingAdjustedMove ? 'SAVING...' : 'APPROVE CHANGE ✓'}
      </Text>
    </Pressable>
    <Pressable onPress={() => { setAdaptedMove(null); setAdaptedCompletedSteps([]); }}
      style={{ paddingVertical: 10, alignItems: 'center' }}>
      <Text style={{ color: '#CFCFCF', fontWeight: '700' }}>KEEP ORIGINAL MOVE</Text>
    </Pressable>
  </View>
) : null}
{displayedMoveTiming.offerTimer && preparedWorkoutPreview && !adaptedMove ? (
  <Text style={{ color: '#BFB39B', marginTop: 9, fontSize: 12 }}>
    {Math.round(preparedWorkoutPreview.totalSeconds / 60)} min guided workout · timer stages prepared · heart rate optional · starts only when you press Start
  </Text>
) : null}
{/* The one main OPEN CURRENT MOVE button remains directly below YOUR PATH.
    Keep this expanded area for checklist, context, Coach and schedule only. */}
{displayedMoveSteps.length > 0 && (
  <Pressable onPress={() => setShowGoalCardChecklist((value) => !value)} style={{ paddingVertical: 12 }}>
    <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '800', textAlign: 'center' }}>
      {showGoalCardChecklist ? 'HIDE CHECKLIST' : `VIEW CHECKLIST · ${displayedCompletedCount}/${displayedMoveSteps.length}`}
    </Text>
  </Pressable>
)}
{showGoalCardChecklist && displayedMoveSteps.length > 0 ? (
  <View style={{ marginTop: 14 }}>
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          color: '#8E8E93',
          fontSize: 11,
          fontWeight: '900',
          letterSpacing: 1,
        }}
      >
        UP NEXT
      </Text>

      <Text
        style={{
          color: '#D8B24A',
          fontSize: 12,
          fontWeight: '900',
        }}
      >
        {displayedMoveProgress}% MOVE
      </Text>
    </View>
<Text
  style={{
    color: '#8E8E93',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 10,
  }}
>
  {displayedCompletedCount} of {displayedMoveSteps.length} actions complete
</Text>
    {displayedMoveSteps.map((step: string, index: number) => (
      <Pressable
  key={`${step}-${index}`}
  onPress={() => toggleNextMoveStep(step)}
  style={{
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  }}
>
       <Text
  style={{
    color: '#D8B24A',
    fontSize: 18,
    width: 22,
    marginRight: 8,
  }}
>
  {Array.isArray(nextPending?.completed_steps) &&
  nextPending.completed_steps.includes(step)
    ? '✓'
    : '○'}
</Text>

        <Text
          style={{
            flex: 1,
            color: '#D6D6D8',
            fontSize: 14,
            lineHeight: 20,
          }}
        >
          {step}
        </Text>
      </Pressable>
    ))}
{suggestedCompletedSteps.length > 0 && (
  <View style={{
    padding: 14,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#D8B24A',
    borderRadius: 12,
  }}>
    <Text style={{
      color: '#D8B24A',
      fontWeight: '700',
      marginBottom: 8,
    }}>
      GOAL'D IN RECOGNIZED YOUR PROGRESS
    </Text>

    {suggestedCompletedSteps.map((step) => (
      <Pressable
        key={step}
        onPress={async () => {
          await toggleNextMoveStep(step);
          setSuggestedCompletedSteps((current) =>
            current.filter((item) => item !== step)
          );
        }}
        style={{ paddingVertical: 8 }}
      >
        <Text style={{ color: '#FFFFFF' }}>
          ☐ {step}
        </Text>
      </Pressable>
    ))}

    <Text style={{ color: '#999999', fontSize: 12 }}>
      Tap each step to confirm you completed it.
    </Text>
  </View>
)}
{displayedMoveSteps.length > 0 &&
unfinishedDisplayedSteps.length === 0 ? (      <Text
        style={{
          color: '#D8B24A',
          fontWeight: '900',
          marginTop: 4,
        }}
      >
        ALL ACTIONS COMPLETE ✓
      </Text>
    ) : null}
{nextPending && !adaptedMove &&
  (displayedMoveSteps.length === 0 ||
    unfinishedDisplayedSteps.length === 0) ? (
  <Pressable
    onPress={() => completeMove(nextPending.id)}
    style={{
      marginTop: 12,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 12,
      backgroundColor: '#D8B24A',
    }}
  >
    <Text
      style={{
        color: '#000000',
        fontWeight: '900',
        textAlign: 'center',
      }}
    >
      COMPLETE MOVE ✓
    </Text>
  </Pressable>
) : null}
      </View>
) : null}
  
           
<Pressable onPress={() => setShowGoalCardCoachOptions((value) => !value)} style={{ paddingVertical: 11, alignItems: 'center' }}>
  <Text style={{ color: '#A6A6A6', fontWeight: '800', fontSize: 11 }}>
    {showGoalCardCoachOptions ? 'HIDE ADDITIONAL COACH OPTIONS' : 'MORE COACH OPTIONS'}
  </Text>
</Pressable>
{showGoalCardCoachOptions && (
  <>
<Pressable
  onPress={() => {
    setShowChangedMenu((current) => !current);
    setCoachInput('');
  }}
  style={{
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#D8B24A',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  }}
>
  <Text
    style={{
      color: '#D8B24A',
      fontWeight: '800',
      letterSpacing: 1,
      textAlign: 'center',
    }}
  >
    TELL GOALD IN
  </Text>
</Pressable>
{showChangedMenu && (
  <View
    style={{
      marginTop: 10,
      gap: 8,
    }}
  >
   
<View
  style={{
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8, }}>
  {[
  'I HAVE LESS TIME',
  'TOO DIFFICULT',
  'WRONG TIME',
  'SOMETHING CHANGED',
  "THIS ISN'T THE RIGHT MOVE",
].map((reason) => {
    const selected = coachInput === reason;
  
  return (
    <Pressable
      key={reason}
      onPress={() => setCoachInput(reason)}
      style={{
        borderWidth: 1,
        borderColor: selected ? '#D8B24A' : '#3A3426',
        backgroundColor: selected ? '#1A1812' : '#111111',
        borderRadius: 12,
        paddingVertical: 9,
        paddingHorizontal: 11,
      }}
    >
      <Text
        style={{
          color: selected ? '#D8B24A' : '#FFFFFF',
          fontSize: 14,
          fontWeight: '800',
        }}
      >
        {reason}
      </Text>
    </Pressable>
  );
})}
 </View>
<View
  style={{
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#3A3426',
    borderRadius: 14,
    backgroundColor: '#111111',
    padding: 12,
  }}
>
  <TextInput
    value={coachInput}
    onChangeText={setCoachInput}
    placeholder="Progress, a problem, something you learned, or anything that changed..."
    placeholderTextColor="#777777"
    multiline
    editable={!coachThinking}
    autoCapitalize="sentences"
    selectionColor="#D8B24A"
    returnKeyType="send"
    onSubmitEditing={submitCoachInput}
    style={{
      color: '#FFFFFF',
      fontSize: 16,
      lineHeight: 22,
      minHeight: 90,
      width: '100%',
      textAlignVertical: 'top',
    }}
  />

  <Pressable
    onPress={startCoachListening}
    disabled={coachThinking}
    style={{
      alignSelf: 'flex-end',
      paddingVertical: 8,
      paddingHorizontal: 10,
      marginTop: 4,
    }}
  >
    <Text
      style={{
        color: '#D8B24A',
        fontSize: 14,
        fontWeight: '900',
      }}
    >
      {coachListening ? '🎙 LISTENING...' : '🎙 SPEAK'}
    </Text>
  </Pressable>
</View>
<Pressable
  onPress={submitCoachInput}
  disabled={!coachInput.trim() || coachThinking}
  style={{
    marginTop: 10,
    backgroundColor:
      !coachInput.trim() || coachThinking ? '#3A3426' : '#D8B24A',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  }}
>
  <Text
    style={{
      color:
        !coachInput.trim() || coachThinking ? '#777777' : '#0B0B0B',
      fontWeight: '900',
      letterSpacing: 1,
    }}
  >
    {coachThinking ? 'THINKING...' : 'CONTINUE'}
  </Text>
</Pressable>
</View>
)}
{showPriorityMenu && (
  <View
    style={{
      marginTop: 10,
      gap: 8,
    }}
  >
    
  <Text
    style={{
      color: '#D9B84C',
      fontSize: 14,
      fontWeight: '900',
      letterSpacing: 1,
    }}
  >
    WHAT CHANGED?
  </Text>

  <TextInput
    value={coachInput}
    onChangeText={setCoachInput}
    placeholder="Tell me what's going on..."
    placeholderTextColor="#777777"
    multiline
    style={{
      color: '#FFFFFF',
      fontSize: 16,
      borderWidth: 1,
      borderColor: '#3A3426',
      borderRadius: 12,
      paddingVertical: 14,
      paddingHorizontal: 14,
      minHeight: 90,
      textAlignVertical: 'top',
    }}
  />

  <Pressable
  disabled={coachThinking}
    onPress={async() => {
  if (!coachInput.trim()) return;

  const response = coachInput.trim();
setCoachThinking(true);
let workspaceProgress: Array<{
  entry_type: string;
  content: string;
  created_at?: string;
}> = [];

if (workspaceMilestone?.id) {
  const { data: progressData, error: progressError } = await supabase
    .from('progress_entries')
    .select('entry_type, content, created_at')
    .eq('milestone_id', workspaceMilestone.id)
    .order('created_at', { ascending: true })
    .limit(20);

  if (progressError) {
    console.error(
      'Could not load workspace progress for coach:',
      progressError
    );
  } else {
    workspaceProgress = progressData ?? [];
  }
}
const aiResponse = await getGoalCoachResponse({
  goalId: goalId,
  goalTitle: goal?.title ?? "",
  nextMoveTitle: displayedMoveTitle ?? "",
  nextMoveMinutes: displayedMoveMinutes ?? null,
  milestones: milestones.map((m) => m.title),
  progressEntries: workspaceProgress,
  userMessage: response,
})
if (!aiResponse) {
  setCoachMessage(
    "I couldn't reach the coach right now. Your progress is still saved."
  );
  setCoachThinking(false);
  return;
}
console.log("GOAL COACH AI RESPONSE:", aiResponse);
if (aiResponse.proposedMove) {
setAdaptedMove({
  ...aiResponse.proposedMove,
  minutes: aiResponse.proposedMove.minutes ?? 10,
});
  setAdaptedCompletedSteps([]);
}
 setCoachMessage(aiResponse.message);
 setCoachThinking(false);

  setShowCoachInput(true);
  setCoachInput("");
  setShowMoveCheckMenu(true);
}}
    style={{
      borderWidth: 1,
      borderColor: '#D9B84C',
      borderRadius: 10,
      paddingVertical: 14,
      paddingHorizontal: 14,
      alignItems: 'center',
    }}
  >
    <Text
      style={{
        color: '#D9B84C',
        fontSize: 14,
        fontWeight: '900',
        letterSpacing: 1,
      }}
    >
     {coachThinking ? "COACHING..." : "TELL THE COACH"}
    </Text>
  </Pressable>
</View>
)}{showMoveCheckMenu && (
  <View
    style={{
      marginTop: 10,
      gap: 8,
    }}
  >
    <Text
      style={{
        color: '#D9B84C',
        fontSize: 14,
        fontWeight: '900',
        letterSpacing: 1,
        marginBottom: 4,
      }}
    >
      DOES THIS CURRENT MOVE STILL FIT?
    </Text>

    <Pressable
      onPress={() => {
        setShowMoveCheckMenu(false);
        setCoachMessage(
          `Good. Keep "${nextPending.title}" as your Next Move. Stay Goal'D In.`
        );
      }}
      style={{
        borderWidth: 1,
        borderColor: '#3A3426',
        borderRadius: 10,
        paddingVertical: 11,
        paddingHorizontal: 14,
      }}
    >
      <Text
        style={{
          color: '#FFFFFF',
          fontSize: 14,
          fontWeight: '700',
        }}
      >
        YES — KEEP THIS MOVE
      </Text>
    </Pressable>

    <Pressable
      onPress={() => {
  setShowMoveCheckMenu(false);
  setShowBetterMoveMenu(true);

  setCoachMessage(
    `Absolutely. What would make the Next Move better right now?`
  );
}}
      style={{
        borderWidth: 1,
        borderColor: '#3A3426',
        borderRadius: 10,
        paddingVertical: 11,
        paddingHorizontal: 14,
      }}
    >
      <Text
        style={{
          color: '#FFFFFF',
          fontSize: 14,
          fontWeight: '700',
        }}
      >
        NO — GIVE ME A BETTER MOVE
      </Text>
    </Pressable>
  </View>
)}
{showBetterMoveMenu && (
  <View
    style={{
      marginTop: 10,
      gap: 8,
    }}
  >
    <Text
      style={{
        color: '#D9B84C',
        fontSize: 14,
        fontWeight: '900',
        letterSpacing: 1,
        marginBottom: 4,
      }}
    >
      WHAT WOULD HELP?
    </Text>

    {[
      'MAKE IT SMALLER',
      'I HAVE LESS TIME',
      'MAKE IT EASIER TO START',
      'TRY A DIFFERENT APPROACH',
    ].map((option) => (
      <Pressable
        key={option}
        onPress={async () => {
  setShowBetterMoveMenu(false);
  setCoachThinking(true);

  try {
    const aiResponse = await getGoalCoachResponse({
      goalId: goalId,
      goalTitle: goal?.title ?? '',
      nextMoveTitle: nextPending?.title ?? '',
      nextMoveMinutes: nextPending?.estimated_minutes ?? null,
      userMessage: option,
    });

    console.log('GOAL COACH QUICK OPTION:', aiResponse);

    if (aiResponse?.proposedMove) {
  setAdaptedMove({
    ...aiResponse.proposedMove,
    minutes: aiResponse.proposedMove.minutes ?? 10,
  });
     
      setAdaptedCompletedSteps([]);
    }

    setCoachMessage(aiResponse?.message ?? "");
    if (aiResponse?.action === 'RESCHEDULE') {
  setShowReminderMenu(true);
}
  } catch (error) {
    console.error('GOAL COACH QUICK OPTION ERROR:', error);
    setCoachMessage(
      "I couldn't adjust that move right now. Try again."
    );
  } finally {
    setCoachThinking(false);
  }
}}
        style={{
          borderWidth: 1,
          borderColor: '#3A3426',
          borderRadius: 10,
          paddingVertical: 11,
          paddingHorizontal: 14,
        }}
      >
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: 14,
            fontWeight: '700',
          }}
        >
          {option}
        </Text>
      </Pressable>
    ))}
  </View>
)}
  </>
)}
{/* A guided activity timer belongs in the milestone workspace.
    Existing timer state stays untouched during this UI cleanup. */}
<Pressable
  style={[s.secondaryActionButton, { marginTop: 12 }]}
  onPress={() => {
    if (showReminderMenu) cancelScheduleEditing();
    setShowReminderMenu(!showReminderMenu);
  }}>
  <Text style={s.secondaryActionText}>{showReminderMenu ? 'HIDE SCHEDULE' : 'VIEW / EDIT COMMITMENTS'}</Text>
</Pressable>
{showReminderMenu && (
  <View style={s.reminderMenu}>
    <Text style={s.reminderTitle}>YOUR REPEATING SCHEDULE</Text>
    {savedSchedule && !showScheduleBuilder && (
      <View style={{ marginTop: 12, gap: 8 }}>
        {savedSchedule.dayTimes.map((item) => (
          <View key={item.day} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ color: '#D8B24A', fontWeight: '900' }}>{WEEKDAY_NAMES[item.day - 1]}</Text>
            <Text style={{ color: '#FFFFFF', flex: 1, textAlign: 'right' }}>
              {item.times.length ? item.times.map(clockLabel).join(' · ') : 'Time not set'}
            </Text>
          </View>
        ))}
        <Pressable onPress={startScheduleEditing} style={{ marginTop: 12, paddingVertical: 12 }}>
          <Text style={{ color: '#D8B24A', fontWeight: '900', textAlign: 'center' }}>EDIT SCHEDULE →</Text>
        </Pressable>
      </View>
    )}
    {!savedSchedule && !showScheduleBuilder && (
      <>
        <Text style={{ color: '#A9A9A9', marginTop: 8, lineHeight: 20 }}>
          No repeating schedule found for this goal. Add one if you'd like reminders.
        </Text>
        <Pressable onPress={startScheduleEditing} style={[s.primaryButton, { marginTop: 12 }]}>
          <Text style={s.primaryButtonText}>+ MAKE A SCHEDULE</Text>
        </Pressable>
      </>
    )}
    {showScheduleBuilder && (
      <View style={s.scheduleBuilder}>
        <Text style={s.sectionTitle}>CHOOSE YOUR DAYS</Text>
        {legacyScheduleUntracked && (
          <Text style={{ color: '#C7AF76', fontSize: 12, lineHeight: 18, marginTop: 10 }}>
            This schedule was recovered from your goal setup. Reminders created before this update can't be identified safely; changing it may leave an older alert active.
          </Text>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
          {['S','M','T','W','T','F','S'].map((label, idx) => {
            const day = idx + 1;
            const active = editingDayTimes.some((item) => item.day === day);
            return (
              <Pressable key={day} onPress={() => setEditingDayTimes((current) =>
                active ? current.filter((item) => item.day !== day)
                  : [...current, {day, times: []}].sort((a,b) => a.day - b.day)
              )} style={{ paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#D8B24A', backgroundColor: active ? '#D8B24A' : '#111111', marginRight: 8, marginBottom: 8 }}>
                <Text style={{ color: active ? '#0B0B0B' : '#D8B24A', fontWeight: '900' }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        {editingDayTimes.map((item) => (
          <View key={item.day} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#3A321F' }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '900', marginBottom: 10 }}>
              {WEEKDAY_NAMES[item.day - 1]}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {item.times.map((time) => (
                <Pressable key={time} onPress={() => setEditingDayTimes((current) => current.map((entry) =>
                  entry.day === item.day ? {...entry, times: entry.times.filter((t) => t !== time)} : entry
                ))} style={{ borderWidth: 1, borderColor: '#55482F', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10 }}>
                  <Text style={{ color: '#D8B24A', fontWeight: '800' }}>{clockLabel(time)} ×</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => {
              setActiveReminderDay(item.day);
              setPendingTime(defaultTimePickerDate());
              setShowCustomPicker(true);
            }} style={{ marginTop: 10, paddingVertical: 10 }}>
              <Text style={{ color: '#D8B24A', fontWeight: '900' }}>+ ADD TIME</Text>
            </Pressable>
          </View>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
          <Pressable onPress={cancelScheduleEditing} disabled={savingReminder} style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
            <Text style={{ color: '#A9A9A9', fontWeight: '900' }}>CANCEL</Text>
          </Pressable>
          <Pressable onPress={saveMoveSchedule} disabled={savingReminder} style={{ backgroundColor: '#D8B24A', paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12 }}>
            <Text style={{ color: '#0B0B0B', fontWeight: '900' }}>{savingReminder ? 'SAVING...' : 'SAVE SCHEDULE'}</Text>
          </Pressable>
        </View>
        <GoalTimePicker show={showCustomPicker} showDate={false} initialDate={pendingTime}
          addedTimes={activeReminderDay !== null ? editingDayTimes.find((item) => item.day === activeReminderDay)?.times.map(clockLabel) ?? [] : []}
          onCancel={() => { setActiveReminderDay(null); setShowCustomPicker(false); }}
          onAdd={addSelectedTimeFromDate} />
      </View>
    )}
  </View>
)}
              

            </>
          ) : (
            <View
              style={{
                paddingVertical: 14,
                paddingHorizontal: 4,
                gap: 9,
              }}
            >
              <Text style={{ color: '#D8B24A', fontWeight: '900', fontSize: 15 }}>
                {goalComplete ? 'GOAL ACHIEVED ✓' : hasCompletedMove ? 'MOVE COMPLETE ✓' : 'CURRENT MOVE NEEDED'}
              </Text>
              <Text style={{ color: '#D6D6D8', lineHeight: 22, fontSize: 14 }}>
                {goalComplete
                  ? 'This goal is recorded as completed.'
                  : readyToReviewMilestone
                    ? `The planned actions for "${readyToReviewMilestone.title}" are finished. Only you can say whether the milestone has been achieved.`
                    : hasCompletedMove
                      ? 'That Move is finished. Your milestone and goal remain in progress until you confirm the outcome.'
                      : 'Your Path is still in progress. Choose a useful next action when you are ready.'}
              </Text>
              {!goalComplete && readyToReviewMilestone && !reviewDeferred ? (
                <View style={{ marginTop: 12, gap: 10 }}>
                  <Text style={{ color: '#D8B24A', fontWeight: '900', fontSize: 12, letterSpacing: 1 }}>
                    YOUR NEXT DECISION
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Review milestone: ${readyToReviewMilestone.title}`}
                    onPress={() => requestMilestoneReview(readyToReviewMilestone)}
                    style={{ backgroundColor: '#D8B24A', paddingVertical: 15, borderRadius: 12, alignItems: 'center' }}>
                    <Text style={{ color: '#0B0B0B', fontWeight: '900', fontSize: 14 }}>
                      REVIEW MILESTONE →
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setReviewDeferredMilestoneId(readyToReviewMilestone.id)}
                    style={{ paddingVertical: 11, alignItems: 'center' }}>
                    <Text style={{ color: '#D8B24A', fontWeight: '800', fontSize: 12 }}>
                      NOT THERE YET — KEEP WORKING
                    </Text>
                  </Pressable>
                </View>
              ) : !goalComplete && milestones.some((m) => m.status === 'active') ? (
                <View style={{ marginTop: 8, gap: 12 }}>
                  <Text style={{ color: '#D8B24A', fontWeight: '900' }}>CONTINUE THIS MILESTONE</Text>
                  <Text style={{ color: '#C7C7C7', fontSize: 13, lineHeight: 19 }}>
                    {hasCompletedMove
                      ? 'Your milestone is still in progress. The Coach can suggest one useful Move based on what you have done, or you can write your own.'
                      : 'Your milestone needs a first Move. Ask the Coach for a useful action, or write one yourself.'}
                  </Text>
                  {reviewDeferred && readyToReviewMilestone ? (
                    <Pressable accessibilityRole="button" onPress={() => requestMilestoneReview(readyToReviewMilestone)}
                      style={{ paddingVertical: 7, alignItems: 'center' }}>
                      <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '800' }}>REVIEW MILESTONE INSTEAD →</Text>
                    </Pressable>
                  ) : null}
                  <TextInput
                    value={continuationNote}
                    onChangeText={setContinuationNote}
                    placeholder="Anything the Coach should consider? (optional)"
                    placeholderTextColor="#8E8E93"
                    multiline
                    style={{ color: '#FFFFFF', borderWidth: 1, borderColor: '#3A3426', borderRadius: 10, padding: 11, minHeight: 55 }}
                  />
                  <Pressable
                    onPress={() => void askCoachForContinuation()}
                    disabled={continuationLoading || continuationSaving}
                    style={{ backgroundColor: '#D8B24A', paddingVertical: 13, borderRadius: 11, alignItems: 'center' }}>
                    <Text style={{ color: '#111111', fontWeight: '900' }}>
                      {continuationLoading ? 'COACH THINKING...' : 'SUGGEST MY CURRENT MOVE →'}
                    </Text>
                  </Pressable>
                  <Pressable disabled={continuationLoading || continuationSaving} onPress={() => { setContinuationDraft({title: '', steps: [], minutes: null}); setContinuationError(null); setContinuationDraftMessage(''); }}
                    style={{ paddingVertical: 9, alignItems: 'center' }}>
                    <Text style={{ color: '#D8B24A', fontWeight: '800' }}>WRITE MY OWN CURRENT MOVE</Text>
                  </Pressable>
                  {continuationError ? <Text style={{ color: '#EDB7A9', lineHeight: 19 }}>{continuationError}</Text> : null}
                  {continuationDraft ? (
                    <View style={{ borderWidth: 1, borderColor: '#65512A', borderRadius: 12, padding: 13, gap: 9 }}>
                      <Text style={{ color: '#D8B24A', fontWeight: '900' }}>REVIEW BEFORE SAVING</Text>
                      <Text style={{ color: '#B5B5B5', fontSize: 12 }}>You can edit this suggestion. Nothing is added until you approve it.</Text>
                      {!!continuationDraftMessage && <Text style={{color:'#F1D8A0',fontSize:13,lineHeight:19}}>{continuationDraftMessage}</Text>}
                      <Text style={{ color: '#B5B5B5', fontSize: 12 }}>Next Move title</Text>
                      <TextInput
                        value={continuationDraft.title} editable={!continuationLoading && !continuationSaving}
                        onChangeText={(title) => setContinuationDraft((draft) => draft ? {...draft, title} : draft)}
                        placeholder="What should you do next?"
                        placeholderTextColor="#777777"
                        style={{ color: '#FFFFFF', borderWidth: 1, borderColor: '#65512A', borderRadius: 9, padding: 10 }}
                      />
                      <Text style={{ color: '#B5B5B5', fontSize: 12 }}>Steps — one per line (optional)</Text>
                      <TextInput
                        value={continuationDraft.steps.join('\n')} editable={!continuationLoading && !continuationSaving}
                        onChangeText={(value) => setContinuationDraft((draft) => draft ? {...draft, steps: value.split('\n').slice(0, 6)} : draft)}
                        multiline
                        placeholder="First action\nSecond action"
                        placeholderTextColor="#777777"
                        style={{ color: '#FFFFFF', borderWidth: 1, borderColor: '#65512A', borderRadius: 9, padding: 10, minHeight: 72, textAlignVertical: 'top' }}
                      />
                      <Pressable onPress={() => void askCoachForContinuation(continuationDraft)} disabled={continuationLoading || continuationSaving || !continuationDraft.title.trim()}
                        style={{borderWidth:1,borderColor:'#806735',borderRadius:10,padding:12,alignItems:'center'}}>
                        <Text style={{color:'#D8B24A',fontWeight:'900'}}>{continuationLoading ? 'COACH IS WORKING...' : 'ASK COACH TO DEVELOP MY MOVE'}</Text>
                      </Pressable>
                      <Pressable onPress={() => void saveContinuation()}
                        disabled={continuationLoading || continuationSaving || !continuationDraft.title.trim()}
                        style={{ backgroundColor: continuationDraft.title.trim() ? '#D8B24A' : '#444444', paddingVertical: 12, borderRadius: 10, alignItems: 'center' }}>
                        <Text style={{ color: continuationDraft.title.trim() ? '#111111' : '#CCCCCC', fontWeight: '900' }}>
                          {continuationSaving ? 'SAVING...' : 'APPROVE & SAVE CURRENT MOVE ✓'}
                        </Text>
                      </Pressable>
                      <Pressable onPress={() => setContinuationDraft(null)} disabled={continuationLoading || continuationSaving}
                        style={{ paddingVertical: 10, alignItems: 'center' }}>
                        <Text style={{ color: '#CCCCCC', fontWeight: '700' }}>NOT NOW</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          )}
        </View>
        )}
        
          {pathNeedsContinuation && (
            <View style={{ marginTop: 18, borderWidth: 1, borderColor: '#6C562D', backgroundColor: '#17150F', borderRadius: 16, padding: 16, gap: 11 }}>
              <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '900', letterSpacing: 1.5 }}>HAVE TIME RIGHT NOW?</Text>
              <Text style={{ color: '#FFFFFF', fontSize: 19, fontWeight: '900' }}>One useful Current Move. Not a whole new plan.</Text>
              {!showQuickPanel ? (
                <Pressable onPress={() => { setShowQuickPanel(true); setQuickError(null); }}
                  style={{ backgroundColor: '#D8B24A', padding: 14, borderRadius: 12, alignItems: 'center' }}>
                  <Text style={{ color: '#141414', fontWeight: '900' }}>GIVE ME A PUSH NOW →</Text>
                </Pressable>
              ) : (
                <View style={{ gap: 10 }}>
                  <Text style={{ color: '#E8E8E8', fontSize: 13 }}>How many minutes do you want for the main activity?</Text>
                  <TextInput value={quickMinutes} onChangeText={(value) => { setQuickMinutes(value.replace(/[^0-9]/g, '')); setQuickDraft(null); }}
                    keyboardType="number-pad" accessibilityLabel="Minutes for today's activity"
                    placeholder="5" placeholderTextColor="#777777"
                    style={{ color: '#FFFFFF', borderWidth: 1, borderColor: '#6C562D', borderRadius: 10, padding: 11 }} />
                  <Text style={{ color: '#AFAFAF', fontSize: 12 }}>Tell the Coach what you feel ready for. Your current situation matters more than an old blocker.</Text>
                  <TextInput value={quickRequest} onChangeText={(value) => { setQuickRequest(value); setQuickDraft(null); }}
                    multiline placeholder="I feel good, and I want to do something right now..." placeholderTextColor="#777777"
                    style={{ color: '#FFFFFF', borderWidth: 1, borderColor: '#6C562D', borderRadius: 10, padding: 11, minHeight: 60, textAlignVertical: 'top' }} />
                  <Pressable onPress={() => void suggestSomethingNow()} disabled={quickThinking || pathSaving}
                    style={{ backgroundColor: '#D8B24A', padding: 13, borderRadius: 10, alignItems: 'center', opacity: quickThinking ? 0.6 : 1 }}>
                    <Text style={{ color: '#111111', fontWeight: '900' }}>{quickThinking ? 'COACH THINKING...' : 'SUGGEST MY ACTIVITY →'}</Text>
                  </Pressable>
                  {quickError ? <Text style={{ color: '#F1B8A9', lineHeight: 19 }}>{quickError}</Text> : null}
                  {quickDraft ? (
                    <View style={{ borderWidth: 1, borderColor: '#725D30', backgroundColor: '#242018', padding: 13, borderRadius: 12, gap: 9 }}>
                      <Text style={{ color: '#F0D06A', fontWeight: '900', fontSize: 12 }}>YOUR CURRENT MOVE — REVIEW FIRST</Text>
                      <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 17 }}>{quickDraft.moves[0]?.title}</Text>
                      {quickTotalMinutes ? <Text style={{ color: '#E1C886', fontSize: 12 }}>Suggested timer: {quickTotalMinutes} minutes total, including warm-up and cooldown where applicable</Text> : null}
                      {quickDraft.moves[0]?.steps.map((step, index) => (
                        <Text key={`${index}-${step}`} style={{ color: '#D5D5D5', fontSize: 13, lineHeight: 19 }}>• {step}</Text>
                      ))}
                      {quickCoachNote ? <Text style={{ color: '#BBB4A2', fontSize: 12, lineHeight: 18 }}>{quickCoachNote}</Text> : null}
                      <Text style={{ color: '#AFAFAF', fontSize: 11, lineHeight: 17 }}>Nothing has been saved. Approving creates one current milestone and Next Move, then opens its Workspace. Starting a timer is a separate choice.</Text>
                      <Pressable disabled={pathSaving} onPress={() => void saveNewMilestones({ quickDraft, openWorkspace: true })}
                        style={{ backgroundColor: '#D8B24A', padding: 13, alignItems: 'center', borderRadius: 10, opacity: pathSaving ? 0.6 : 1 }}>
                        <Text style={{ color: '#111111', fontWeight: '900' }}>{pathSaving ? 'SAVING...' : 'APPROVE NEW MILESTONES →'}</Text>
                      </Pressable>
                      <Pressable onPress={() => setQuickDraft(null)} style={{ padding: 8, alignItems: 'center' }}>
                        <Text style={{ color: '#C9C9C9' }}>TRY A DIFFERENT ACTIVITY</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  <Text style={{ color: '#999999', fontSize: 11, lineHeight: 17 }}>Want to add Friday to your repeating schedule? Use VIEW / EDIT COMMITMENTS separately. No days, reminders, sharing or tracking permissions are changed by this suggestion.</Text>
                  <Pressable onPress={() => { setShowQuickPanel(false); setQuickDraft(null); }} style={{ padding: 8, alignItems: 'center' }}>
                    <Text style={{ color: '#C8C8C8', fontWeight: '700' }}>NOT NOW / SHOW MY PATH</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}
          {pathNeedsContinuation && !showQuickPanel && (
            <View style={{ marginTop: 18, padding: 18, borderWidth: 1, borderColor: '#D8B24A', borderRadius: 16, backgroundColor: '#15130F', gap: 12 }}>
              <Text style={{ color: '#D8B24A', fontWeight: '900', fontSize: 15 }}>YOUR PATH CONTINUES →</Text>
              {pathDraft && (
                <Pressable onPress={() => setShowPathContext((v) => !v)}
                  style={{ alignSelf: 'flex-start', paddingVertical: 5, paddingRight: 12 }}>
                  <Text style={{ color: '#E2C078', fontWeight: '900', fontSize: 12 }}>
                    {showPathContext ? 'HIDE PLANNING CHOICES ↑' : 'CHANGE MY ANSWERS OR REBUILD ↗'}
                  </Text>
                </Pressable>
              )}
              {(!pathDraft || showPathContext) && (
                <>
              <Text style={{ color: '#FFFFFF', lineHeight: 21 }}>
                {isPractice
                  ? 'That meaningful occasion is in your history. Ready to prepare for the next one?'
                  : 'Your planned milestones are complete, but your goal has not been confirmed achieved. Let’s build the next part of your journey.'}
              </Text>
              {!!savedSchedule?.dayTimes.length && (
                <Text style={{ color: '#CBB77F', fontSize: 12, lineHeight: 18 }}>
                  Your chosen schedule: {savedSchedule.dayTimes.map((item) =>
                    `${WEEKDAY_NAMES[item.day - 1]} ${item.times.map(clockLabel).join(', ')}`).join(' · ')}
                </Text>
              )}
              <TextInput
                value={pathPreference}
                onChangeText={setPathPreference}
                placeholder="Anything new the Coach should consider? (optional)"
                placeholderTextColor="#777777"
                multiline
                style={{ borderWidth: 1, borderColor: '#5C4C2F', borderRadius: 9, padding: 10, color: '#FFFFFF', minHeight: 46 }}
              />
              <Pressable onPress={() => setAllowPublicResearch((current) => !current)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 6 }}>
                <Text style={{ color: allowPublicResearch ? '#D8B24A' : '#999999', fontSize: 17 }}>{allowPublicResearch ? '☑' : '☐'}</Text>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ color: '#D8B24A', fontWeight: '800', fontSize: 12 }}>USE OPTIONAL PUBLIC WEB RESEARCH</Text>
                  <Text style={{ color: '#9A9A9A', fontSize: 11, lineHeight: 16 }}>If a search service is configured, share only this goal's title with the search provider to retrieve source links. Your WHY, progress and Circle aren't sent. Off by default.</Text>
                </View>
              </Pressable>
              <Pressable onPress={() => void suggestNextMilestones()} disabled={pathThinking || pathSaving}
                style={{ backgroundColor: '#D8B24A', padding: 14, borderRadius: 11, alignItems: 'center', opacity: pathThinking || pathSaving ? 0.7 : 1 }}>
                <Text style={{ fontWeight: '900', color: '#111111' }}>
                  {pathThinking ? 'COACH BUILDING...' : (isPractice ? 'SUGGEST NEXT OCCASION →' : 'BUILD MY NEXT MILESTONES →')}
                </Text>
              </Pressable>
              {(readinessPromptVisible || kneeReadiness) && !isPractice && (
                <View style={{ padding: 14, borderRadius: 14, backgroundColor: '#242018', borderWidth: 1, borderColor: '#8A703A', gap: 9 }}>
                  <Text style={{ color: '#F0D06A', fontWeight: '900', fontSize: 13 }}>ONE QUICK CHECK-IN</Text>
                  <Text style={{ color: '#F4F4F4', fontSize: 15, lineHeight: 21 }}>You mentioned knee pain earlier. How is it affecting you now?</Text>
                  {([
                    ['still', 'It still bothers me'],
                    ['better', 'It feels better now'],
                    ['unsure', "I'm not sure yet"],
                  ] as const).map(([value, label]) => (
                    <Pressable key={value} onPress={() => {setKneeReadiness(value); setPathError(null);}}
                      style={{ borderRadius: 10, padding: 11, backgroundColor: kneeReadiness === value ? '#D8B24A' : '#181818', borderWidth: 1, borderColor: kneeReadiness === value ? '#D8B24A' : '#555046' }}>
                      <Text style={{ color: kneeReadiness === value ? '#111111' : '#ECECEC', fontWeight: '800' }}>{kneeReadiness === value ? '✓  ' : ''}{label}</Text>
                    </Pressable>
                  ))}
                  <Text style={{ color: '#ADADAD', fontSize: 11, lineHeight: 17 }}>This helps personalize the proposal; it doesn't diagnose an injury or change your schedule. Medical guidance may be important if pain persists or is concerning.</Text>
                </View>
              )}
              <Pressable onPress={startManualMilestone} disabled={pathThinking || pathSaving} style={{ padding: 9, alignItems: 'center' }}>
                <Text style={{ color: '#D8B24A', fontWeight: '800' }}>WRITE MY OWN NEXT MILESTONE</Text>
              </Pressable>
              {!isPractice && (
                <Pressable onPress={confirmActualGoalOutcome} disabled={outcomeSaving || pathSaving}
                  style={{ alignItems: 'center', paddingVertical: 8 }}>
                  <Text style={{ color: '#A8A8A8', fontWeight: '800', fontSize: 12 }}>
                    {outcomeSaving ? 'CONFIRMING OUTCOME...' : 'I ACTUALLY ACHIEVED MY ORIGINAL GOAL ✓'}
                  </Text>
                </Pressable>
              )}
                </>
              )}
              {pathError ? <Text style={{ color: '#EAB6A8', lineHeight: 19 }}>{pathError}</Text> : null}
              {pathDraft && (
                <View style={{ gap: 10, borderTopWidth: 1, borderColor: '#5B4C2E', paddingTop: 14 }}>
                  <Text style={{ color: '#D8B24A', fontWeight: '900', letterSpacing: 1.5, fontSize: 12 }}>YOUR NEXT CHAPTER</Text>
                  <Text style={{ color: '#FFFFFF', fontSize: 23, fontWeight: '900', lineHeight: 29 }}>Your next chapter, at a glance.</Text>
                  <Text style={{ color: '#BEBEBE', fontSize: 12 }}>Your progress remains saved. Review the stages, then decide what belongs in your Path.</Text>
                  <View style={{ backgroundColor: '#211D14', borderRadius: 14, borderWidth: 1, borderColor: '#67532A', padding: 13, gap: 6 }}>
                    <Text style={{ color: '#E9C978', fontSize: 11, fontWeight: '900', letterSpacing: 1 }}>WHAT COMES FIRST</Text>
                    <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '800' }}>
                      {pathDraft.find((_, i) => selectedPathPhases.includes(i))?.moves[0]?.title ?? 'Choose your next action'}
                    </Text>
                    <Text style={{ color: '#BEB6A5', fontSize: 12 }}>
                      {selectedPathPhases.length} of {pathDraft.length} stages selected · Nothing is saved yet
                    </Text>
                    {!isPractice && (
                      <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '800' }}>
                        Finish line: {goal?.title}
                      </Text>
                    )}
                  </View>
                  {!!pathSummary && (
                    <Pressable onPress={() => setShowPathSummary((v) => !v)} style={{ paddingVertical: 5 }}>
                      <Text style={{ color: '#CFCFCF', fontSize: 13, lineHeight: 20 }} numberOfLines={showPathSummary ? undefined : 2}>{pathSummary}</Text>
                      {pathSummary.length > 120 && <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '800', marginTop: 5 }}>{showPathSummary ? 'SHOW LESS' : 'READ COACH REASONING ↓'}</Text>}
                    </Pressable>
                  )}
                  <Text style={{ color: '#AFAFAF', fontSize: 12, lineHeight: 18 }}>
                    Select what fits. Open a stage only if you'd like to change it. Nothing is saved or scheduled until you approve.
                  </Text>
                  {pathDraft.map((phase, i) => {
                    const chosen = selectedPathPhases.includes(i);
                    const expanded = expandedPathPhase === i;
                    return (
                      <View key={i} style={{ borderWidth: 1, borderColor: chosen ? '#8B743D' : '#373737', borderRadius: 15, padding: 14, gap: 9, backgroundColor: chosen ? '#191710' : '#141414' }}>
                        <Pressable onPress={() => setSelectedPathPhases((current) => current.includes(i) ? current.filter((value) => value !== i) : [...current, i])}>
                          <Text style={{ color: chosen ? '#E5C36F' : '#999999', fontWeight: '900', fontSize: 16, lineHeight: 22 }}>
                            {chosen ? '◉' : '○'}   {String(i + 1).padStart(2, '0')}  {phase.title?.replace(/^(?:phase\s*\d+\s*[:.-]\s*)/i, '') || 'Untitled milestone'}
                          </Text>
                        </Pressable>
                        <Text style={{ color: '#B9B9B9', fontSize: 13, lineHeight: 18 }} numberOfLines={expanded ? undefined : 2}>
                          {phase.description || 'A meaningful next stage'}
                        </Text>
                        <Text style={{ color: '#CEAD61', fontSize: 11, fontWeight: '800' }}>{phase.moves.length} NEXT MOVE{phase.moves.length === 1 ? '' : 'S'} · FIRST: {phase.moves[0]?.title ?? 'To be decided'}</Text>
                        <Pressable onPress={() => setExpandedPathPhase(expanded ? null : i)} style={{ paddingVertical: 6 }}>
                          <Text style={{ color: '#D8B24A', fontWeight: '800', fontSize: 12 }}>
                            {expanded ? 'HIDE DETAILS' : 'VIEW / EDIT DETAILS'}
                          </Text>
                        </Pressable>
                        {expanded && (
                          <View style={{ gap: 8 }}>
                            <Text style={{ color: '#AAAAAA', fontSize: 12 }}>Milestone</Text>
                            <TextInput value={phase.title} editable={!pathThinking && !pathSaving} onChangeText={(title) => editPathPhase(i, (item) => ({...item,title}))}
                              style={{ borderWidth: 1, borderColor: '#65512A', color: '#FFFFFF', padding: 9, borderRadius: 8 }} />
                            <Text style={{ color: '#AAAAAA', fontSize: 12 }}>Purpose</Text>
                            <TextInput value={phase.description} editable={!pathThinking && !pathSaving} onChangeText={(description) => editPathPhase(i, (item) => ({...item,description}))}
                              multiline style={{ borderWidth: 1, borderColor: '#65512A', color: '#FFFFFF', padding: 9, borderRadius: 8 }} />
                            {phase.moves.map((move, j) => (
                              <View key={j} style={{ borderTopWidth: 1, borderColor: '#3B3323', paddingTop: 9, gap: 7 }}>
                                <Text style={{ color: '#D8B24A', fontSize: 12, fontWeight: '800' }}>MOVE {j + 1}</Text>
                                <TextInput value={move.title} editable={!pathThinking && !pathSaving} onChangeText={(title) => editPathPhase(i, (item) => ({
                                  ...item, moves: item.moves.map((old, k) => k === j ? {...old,title} : old),
                                }))} style={{ borderWidth: 1, borderColor: '#65512A', color: '#FFFFFF', padding: 9, borderRadius: 8 }} />
                                <Text style={{ color: '#AAAAAA', fontSize: 12 }}>Steps (one per line)</Text>
                                <TextInput value={move.steps.join('\n')} editable={!pathThinking && !pathSaving} multiline
                                  onChangeText={(value) => editPathPhase(i, (item) => ({
                                    ...item, moves: item.moves.map((old, k) => k === j ? {...old,steps:value.split('\n').slice(0, 6)} : old),
                                  }))}
                                  style={{ borderWidth: 1, borderColor: '#65512A', color: '#FFFFFF', padding: 9, borderRadius: 8, minHeight: 50, textAlignVertical: 'top' }} />
                              </View>
                            ))}
                            <Pressable onPress={() => void askCoachForMilestoneDraft(i)} disabled={pathThinking || pathSaving || !phase.title.trim()}
                              style={{borderWidth:1,borderColor:'#806735',borderRadius:10,padding:12,alignItems:'center',opacity:phase.title.trim()?1:0.5}}>
                              <Text style={{color:'#D8B24A',fontWeight:'900'}}>{pathThinking ? 'COACH IS WORKING...' : 'ASK COACH TO DEVELOP THIS MILESTONE'}</Text>
                            </Pressable>
                            {draftCoachNote?.index===i && <Text style={{color:'#F1D8A0',fontSize:13,lineHeight:19}}>{draftCoachNote.text}</Text>}
                          </View>
                        )}
                      </View>
                    );
                  })}
                  {pathScheduleAdvice && (
                    <View style={{ backgroundColor: '#211E18', borderRadius: 13, padding: 12, borderWidth: 1, borderColor: '#554628', gap: 7 }}>
                      <Pressable onPress={() => setShowScheduleReason((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Text style={{ color: '#D8B24A', fontSize: 20 }}>◷</Text>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={{ color: '#E3C77D', fontWeight: '900', fontSize: 11, letterSpacing: 1 }}>COACHING YOUR SCHEDULE</Text>
                          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>{pathScheduleAdvice.headline}</Text>
                        </View>
                        <Text style={{ color: '#D8B24A' }}>{showScheduleReason ? '−' : '+'}</Text>
                      </Pressable>
                      {showScheduleReason && (
                        <View style={{ gap: 6, borderTopWidth: 1, borderColor: '#4E442F', paddingTop: 9 }}>
                          <Text style={{ color: '#C9C9C9', lineHeight: 19, fontSize: 13 }}>{pathScheduleAdvice.explanation}</Text>
                          {!!pathScheduleAdvice.optionalChange && <Text style={{ color: '#E7C878', lineHeight: 19, fontSize: 13 }}>OPTIONAL · {pathScheduleAdvice.optionalChange}</Text>}
                          <Text style={{ color: '#A2A2A2', fontSize: 11 }}>Your chosen schedule stays unchanged unless you edit and approve it.</Text>
                        </View>
                      )}
                    </View>
                  )}
                  <Pressable onPress={() => setShowEvidence((current) => !current)} style={{ paddingVertical: 8 }}>
                    <Text style={{ color: '#D8B24A', fontWeight: '800', fontSize: 12 }}>
                      {showEvidence ? 'HIDE RESEARCH' : `WHY THIS APPROACH?  ${pathSources.length ? `· ${pathSources.length} SOURCES` : '· COACH SUGGESTION'}`}
                    </Text>
                  </Pressable>
                  {showEvidence && (
                    <View style={{ gap: 8, backgroundColor: '#191919', borderRadius: 10, padding: 12 }}>
                      {pathSources.length ? pathSources.map((source, i) => (
                        <View key={`${i}-${source.url}`} style={{ gap: 3, borderBottomWidth: i < pathSources.length - 1 ? 1 : 0, borderColor: '#3D3D3D', paddingBottom: 8 }}>
                          <Text style={{ color: '#F0D06A', fontWeight: '800', fontSize: 13 }}>{source.organization} · {source.title}</Text>
                          <Text style={{ color: '#C4C4C4', lineHeight: 17, fontSize: 12 }}>{source.note}</Text>
                          <Pressable onPress={() => void Linking.openURL(source.url).catch(() => Alert.alert('Could not open source'))}>
                            <Text style={{ color: '#A3BAD2', fontSize: 11, textDecorationLine: 'underline' }}>OPEN SOURCE ↗</Text>
                          </Pressable>
                          {source.origin === 'search' && <Text style={{ color: '#919191', fontSize: 11 }}>Retrieved search result — review the source for relevance.</Text>}
                        </View>
                      )) : (
                        <Text style={{ color: '#BABABA', fontSize: 12 }}>No outside research was available for this goal. These are Coach suggestions, not verified best-practice claims.</Text>
                      )}
                    </View>
                  )}
                  <Text style={{ color: '#AFAFAF', fontSize: 12, lineHeight: 18 }}>
                    Your existing reminders and schedule won't change. Dates for new sessions are not automatically booked. Calendar or Circle sharing always needs your permission.
                  </Text>
                  <Pressable onPress={() => void saveNewMilestones()} disabled={pathSaving || pathThinking}
                    style={{ backgroundColor: '#D8B24A', padding: 14, borderRadius: 10, alignItems: 'center', opacity: pathSaving ? 0.6 : 1 }}>
                    <Text style={{ color: '#101010', fontWeight: '900' }}>{pathSaving ? 'SAVING PATH...' : 'APPROVE & ADD TO MY PATH ✓'}</Text>
                  </Pressable>
                  <Pressable onPress={() => { setPathDraft(null); setPathError(null); }} disabled={pathSaving} style={{ alignItems: 'center', padding: 10 }}>
                    <Text style={{ color: '#AAAAAA', fontWeight: '800' }}>NOT NOW</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {goal?.status === 'completed' && (
           <View
  style={{
    width: '100%',
    marginTop: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#D8B24A',
    borderRadius: 18,
    backgroundColor: '#111111',
  }}
>
  <Text
    style={{
      color: '#D8B24A',
      fontSize: 13,
      fontWeight: '900',
      letterSpacing: 2,
      textAlign: 'center',
    }}
  >
    ACHIEVEMENT COMPLETE
  </Text>

  <Text
    style={{
      color: '#FFFFFF',
      fontSize: 26,
      fontWeight: '900',
      textAlign: 'center',
      marginTop: 12,
    }}
  >
    {goal?.title}
  </Text>

  <Text
    style={{
      color: '#8E8E93',
      fontSize: 14,
      textAlign: 'center',
      marginTop: 8,
      marginBottom: 20,
    }}
  >
    You said you would do it — and did.
  </Text>

  <Pressable
    onPress={shareAchievement}
    style={{
      backgroundColor: '#D8B24A',
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: 'center',
      marginBottom: 12,
    }}
  >
    <Text
      style={{
        color: '#080808',
        fontWeight: '900',
        fontSize: 15,
        letterSpacing: 1,
      }}
    >
      SHARE ACHIEVEMENT
    </Text>
  </Pressable>

{!isPractice && (
  <>
  <Pressable
    onPress={renewGoal}
    style={{
      borderWidth: 1,
      borderColor: '#D8B24A',
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: 'center',
      marginBottom: 12,
    }}
  >
    <Text
      style={{
        color: '#D8B24A',
        fontWeight: '900',
        fontSize: 15,
        letterSpacing: 1,
      }}
    >
      
      PLAN A NEW PATH
    </Text>
  </Pressable>
  <Pressable
    onPress={archiveGoal}
    style={{
      borderWidth: 1,
      borderColor: '#3A3A3C',
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: 'center',
    }}
  >
    <Text
      style={{
        color: '#E5E5E5',
        fontWeight: '800',
        fontSize: 14,
        letterSpacing: 1,
      }}
    >
      ARCHIVE ACHIEVEMENT
    </Text>
  </Pressable>
  </>

)}
</View>
              
    )}
      </ScrollView>
      </KeyboardModalBody>
      <Modal
  visible={showMilestoneConfirmed}
  transparent
  animationType="fade"
  onRequestClose={() => setShowMilestoneConfirmed(false)}
>
  <View
    style={{
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.75)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    }}
  >
    <View
      style={{
        width: '100%',
        backgroundColor: '#111111',
        borderWidth: 1,
        borderColor: '#D4AF37',
        borderRadius: 16,
        padding: 28,
        alignItems: 'center',
      }}
    >
      <Text style={{ color: '#D4AF37', fontSize: 34, marginBottom: 12 }}>
        ✓
      </Text>

      <Text
        style={{
          color: '#D4AF37',
          fontSize: 20,
          fontWeight: '900',
          textAlign: 'center',
          marginBottom: 12,
        }}
      >
        MILESTONE COMPLETE
      </Text>

      <Text
        style={{
          color: '#FFFFFF',
          fontSize: 15,
          textAlign: 'center',
          marginBottom: 24,
        }}
      >
        Progress recorded. Your Path continues.
      </Text>
      <Pressable
        onPress={() => {
          setShowMilestoneConfirmed(false);
          if (!goalId) return;
          router.push({ pathname: '/circle', params: {
            shareGoalId: goalId, shareKind: 'milestone', shareMilestone: confirmedMilestoneTitle,
          } } as any);
        }}
        accessibilityRole="button"
        style={{ borderColor: '#D4AF37', borderWidth: 1, paddingVertical: 14, paddingHorizontal: 18, borderRadius: 10, marginBottom: 12, width: '100%', alignItems: 'center' }}
      >
        <Text style={{ color: '#EBD084', fontWeight: '900', fontSize: 12 }}>CELEBRATE WITH MY GOAL CIRCLE →</Text>
      </Pressable>
      <Text style={{ color: '#9D9789', fontSize: 11, lineHeight: 16, textAlign: 'center', marginBottom: 14 }}>Optional. Choose a person and review the message before sending.</Text>

      <Pressable
        onPress={() => {
          setShowMilestoneConfirmed(false);
          // A next milestone is already prepared when one exists. If this was
          // the last milestone, the Goal screen offers an intentional next step.
          setRefreshKey((current) => current + 1);
        }}
        style={{
          backgroundColor: '#D4AF37',
          borderRadius: 10,
          paddingVertical: 15,
          paddingHorizontal: 24,
          width: '100%',
          alignItems: 'center',
        }}
      >
        <Text style={{ color: '#111111', fontWeight: '900' }}>
          SEE WHAT'S NEXT →
        </Text>
      </Pressable>
    </View>
  </View>
</Modal>
      <Modal visible={showScheduleSavedModal} transparent animationType="fade" onRequestClose={() => setShowScheduleSavedModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: '86%', backgroundColor: '#111111', borderRadius: 12, borderWidth: 1, borderColor: '#D8B24A', padding: 18 }}>
            <Text style={{ color: '#D8B24A', fontWeight: '900', fontSize: 16, marginBottom: 8 }}>SCHEDULE SAVED</Text>
            <Text style={{ color: '#FFFFFF', marginBottom: 18 }}>Your chosen days and times have been saved. Reminders depend on notification permission.</Text>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              {savedSchedule && (
                <Pressable onPress={() => {
                  setShowScheduleSavedModal(false);
                  startScheduleEditing();
                  setShowReminderMenu(true);
                }} style={{ paddingVertical: 10, paddingHorizontal: 14 }}>
                  <Text style={{ color: '#D8B24A', fontWeight: '900' }}>EDIT SCHEDULE</Text>
                </Pressable>
              )}

              <Pressable onPress={() => setShowScheduleSavedModal(false)} style={{ backgroundColor: '#D8B24A', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10 }}>
                <Text style={{ color: '#0B0B0B', fontWeight: '900' }}>DONE</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0B0B0B' },
  scroll: { padding: 18 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  backButton: { marginBottom: 8 },
  backText: { color: '#D8B24A', fontWeight: '900' },
  brand: { color: '#D8B24A', fontWeight: '900', fontSize: 12, letterSpacing: 1.5, marginBottom: 12 },
  hero: { marginBottom: 18 },
  eyebrow: { color: '#8E8E93', fontSize: 12, marginBottom: 6 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginBottom: 12 },
  progressWrap: { alignItems: 'center', marginVertical: 8 },
  subtitle: { color: '#8E8E93', marginTop: 8 },
  nextMoveCard: { padding: 12, backgroundColor: '#111111', borderRadius: 12, borderWidth: 1, borderColor: '#3A321F' },
  nextMoveLabel: { color: '#D8B24A', fontWeight: '900', marginBottom: 8 },
  nextMoveTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 16 },
  nextMoveMeta: { color: '#8E8E93', marginTop: 6 },
  startMoveButton: { marginTop: 12, backgroundColor: '#D8B24A', paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  startMoveText: { color: '#0B0B0B', fontWeight: '900' },
  reminderMenu: { marginTop: 14, borderWidth: 1, borderColor: '#3A3425', borderRadius: 18, padding: 16, backgroundColor: '#111111' },
  reminderTitle: { color: '#D8B24A', fontSize: 13, fontWeight: '900', letterSpacing: 1.5, marginBottom: 14 },
  primaryButton: { backgroundColor: '#D8B24A', paddingVertical: 14, borderRadius: 12, alignItems: 'center', marginBottom: 8 },
  primaryButtonText: { color: '#0B0B0B', fontWeight: '900' },
  scheduleBuilder: { marginTop: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#3A321F' },
  sectionTitle: { color: '#D8B24A', fontWeight: '900', marginBottom: 8 },
  errorCard: { marginTop: 20, padding: 16 },
  errorTitle: { fontWeight: '900', color: '#fff' },
  errorCopy: { color: '#ddd', marginTop: 8 },
  secondaryActionButton: {
  marginTop: 12,
  borderWidth: 1,
  borderColor: '#DDB84A',
  borderRadius: 16,
  paddingVertical: 16,
  alignItems: 'center',
  backgroundColor: '#111111',
},

secondaryActionText: {
  color: '#DDB84A',
  fontSize: 16,
  fontWeight: '900',
  letterSpacing: 1,
},
});
