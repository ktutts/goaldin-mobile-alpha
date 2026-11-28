import { classifyJourneyStyle } from '@/lib/journeyStyle';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import GoalTimePicker from '@/components/GoalTimePicker';
import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import GoalItButton from '@/components/GOALITBUTTON';
import BrandCrown from '@/components/BrandCrown';
import PremiumPressable from '@/components/PremiumPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { readQuickRecords, requireQuickOwner } from '@/lib/quickActivityHistory';
import {
  buildMilestoneDrafts,
  classifyGoal,
} from '@/lib/goalPlanner';
import { getAIPlan, getWhySuggestions } from '@/lib/aiPlanner';
import { getSuggestedSchedule } from '@/lib/suggestedSchedule';
type ActionDraft = [string, number];
type GoalTimingKind = 'undecided' | 'finish-line' | 'ongoing';
type RunningExperience = 'unsure' | 'starting' | 'some' | 'regular';
type RunningObjective = 'unsure' | 'improve_time' | 'finish_distance' | 'join_event' | 'ongoing_running';

// Time-only pickers start at a predictable, editable 12:00 AM rather than
// the current hour/minute. Previously saved times are never changed.
function defaultTimePickerDate(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function isRunningTrainingGoal(title: string): boolean {
  const text = title.toLowerCase();
  if (/\b(5\s?k|10\s?k|half marathon|marathon|running|runner|jogging|jog)\b/.test(text)) return true;
  // "Run a business" is not a running-training goal.
  return /\brun\b(?!\s+(?:a\s+|my\s+|the\s+)?(?:business|company|store|shop|restaurant|website|app|organization|campaign|project)\b)/.test(text);
}

// Use only what the person explicitly said. A vague "Run a 5K" does not
// automatically mean "beginner", "race", or "improve my time".
function inferRunningObjective(userWords: string): RunningObjective {
  const text = userWords.toLowerCase();
  if (/\b(?:improv(?:e|ing)|beat|lower|reduce|faster|quicker|shave|cut)\b.{0,65}\b(?:time|pace|speed|5\s?k|personal best|personal record)\b/.test(text) ||
      /\b(?:time|pace|speed|5\s?k)\b.{0,45}\b(?:improv(?:e|ing)|faster|quicker|beat)\b/.test(text) ||
      /\b(?:pr|pb|personal best|personal record)\b/.test(text)) return 'improve_time';
  if (/\b(?:enter|sign up for|compete in|register for)\b.{0,55}\b(?:race|event|5\s?k|10\s?k)\b/.test(text)) return 'join_event';
  if (/\b(?:run more often|keep running|run consistently|running habit|maintain my running)\b/.test(text)) return 'ongoing_running';
  if (/\b(?:first|finish|complete)\b.{0,40}\b(?:5\s?k|10\s?k|distance)\b/.test(text) ||
      /\b(?:5\s?k|10\s?k)\b.{0,35}\b(?:first time|without stopping|finish|complete)\b/.test(text)) return 'finish_distance';
  return 'unsure';
}

function runningObjectiveDescription(objective: RunningObjective): string | null {
  switch (objective) {
    case 'improve_time': return 'Improve an existing running finish time or pace';
    case 'finish_distance': return 'Finish the chosen running distance';
    case 'join_event': return 'Participate in a running event the person chooses';
    case 'ongoing_running': return 'Keep running as an ongoing practice';
    default: return null;
  }
}

// A mismatched model plan must not quietly overwrite explicit experience and
// performance intent with a beginner program. Check the first proposal only;
// this does not manufacture a user achievement or a performance reading.
function conflictsWithExperiencedTimeGoal(plan: any): boolean {
  if (!plan?.milestones?.length) return false;
  const first = plan.milestones[0];
  const beginning = [first?.title, first?.description,
    plan.firstMove?.title, ...(plan.firstMove?.steps ?? [])].join(' ').toLowerCase();
  const milestoneTitles = plan.milestones.map((m: any) => String(m?.title ?? '').toLowerCase());
  const nonAchievementStages = milestoneTitles.some((title: string) =>
    /^(?:establish|record|measure|determine|check|assess)\b.{0,45}\b(?:baseline|starting pace|starting time)\b/.test(title) ||
    /^(?:set|choose|plan|build|follow)\b.{0,45}\b(?:weekly|training)\b.{0,30}\b(?:schedule|routine|plan)\b/.test(title) ||
    /^(?:complete|enter|join|participate in)\b.{0,40}\b(?:target race|first 5\s?k race|running event)\b/.test(title) ||
    /^(?:complete|finish)\b.{0,30}\b(?:my first|a first)\s*5\s?k\b/.test(title));
  return nonAchievementStages ||
    /couch[ -]?to[ -]?5\s?k|beginner run[ /-]?walk|never run before|first ever run|first time running|learn to run|start by walking|start running from scratch|alternate one.minute runs|run for one minute.{0,25}walk/.test(beginning);
}

function localDateISO(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function describeSchedule(
  type: 'once' | 'repeat' | null,
  days: { day: number; times: string[] }[],
  typedSchedule: string
): string | null {
  if (type === 'repeat' && days.length > 0) {
    const chosen = days
      .map(({ day, times }) => `${WEEKDAYS[day - 1] ?? 'Unknown day'}${times.length ? ` at ${times.join(', ')}` : ' (time not set)'}`)
      .join('; ');
    return `Repeating on ${chosen}`;
  }
  if (type === 'once' && typedSchedule.trim()) return `One-time action: ${typedSchedule.trim()}`;
  if (typedSchedule.trim()) return `User-entered timing: ${typedSchedule.trim()}`;
  return null;
}

function draftActions(title: string): ActionDraft[] {
  const t = title.toLowerCase();

  if (
    t.includes('shape') ||
    t.includes('fitness') ||
    t.includes('workout') ||
    t.includes('exercise') ||
    t.includes('lose weight') ||
    t.includes('lose fat') ||
    t.includes('build muscle') ||
    t.includes('get stronger')
  ) {
    return [
      ['Choose what "in shape" means for you', 5],
      ['Pick 3 days this week to move', 5],
      ['Do a 20-minute workout or brisk walk', 20],
    ];
  }

  if (t.includes('run') || t.includes('5k') || t.includes('10k') || t.includes('marathon')) {
    return [
      ['Choose your target distance and date', 5],
      ['Pick 3 training days this week', 5],
      ['Complete an easy first run', 20],
    ];
  }

  if (t.includes('clean') || t.includes('garage') || t.includes('organize') || t.includes('declutter')) {
    return [
      ['Choose one small area to start with', 2],
      ['Remove obvious trash and donations', 10],
      ['Organize only what remains', 20],
    ];
  }

  if (t.includes('cake') || t.includes('cook') || t.includes('bake') || t.includes('dinner') || t.includes('meal')) {
    return [
      ['Choose what you are making', 5],
      ['Check what ingredients you already have', 5],
      ['Get the missing ingredients', 20],
    ];
  }

  if (
    t.includes('save') ||
    t.includes('money') ||
    t.includes('debt') ||
    t.includes('budget') ||
    t.includes('pay off')
  ) {
    return [
      ['Choose the exact dollar target', 5],
      ['Choose the date you want to reach it', 5],
      ['Find one expense or income change to start', 10],
    ];
  }

  if (
    t.includes('learn') ||
    t.includes('study') ||
    t.includes('course') ||
    t.includes('class') ||
    t.includes('practice')
  ) {
    return [
      ['Define what you want to be able to do', 5],
      ['Choose one learning resource', 10],
      ['Schedule your first 20-minute practice session', 5],
    ];
  }

  if (
    t.includes('business') ||
    t.includes('start a company') ||
    t.includes('launch') ||
    t.includes('website') ||
    t.includes('app') ||
    t.includes('project')
  ) {
    return [
      ['Define the result you want to create', 10],
      ['Choose the first milestone', 10],
      ['Complete one task that moves that milestone forward', 20],
    ];
  }

  if (
    t.includes('birthday') ||
    t.includes('party') ||
    t.includes('trip') ||
    t.includes('vacation') ||
    t.includes('wedding') ||
    t.includes('event')
  ) {
    return [
      ['Confirm the date', 2],
      ['List what must be ready before that date', 10],
      ['Choose the first thing to handle today', 10],
    ];
  }

  return [
    ['Define what finished looks like', 5],
    ['Choose the smallest useful first move', 10],
    ['Do that first move', 20],
  ];
}

const getNotifications = async () => {
  try {
    return await import('expo-notifications');
  } catch {
    return null;
  }
};

export default function GoalIt() {
  const { buildFromGoal, parentGoalId, continueAsPractice } = useLocalSearchParams<{
    buildFromGoal?: string;
    parentGoalId?: string;
    continueAsPractice?: string;
  }>();

  const [entryMode, setEntryMode] = useState<'choose' | 'plan'>(buildFromGoal || parentGoalId || continueAsPractice ? 'plan' : 'choose');
  const isBuildingFromGoal = Boolean(parentGoalId);
  const isContinuingPractice = continueAsPractice === 'true';

  // goal
  const [title, setTitle] = useState('');
  const [outcome, setOutcome] = useState('');
  const [showOutcomeDetail, setShowOutcomeDetail] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [step, setStep] = useState<'goal' | 'outcome' | 'deadline' | 'why' | 'clarification'>('goal');
  const [saving, setSaving] = useState(false);
  const [quickHistoryContext,setQuickHistoryContext] = useState<{owner:string;summary:string}|null>(null);
  const [quickHistoryLoading,setQuickHistoryLoading] = useState(false);
  const [includeQuickHistory,setIncludeQuickHistory] = useState(false);
  const quickHistoryEpoch=useRef(0);const quickHistoryOwner=useRef('');
  useEffect(()=>{const sub=supabase.auth.onAuthStateChange((_event,session)=>{const id=session?.user.id||'';if(id!==quickHistoryOwner.current){quickHistoryOwner.current=id;quickHistoryEpoch.current++;setQuickHistoryContext(null);setIncludeQuickHistory(false);setQuickHistoryLoading(false);}});return()=>{quickHistoryEpoch.current++;sub.data.subscription.unsubscribe();};},[]);
  async function previewQuickHistory(){
    const mine=++quickHistoryEpoch.current;setQuickHistoryLoading(true);setIncludeQuickHistory(false);setQuickHistoryContext(null);
    try{const {data,error}=await supabase.auth.getUser();const owner=data.user?.id;if(error||!owner)throw Error('Sign in first.');const rows=(await readQuickRecords(owner)).filter(r=>r.kind==='workout').slice(0,8);
      if(mine!==quickHistoryEpoch.current||owner!==quickHistoryOwner.current)return;
      if(!rows.length){Alert.alert('No saved workouts','Save a workout accomplishment in LIVE first.');return;}
      const summary=rows.map(r=>`${r.savedAt.slice(0,10)}: ${r.title.replace(/[\r\n]/g,' ').slice(0,80)}; timer ${r.timerSeconds===null?'not recorded':Math.round(r.timerSeconds/60)+' min'}${r.outcome?'; '+r.outcome:''}${r.workDone?'; reported work '+r.workDone.replace(/[\r\n]/g,' ').slice(0,100):''}${r.effort?'; effort '+r.effort:''}${r.recovery?'; self-reported recovery '+r.recovery.choice:''}`).join('\n');
      setQuickHistoryContext({owner,summary});
    }catch(e){if(mine===quickHistoryEpoch.current)Alert.alert('History unavailable',String(e));}finally{if(mine===quickHistoryEpoch.current)setQuickHistoryLoading(false);}
  }
  const [showSuccess, setShowSuccess] = useState(false);

  // why
  const [why, setWhy] = useState('');
  const [whyReasons, setWhyReasons] = useState<string[]>([]);
  const [whySuggestions, setWhySuggestions] = useState<string[]>([]);
  const [whySuggestionsLoading, setWhySuggestionsLoading] = useState(false);
  // Keep barriers available for the separate, optional planning experience.
  const [whyBarriers, setWhyBarriers] = useState<string[]>([]);

  // clarification
  const [clarificationQuestion, setClarificationQuestion] = useState<string | null>(null);
  const [clarificationAnswer, setClarificationAnswer] = useState('');
  const [clarificationOptions, setClarificationOptions] = useState<string[]>([]);
  const clarificationRef = useState<{ question: string | null; answer: string }>({
    question: null,
    answer: '',
  })[0];

  // schedule
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showGoalIdeas, setShowGoalIdeas] = useState(false);
  const [showScheduleBuilder, setShowScheduleBuilder] = useState(false);
  const [showCoachOptions, setShowCoachOptions] = useState(false);
  // Optional starting-point detail for any goal, not only running.
  const [pathStartingPoint, setPathStartingPoint] = useState('');
  const [pathShapeChoice, setPathShapeChoice] = useState<'coach' | 'checklist' | 'guided'>('coach');
  const [scheduleType, setScheduleType] = useState<'once' | 'repeat' | null>(null);
  const [autoPrepareNextMove, setAutoPrepareNextMove] = useState(false);
  const [scheduleDays, setScheduleDays] = useState<{ day: number; times: string[] }[]>([]);
  const [activeScheduleDay, setActiveScheduleDay] = useState<number | null>(null);
  const [oneTimeDate, setOneTimeDate] = useState<Date | null>(null);
  const [pendingTime, setPendingTime] = useState<Date>(defaultTimePickerDate);
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  // WHEN: a finish line is distinct from the days reserved for taking action.
  const [goalTimingKind, setGoalTimingKind] = useState<GoalTimingKind>('undecided');
  const [goalTargetDate, setGoalTargetDate] = useState<Date | null>(null);
  const [showGoalTargetPicker, setShowGoalTargetPicker] = useState(false);
  const [eventName, setEventName] = useState('');
  const [runningExperience, setRunningExperience] = useState<RunningExperience>('unsure');
  const [runningObjective, setRunningObjective] = useState<RunningObjective>('unsure');
  const [runningPerformanceDetail, setRunningPerformanceDetail] = useState('');
  const [wantsBeginnerPlan, setWantsBeginnerPlan] = useState(false);

  // speech — GOALDIN V36 IOS QA
  const [speechListening, setSpeechListening] = useState(false);
  const [speechTarget, setSpeechTarget] = useState<'title' | 'why'>('title');
  const whySpeechBaseRef = useRef('');

  useEffect(() => {
    if (buildFromGoal) setTitle(buildFromGoal);
  }, [buildFromGoal]);

  useSpeechRecognitionEvent('result', (event) => {
    const spokenText = event.results[0]?.transcript;
    if (!spokenText) return;
    if (speechTarget === 'why') {
      const existing = whySpeechBaseRef.current;
      setWhy(existing ? `${existing} ${spokenText}` : spokenText);
    } else {
      setTitle(spokenText);
    }
  });

  // Never fail silently on iOS: display permission, recording, and recognizer errors.
  useSpeechRecognitionEvent('start', () => setSpeechListening(true));
  useSpeechRecognitionEvent('end', () => setSpeechListening(false));
  useSpeechRecognitionEvent('error', (event) => {
    setSpeechListening(false);
    Alert.alert('Voice input unavailable', event.message || 'Try again, or type your goal instead.');
  });

  const startListening = async () => {
    try {
      if (speechListening) {
        ExpoSpeechRecognitionModule.stop();
        setSpeechListening(false);
        return;
      }
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Voice permission needed', 'Allow Speech Recognition and Microphone access in iPhone Settings, or type your goal.');
        return;
      }
      setSpeechListening(true);
      ExpoSpeechRecognitionModule.start({
        lang: 'en-US',
        interimResults: true,
        continuous: false,
      });
    } catch (error: any) {
      setSpeechListening(false);
      Alert.alert('Could not start voice input', error?.message || 'Type your goal or try again.');
    }
  };

  const whyFollowUpQuestion =
    whyReasons.length === 0
      ? ''
      : whyReasons.length > 1
        ? 'You chose a few reasons. Which one matters most to you right now?'
        : 'What makes that reason important to you?';

  const runningGoal = isRunningTrainingGoal(title);
  const showTargetDate = goalTimingKind === 'finish-line';
  const coachContextCount = (runningGoal && runningExperience !== 'unsure' ? 1 : 0) +
    (runningGoal && runningObjective !== 'unsure' ? 1 : 0) +
    (pathStartingPoint.trim() ? 1 : 0) +
    (runningGoal && runningPerformanceDetail.trim() ? 1 : 0);
  const scheduleIsSet = Boolean(describeSchedule(scheduleType, scheduleDays, deadline));

  function toggleScheduleDay(day: number) {
    setScheduleDays((current) => {
      const exists = current.some((item) => item.day === day);
      if (exists) return current.filter((item) => item.day !== day);
      return [...current, { day, times: [] }].sort((a, b) => a.day - b.day);
    });
  }

  function addTimeToDay(day: number, time: Date) {
    const timeString =
      `${String(time.getHours()).padStart(2, '0')}:` + `${String(time.getMinutes()).padStart(2, '0')}`;

    setScheduleDays((current) =>
      current.map((item) =>
        item.day === day && !item.times.includes(timeString)
          ? { ...item, times: [...item.times, timeString].sort() }
          : item
      )
    );
  }

  function removeTimeFromDay(day: number, time: string) {
    setScheduleDays((current) =>
      current.map((item) => (item.day === day ? { ...item, times: item.times.filter((t) => t !== time) } : item))
    );
  }

  function formatScheduleTime(time: string) {
    const [hourString, minute] = time.split(':');
    let hour = Number(hourString);
    const amPm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12 || 12;
    return `${hour}:${minute} ${amPm}`;
  }

  async function create() {
    if (saving) return;

    const cleanTitle = title.trim();
    const cleanOutcome = outcome.trim();
    const clarifiedQuestion = clarificationRef.question?.trim() ?? '';
    const clarifiedAnswer = clarificationRef.answer.trim();
    const inferredObjective = runningGoal
      ? inferRunningObjective([cleanTitle, cleanOutcome, clarifiedAnswer].join(' '))
      : 'unsure';
    const resolvedRunningObjective: RunningObjective = runningGoal && runningObjective !== 'unsure'
      ? runningObjective : inferredObjective;
    const selectedObjectiveDescription = runningGoal
      ? runningObjectiveDescription(resolvedRunningObjective) : null;
    // The outcome field used to be a dead-end screen. A clear running choice
    // or relevant clarification now reaches the planner as outcome, not only WHY.
    const objectiveFromClarification = runningGoal && inferRunningObjective(clarifiedAnswer) !== 'unsure'
      ? clarifiedAnswer : '';
    const chosenOutcome = cleanOutcome ||
      [selectedObjectiveDescription, objectiveFromClarification, runningPerformanceDetail.trim()]
        .filter(Boolean).join('. ');
    const cleanWhy = [
      whyReasons.length ? `Why this matters: ${whyReasons.join('; ')}` : '',
      whyBarriers.length ? `Possible barriers: ${whyBarriers.join('; ')}` : '',
      why.trim() ? `User note: ${why.trim()}` : '',
      clarificationRef.answer.trim()
        ? `Additional clarification (${clarificationRef.question ?? 'Goal details'}): ${clarificationRef.answer.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (!cleanTitle) {
      Alert.alert('Add a goal', "Tell GOAL'D IN what you want to accomplish.");
      return;
    }

    // Dates are finish lines. Repeating days are the user's availability, not a finish date.
    const targetDate = showTargetDate && goalTargetDate
      ? localDateISO(goalTargetDate)
      : null;
    const scheduleSummary = describeSchedule(scheduleType, scheduleDays, deadline);
    if(includeQuickHistory && quickHistoryContext){try{await requireQuickOwner(quickHistoryContext.owner);}catch{setIncludeQuickHistory(false);setQuickHistoryContext(null);Alert.alert('Account changed','Review history again before sharing it with Coach.');return;}}
    const whenContext = [
      'WHEN CONTEXT — user choices (do not treat suggestions as facts):',
      `Goal type: ${goalTimingKind === 'undecided' ? 'Not confirmed; infer from the goal' : goalTimingKind}`,
      `Path shape choice: ${goalTimingKind === 'ongoing' ? 'ongoing' : pathShapeChoice === 'coach' ? 'coach suggests' : pathShapeChoice}`,
      `Target finish/event date: ${targetDate ?? 'Not selected'}`,
      `Chosen work schedule: ${scheduleSummary ?? 'Not selected'}`,
      `Named event: ${showTargetDate ? eventName.trim() || 'None provided' : 'None provided'}`,
      `Optional user-provided starting point, experience, resources or constraints: ${pathStartingPoint.trim().slice(0, 500) || 'Not supplied'}`,
      'Treat user-provided context as useful starting information, not as measured activity or proof of progress.',
      'PERSONAL GOAL INTENT — explicit user answers take precedence over generic templates:',
      `Original goal statement: ${cleanTitle}`,
      `Desired outcome: ${chosenOutcome || 'Not yet specified'}`,
      ...(clarifiedAnswer ? [`Answer to the one Coach clarification (${clarifiedQuestion || 'goal details'}): ${clarifiedAnswer}`] : []),
      ...(runningGoal ? [
        `Running experience: ${runningExperience === 'regular' ? 'EXPERIENCED / runs regularly' : runningExperience === 'some' ? 'Can run a little' : runningExperience === 'starting' ? 'Just starting' : 'Not supplied'}`,
        `Running objective: ${selectedObjectiveDescription ?? 'Not specifically stated; do not invent one'}`,
        `Optional stated performance detail: ${runningPerformanceDetail.trim() || 'Not supplied'}`,
        `Beginner run/walk explicitly requested: ${wantsBeginnerPlan ? 'YES' : 'NO'}`,
        ...(runningExperience === 'regular' && !wantsBeginnerPlan ? [
          'CRITICAL: This person already runs regularly. Do not prescribe beginner Couch-to-5K, walk/run introductions, or learning to run as the baseline. Match the first session to their stated experience.',
        ] : []),
        ...(resolvedRunningObjective === 'improve_time' ? [
          'CRITICAL: The destination is a FASTER running time/pace, not merely finishing the distance and not automatically participating in a race.',
          'A baseline time is a useful optional recorded starting point, not an earned milestone or a fabricated known number. Never invent their current pace or desired finish time.',
        ] : []),
      ] : []),
      "GOAL PATH PRINCIPLES: The start and destination may be known while the route is proposed day by day. Propose one useful Current Move grounded in the user's real situation. Do not force a multi-week rigid workout calendar or count every session as a milestone.",
      'PATH STONES come from confirmed real activity. MILESTONES are significant, observable achievements, not simply setting a schedule or measuring a baseline. Simple goals should have only the stages they genuinely need.',
      'Never mark a Move, milestone, or goal complete merely because the AI proposed it. The user reviews and approves every change.',
      'Planning rules: Respect any days the user already chose. Never ask them to choose those days again.',
      ...(includeQuickHistory && quickHistoryContext ? ['Optional user-approved recent workout history (self-confirmed records; timer running time is not measured exercise; recovery is subjective; use only if relevant and do not invent performance or causation):',quickHistoryContext.summary] : []),
      'Do not assume they can add training days. Offer realistic adjustments as options, especially if preparing for a race.',
      'A repeating activity schedule is not a target completion date. Do not invent event listings or dates.',
      'For ongoing practices emphasize consistency, not a false 100% completion. If crucial details are missing, ask at most one useful question.',
    ].join('\n');

    setSaving(true);

    // WHY and WHEN are distinct inputs. Never store internal planning rules
    // as a user-visible milestone description.
    const planningContext = cleanWhy;
    const planDeadline = targetDate;
    const planningRequest = {
      title: cleanTitle,
      outcome: chosenOutcome || null,
      why: planningContext || null,
      deadline: planDeadline,
      schedule: scheduleSummary,
      whenContext,
    };
    let aiPlan: Awaited<ReturnType<typeof getAIPlan>>;
    try {aiPlan = await getAIPlan(planningRequest);} catch(e){setSaving(false);Alert.alert('Goal not created',e instanceof Error?e.message:'Coach could not prepare this goal.');return;}
    if(!aiPlan){setSaving(false);Alert.alert('Goal not created','Coach could not prepare this goal. Try again.');return;}
    // Bounded repair: do not save a beginner plan for an experienced runner who
    // explicitly wants to improve time, even if the AI ignored the first context.
    const personalizedTimeGoal = runningGoal && runningExperience === 'regular' &&
      resolvedRunningObjective === 'improve_time' && !wantsBeginnerPlan;
    if (personalizedTimeGoal && conflictsWithExperiencedTimeGoal(aiPlan) &&
        !aiPlan?.needsClarification) {
      try {aiPlan = await getAIPlan({
        ...planningRequest,
        whenContext: whenContext + '\nREPAIR REQUIRED: The previous proposal assumed a BEGINNER, contradicting the user. This is an experienced runner pursuing a FASTER finish time. The first Move must match that experience and never reset them to Couch-to-5K.',
      });} catch(e){setSaving(false);Alert.alert('Goal not created',e instanceof Error?e.message:'Coach could not prepare this goal.');return;}
      if(!aiPlan){setSaving(false);return;}
    }

    if (!clarificationRef.question && aiPlan?.needsClarification && aiPlan.clarificationQuestion) {
      clarificationRef.question = aiPlan.clarificationQuestion;
      setClarificationQuestion(aiPlan.clarificationQuestion);
      setClarificationOptions(aiPlan.clarificationOptions ?? []);
      setClarificationAnswer('');
      setStep('clarification');
      setSaving(false);
      return;
    }

    if(aiPlan?.needsClarification){setSaving(false);Alert.alert('Clarify your goal','Coach needs a clearer, safe outcome before preparing a plan. Please edit your goal and try again.');return;}

    const inferredPathStyle = classifyJourneyStyle({
      title: cleanTitle, outcome: chosenOutcome,
      goalType: goalTimingKind === 'ongoing' ? 'ongoing' : goalTimingKind === 'finish-line' ? 'finish-line' : null,
    });
    // Explicit user choices outrank a heuristic. Ongoing goals still cannot be
    // converted into artificial finite milestones.
    const resolvedPathStyle = inferredPathStyle === 'ongoing' ? 'ongoing' :
      pathShapeChoice === 'coach' ? inferredPathStyle : pathShapeChoice;

    const classification = aiPlan
      ? { horizon: aiPlan.horizon, planningMode: aiPlan.planningMode }
      : classifyGoal({ title: `${cleanTitle} ${cleanOutcome}`, deadline: planDeadline });
console.log(
  '[GOALD PLAN SOURCE]',
  aiPlan?.milestones?.length ? 'AI_COACH' : 'LOCAL_FALLBACK',
  'milestones:',
  aiPlan?.milestones?.length ?? 0
);
    const stillWrongLevel = personalizedTimeGoal &&
      (!aiPlan?.milestones?.length || conflictsWithExperiencedTimeGoal(aiPlan));
    const tailoredFallback = stillWrongLevel ? [{
      title: 'Improve my running finish time',
      description: 'Reached when: I confirm a faster result against my actual previously recorded baseline. This milestone remains open until I confirm it.',
      weight: 1,
      nextMove: {
        title: 'Review my recent running time or record a baseline',
        estimatedMinutes: null,
        steps: [
          'Check whether I already have a reliable recent time for my chosen distance.',
          'If I do, use that as my starting point. Otherwise choose an appropriate timed effort when ready.',
          'Record my real time and feedback; Coach can propose the next session for approval.',
        ],
      },
    }] : null;
    const milestoneDrafts = tailoredFallback ?? (aiPlan?.milestones?.length
      ? aiPlan.milestones
      : buildMilestoneDrafts({
          title: cleanTitle,
          outcome: chosenOutcome,
          why: planningContext,
          deadline: planDeadline,
          horizon: classification.horizon,
          planningMode: classification.planningMode,
          pathStyle: resolvedPathStyle,
        }));

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setSaving(false);
      Alert.alert('Sign in required', 'Please sign in and try again.');
      return;
    }

    const { data: goal, error } = await supabase
      .from('goals')
      .insert({
        user_id: user.id,
        title: cleanTitle,
        status: 'active',
        parent_goal_id: parentGoalId ?? null,
        // ongoing practices are flagged so Today and the Coach treat them as practices
        is_practice: isContinuingPractice || goalTimingKind === 'ongoing',
      })
      .select()
      .single();

    if (error || !goal) {
      setSaving(false);
      Alert.alert('Could not create goal', error?.message);
      return;
    }

    const milestoneRows = milestoneDrafts.map((milestone, index) => ({
      user_id: user.id,
      goal_id: goal.id,
      title: milestone.title,
      description: milestone.description ?? null,
      weight: Math.max(1, Math.min(100, Math.round(Number(milestone.weight)) || 1)),
      position: index,
      status: index === 0 ? 'active' : 'pending',
    }));

    const { data: createdMilestones, error: milestoneError } = await supabase
      .from('milestones')
      .insert(milestoneRows)
      .select('id, position, title, description');

    if (milestoneError) {
      setSaving(false);
      Alert.alert('Could not build milestones', milestoneError.message);
      return;
    }

    const firstMove =
      tailoredFallback?.[0]?.nextMove ??
      aiPlan?.firstMove ??
      milestoneDrafts[0]?.nextMove ??
      (() => {
        const fallback = draftActions(cleanTitle)[0];
        return fallback
          ? { title: fallback[0], estimatedMinutes: fallback[1], steps: [] }
          : { title: `Take the first useful step toward ${cleanTitle}`, estimatedMinutes: 15, steps: [] };
      })();

    const orderedMilestones = [...(createdMilestones ?? [])].sort((a, b) => a.position - b.position);

    const acts = orderedMilestones.map((createdMilestone, index) => {
      const milestoneDraft = milestoneDrafts[createdMilestone.position];
      const plannedMove = index === 0 ? firstMove : milestoneDraft?.nextMove;

      return {
        user_id: user.id,
        goal_id: goal.id,
        milestone_id: createdMilestone.id,
        title: plannedMove?.title?.trim() || createdMilestone.description?.trim() || createdMilestone.title,
        status: 'pending',
        // A null AI estimate means UNKNOWN, not the generic 5/10/20 minute
        // fallback. The timer must never quietly contradict the planned Move.
        estimated_minutes: plannedMove ? (plannedMove.estimatedMinutes ?? null) : fallbackMinutes(draftActions(cleanTitle), index),
        steps: plannedMove?.steps ?? [],
        type: 'task',
        position: index,
      };
    });

    const { error: actionError } = await supabase.from('actions').insert(acts);

    if (actionError) {
      setSaving(false);
      Alert.alert('Could not build plan', actionError.message);
      return;
    }

    const { error: contextSaveError } = await supabase.from('events').insert({
      user_id: user.id,
      event_type: 'goal_created',
      object_id: goal.id,
      // Keep the chosen timing context on the existing goal-created event.
      // The Coach still needs a read path to use it on future visits.
      metadata: {
        title: cleanTitle,
        // Owner-only goal intent. Future Coach reads must request this context
        // through the authenticated user's RLS; do not expose it through Circle.
        goal_context: {
          version: 1,
          stated_goal: cleanTitle,
          desired_outcome: chosenOutcome || null,
          path_style: resolvedPathStyle,
          personal_starting_context: pathStartingPoint.trim().slice(0, 500) || null,
          user_entered_outcome: cleanOutcome || null,
          clarification_question: clarifiedQuestion || null,
          clarification_answer: clarifiedAnswer || null,
          running_objective: runningGoal ? resolvedRunningObjective : null,
          running_experience: runningGoal ? runningExperience : null,
          performance_detail: runningGoal ? runningPerformanceDetail.trim() || null : null,
          parent_goal_id: parentGoalId ?? null,
          initial_plan_source: tailoredFallback ? 'safe_personalized_fallback' :
            aiPlan?.milestones?.length ? 'AI_COACH' : 'LOCAL_FALLBACK',
        },
        when_context: {
          version: 1,
          goal_type_choice: goalTimingKind,
          target_date: targetDate,
          schedule_type: scheduleType,
          schedule_days: scheduleType === 'repeat' ? scheduleDays : [],
          typed_schedule: scheduleType !== 'repeat' ? deadline.trim() || null : null,
          event_name: showTargetDate ? eventName.trim() || null : null,
          running_experience: runningGoal ? runningExperience : null,
          running_objective: runningGoal ? resolvedRunningObjective : null,
          running_performance_detail: runningGoal ? runningPerformanceDetail.trim() || null : null,
          wants_beginner_plan: runningGoal ? wantsBeginnerPlan : null,
          auto_prepare_routine: autoPrepareNextMove,
        },
      },
    });

    if (contextSaveError) {
      console.error('GOAL IT intent event could not be saved:', contextSaveError);
      // The user must not be told that Coach will remember preferences if the
      // database event failed. The goal itself has been created successfully.
      Alert.alert('Goal saved with a warning',
        'Your goal was created, but its detailed Coach preferences could not be saved to your account. Check your connection before relying on personalized suggestions.');
    }

    // Allow routine preparation only because the user saw this choice in WHEN.
    try {
      await AsyncStorage.setItem(`goaldin-auto-prepare-${goal.id}`, String(autoPrepareNextMove));
    } catch (saveError) { console.warn('Could not cache Coach setting; cloud event remains the source:', saveError); }

    // goaldin-goal-it-ready-patch-v1
    // Preserve WHEN locally as well as in the existing goal_created event. The
    // TODAY screen then recognizes the user's commitments immediately.
    const notificationIds = [];
    if (scheduleType === 'repeat' && scheduleDays.length) {
      try {
        await AsyncStorage.setItem(`goal-schedule-${goal.id}`, JSON.stringify({
          version: 2, dayTimes: scheduleDays, notificationIds: [],
        }));
      } catch (saveError) { console.warn('Could not cache new goal schedule:', saveError); }
    }
    // Schedule the reminders chosen while creating this goal.
    if (scheduleType === 'repeat' && scheduleDays.length > 0) {
      const Notifications = await getNotifications();

      if (Notifications) {
        const { status } = await Notifications.requestPermissionsAsync();

        if (status === 'granted') {
          for (const item of scheduleDays) {
            for (const time of item.times) {
              const [hour, minute] = time.split(':').map(Number);
              try {
                const notificationId = await Notifications.scheduleNotificationAsync({
                  content: {
                    title: `GOAL'D IN — ${cleanTitle}`,
                    // Resolve the latest move when the reminder is tapped;
                    // don't freeze the first action's title forever.
                    body: 'Your Current Move is ready when you are.',
                    sound: true,
                    data: { goalId: goal.id, source: 'goal-schedule' },
                  },
                  trigger: {
                    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                    weekday: item.day,
                    hour,
                    minute,
                  },
                });
                notificationIds.push(notificationId);
              } catch (notifyError) {
                console.warn('Could not schedule a reminder:', notifyError);
              }
            }
          }
        }
      }
    }

    // Keep notification IDs so future schedule edits can cancel old reminders.
    if (scheduleType === 'repeat' && scheduleDays.length) {
      try {
        await AsyncStorage.setItem(`goal-schedule-${goal.id}`, JSON.stringify({
          version: 2, dayTimes: scheduleDays, notificationIds,
        }));
      } catch (saveError) { console.warn('Could not preserve reminder IDs:', saveError); }
    }

    setTitle('');
    setOutcome('');
    setShowOutcomeDetail(false);
    setDeadline('');
    setWhy('');
    setGoalTimingKind('undecided');
    setPathShapeChoice('coach');
    setGoalTargetDate(null);
    setEventName('');
    setRunningExperience('unsure');
    setRunningObjective('unsure');
    setRunningPerformanceDetail('');
    setWantsBeginnerPlan(false);
    setAutoPrepareNextMove(false);
    setScheduleType(null);
    setScheduleDays([]);
    setOneTimeDate(null);
    setStep('goal');
    setQuickHistoryContext(null);setIncludeQuickHistory(false);
    setShowSuccess(true);

    setTimeout(() => {
      setShowSuccess(false);
      router.replace(`/goal/${goal.id}`);
    }, 700);
  }

  function fallbackMinutes(list: ActionDraft[], index: number) {
    const pick = list[index % list.length];
    return pick ? pick[1] : 15;
  }

  if (entryMode === 'choose' && !isBuildingFromGoal && !buildFromGoal && !isContinuingPractice) return (
    <SafeAreaView style={{flex:1,backgroundColor:'#0B0B0D'}}><ScrollView contentContainerStyle={{padding:24,gap:20,flexGrow:1,justifyContent:'center'}}>
      <Pressable accessibilityRole="button" onPress={()=>router.replace('/today')}><Text style={s.topBackText}>← BACK</Text></Pressable>
      <View style={{alignItems:'center',gap:12,marginBottom:20}}><BrandCrown size={82}/><Text style={{color:'#E5BD65',fontWeight:'900',fontSize:32,letterSpacing:3}}>GOAL IT</Text><Text style={s.copy}>What are you ready to do?</Text></View>
      <PremiumPressable haptic="heavy" onPress={()=>router.push('/quick-action' as any)} style={{borderRadius:38,borderWidth:3,borderColor:'#D8B24A',backgroundColor:'#E5BD65',padding:6}}><View style={{borderRadius:30,borderWidth:1,borderColor:'#997631',padding:18,alignItems:'center',gap:4}}><Text style={{color:'#14110B',fontSize:21,fontWeight:'900',textAlign:'center'}}>DO SOMETHING NOW</Text><Text style={{color:'#332814',fontWeight:'600'}}>Ready. Set. GO.</Text></View></PremiumPressable>
      <PremiumPressable haptic="heavy" onPress={()=>setEntryMode('plan')} style={{borderRadius:38,borderWidth:3,borderColor:'#D8B24A',backgroundColor:'#0B0B0D',padding:6}}><View style={{borderRadius:30,borderWidth:1,borderColor:'#D8B24A',padding:18,alignItems:'center',gap:4}}><Text style={{color:'#E5BD65',fontSize:21,fontWeight:'900'}}>PLAN A GOAL</Text><Text style={{color:'#D0C2A6',fontWeight:'600'}}>Your purpose. Your Path.</Text></View></PremiumPressable>
    </ScrollView></SafeAreaView>
  );

  return (
    <View style={s.page}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 140 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable onPress={() => { if (step === 'goal' && !isBuildingFromGoal && !buildFromGoal && !isContinuingPractice) setEntryMode('choose'); else router.replace('/today'); }} style={s.topBack}>
          <Text style={s.topBackText}>← BACK</Text>
        </Pressable>

        <Text style={s.brand}>GOAL'D IN</Text>
        <Text style={s.stepIndicator}>
          {step === 'goal' ? '1 OF 3  ·  WHAT' : step === 'why' ? '2 OF 3  ·  WHY' : '3 OF 3  ·  WHEN'}
        </Text>

        {showSuccess && (
          <View style={s.successOverlay}>
            <Text style={s.successKicker}>GOAL'D IN</Text>
            <Text style={s.successBig}>GOAL'D IN ✓</Text>
            <Text style={s.successSub}>Your journey starts now.</Text>
          </View>
        )}

        {/* ================= GOAL ================= */}
        {step === 'goal' && (
          <>
            {buildFromGoal && (
              <View style={s.buildingOn}>
                <Text style={s.buildingOnLabel}>BUILDING ON</Text>
                <Text style={s.buildingOnTitle}>{buildFromGoal}</Text>
              </View>
            )}

            <Text style={s.h1}>{isBuildingFromGoal ? "What's next?" : 'What do you want to do?'}</Text>

            <Text style={s.copy}>
              {isBuildingFromGoal ? 'Keep building on what you started.' : 'Big or small. Just start here.'}
            </Text>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="I want to..."
              placeholderTextColor="#667"
              style={s.input}
              multiline
            />

            <Pressable onPress={() => setShowOutcomeDetail((open) => !open)}
              accessibilityRole="button" style={s.simpleLink}>
              <Text style={s.simpleLinkText}>
                {showOutcomeDetail ? '− Hide what success looks like' : '+ Add what success looks like (optional)'}
              </Text>
            </Pressable>
            {showOutcomeDetail && (
              <TextInput
                value={outcome}
                onChangeText={setOutcome}
                placeholder="What would you like to achieve or improve?"
                placeholderTextColor="#888888"
                style={[s.input, {minHeight:78,fontSize:16,marginBottom:8}]}
                multiline
                accessibilityLabel="Describe the result you want, optional"
              />
            )}

            <Pressable
              onPress={() => {
                setSpeechTarget('title');
                void startListening();
              }}
              style={s.speak}
            >
              <Text style={s.speakText}>{speechListening ? '🎙 LISTENING… TAP TO STOP' : '🎙 SAY IT'}</Text>
            </Pressable>

            <Pressable onPress={() => setShowGoalIdeas((v) => !v)} style={s.ideasToggle}>
              <Text style={s.ideasToggleText}>{showGoalIdeas ? 'Hide ideas −' : 'Need ideas? +'}</Text>
            </Pressable>

            {showGoalIdeas && (
              <View style={{ gap: 10, marginBottom: 18 }}>
                {['Get stronger', 'Feel better', 'Get organized', 'Make more money', 'Learn something', 'Surprise me'].map(
                  (idea) => (
                    <Pressable key={idea} onPress={() => setTitle(idea)} style={s.idea}>
                      <Text style={s.ideaText}>{idea}</Text>
                    </Pressable>
                  )
                )}
              </View>
            )}

            <Pressable
              style={s.primary}
              onPress={() => {
                if (!title.trim()) {
                  Alert.alert('What are we accomplishing?', "Tell GOAL'D IN what you want to make happen.");
                  return;
                }
                setStep('why');
                setWhySuggestions([]);
setWhySuggestionsLoading(true);

void getWhySuggestions(title.trim())
  .then((suggestions) => {
    setWhySuggestions(suggestions);
  })
  .catch((error) => {
    console.error('Could not load WHY suggestions:', error);
  })
  .finally(() => {
    setWhySuggestionsLoading(false);
  });
              }}
            >
              <Text style={s.primaryText}>NEXT →</Text>
            </Pressable>
          </>
        )}

        {/* ================= WHY ================= */}
        {step === 'why' && (
          <>
            <Text style={s.h1}>Why does it matter?</Text>
            <Text style={s.copy}>A few words are enough.</Text>
            <View style={s.whyInputWrap}>
              <TextInput
                value={why}
                onChangeText={setWhy}
                placeholder={whyFollowUpQuestion || 'What would be different? (optional)'}
                placeholderTextColor="#888888"
                style={s.whyInput}
                multiline
                accessibilityLabel="Tell your coach why this goal matters"
              />
              <Pressable
                onPress={() => {
                  whySpeechBaseRef.current = why.trim();
                  setSpeechTarget('why');
                  void startListening();
                }}
                style={s.whyMic}
                accessibilityRole="button"
                accessibilityLabel="Speak your why"
              >
                  <Text style={s.whyMicText}>🎙</Text>
              </Pressable>
            </View>

            {whySuggestionsLoading ? (
              <Text style={s.whyHelpText}>Finding a few ideas…</Text>
            ) : whySuggestions.length > 0 ? (
              <>
                <Text style={s.pickLabel}>OR PICK A REASON</Text>
                <View style={s.wrap}>
                {whySuggestions.slice(0, 4).map((reason) => {
                  const selected = whyReasons.includes(reason);
                  return (
                    <Pressable
                      key={reason}
                      onPress={() =>
                        setWhyReasons((current) =>
                          current.includes(reason)
                            ? current.filter((item) => item !== reason)
                            : [...current, reason]
                        )
                      }
                      style={[s.reasonChip, selected && s.reasonChipSelected]}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text style={[s.reasonText, selected && s.reasonTextSelected]}>
                        {selected ? '✓ ' : ''}{reason}
                      </Text>
                    </Pressable>
                  );
                })}
                </View>
              </>
            ) : null}

            <Pressable
              style={s.primary}
              onPress={() => setStep('deadline')}
              accessibilityRole="button"
            >
              <Text style={s.primaryText}>NEXT →</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setWhy('');
                setWhyReasons([]);
                setWhyBarriers([]);
                setStep('deadline');
              }}
              accessibilityRole="button"
            >
              <Text style={s.whySkipText}>Not sure yet</Text>
            </Pressable>

            <Pressable onPress={() => setStep('goal')}>
              <Text style={s.backText}>← Back</Text>
            </Pressable>
          </>
        )}

        {/* ================= CLARIFICATION ================= */}
        {step === 'clarification' && (
          <>
            <Text style={s.h1}>One quick question</Text>

            <Text style={s.copy}>
              {clarificationQuestion ?? 'What would help us understand your goal better?'}
            </Text>

            {clarificationOptions.map((option, index) => (
              <Pressable
                key={index}
                style={[s.primary, clarificationAnswer === option && s.primarySelected]}
                onPress={() => {
                  setClarificationAnswer(option);
                  clarificationRef.answer = option;
                }}
              >
                <Text style={[s.primaryText, clarificationAnswer === option && { color: '#111' }]}>
                  {clarificationAnswer === option ? '✓ ' : ''}
                  {option}
                </Text>
              </Pressable>
            ))}

            <TextInput
              value={clarificationAnswer}
              onChangeText={(v) => {
                setClarificationAnswer(v);
                clarificationRef.answer = v;
              }}
              placeholder="Or tell us in your own words..."
              placeholderTextColor="#666"
              style={[s.input, { minHeight: 80 }]}
              multiline
            />

            <Pressable
              style={s.primary}
              onPress={() => {
                if (!clarificationAnswer.trim()) {
                  Alert.alert('One quick answer', 'Choose an option or tell us in your own words.');
                  return;
                }
                clarificationRef.answer = clarificationAnswer;
                void create();
              }}
            >
              <Text style={s.primaryText}>NEXT →</Text>
            </Pressable>

            <Pressable onPress={() => setStep('why')}>
              <Text style={s.backText}>← Back</Text>
            </Pressable>
          </>
        )}

        {/* ================= WHEN ================= */}
        {step === 'deadline' && (
          <>
            <Text style={s.h1}>When does this fit?</Text>
            <Text style={s.copy}>Choose what feels right. You can change it later.</Text>

            <View style={s.whenPanel}>
              <Text style={s.whenLabel}>IS THERE A FINISH LINE?</Text>
              <View style={s.rowGap}>
                <Pressable
                  onPress={() => setGoalTimingKind('finish-line')}
                  style={[s.half, goalTimingKind === 'finish-line' && s.halfOn]}
                  accessibilityRole="button"
                >
                  <Text style={[s.halfText, goalTimingKind === 'finish-line' && { color: '#0B0B0B' }]}>FINISH LINE</Text>
                </Pressable>
                <Pressable
                  onPress={() => setGoalTimingKind('ongoing')}
                  style={[s.half, goalTimingKind === 'ongoing' && s.halfOn]}
                  accessibilityRole="button"
                >
                  <Text style={[s.halfText, goalTimingKind === 'ongoing' && { color: '#0B0B0B' }]}>ONGOING</Text>
                </Pressable>
                <Pressable
                  onPress={() => setGoalTimingKind('undecided')}
                  style={[s.half, goalTimingKind === 'undecided' && s.halfOn]}
                  accessibilityRole="button"
                >
                  <Text style={[s.halfText, goalTimingKind === 'undecided' && { color: '#0B0B0B' }]}>NOT SURE</Text>
                </Pressable>
              </View>
              {showTargetDate && (
                <View style={{ marginTop: 14 }}>
                  <Text style={s.whenLabel}>TARGET DATE · OPTIONAL</Text>
                  <Pressable onPress={() => setShowGoalTargetPicker(true)} style={s.pickButton}>
                    <Text style={s.pickButtonText}>
                      {goalTargetDate ? goalTargetDate.toLocaleDateString() : '+ CHOOSE A TARGET DATE'}
                    </Text>
                  </Pressable>
                  {goalTargetDate && (
                    <Pressable onPress={() => setGoalTargetDate(null)}>
                      <Text style={s.whenMuted}>Clear target date</Text>
                    </Pressable>
                  )}
                  {showCoachOptions && (
                    <TextInput
                      value={eventName}
                      onChangeText={setEventName}
                      placeholder="Event name (optional)"
                      placeholderTextColor="#888888"
                      style={[s.input, { marginTop: 10, minHeight: 56, height: 56, paddingVertical: 12, fontSize: 16 }]}
                    />
                  )}
                </View>
              )}
            </View>

            {/* The important personalization questions must not hide behind "More options". */}
            <Pressable
              onPress={() => setShowCoachOptions((current) => !current)}
              style={[s.pathFitCard, showCoachOptions && s.pathFitCardOpen]}
              accessibilityRole="button"
              accessibilityLabel="Make this Path fit me. Optional Coach questions."
              accessibilityState={{ expanded: showCoachOptions }}
            >
              <Text style={s.pathFitKicker}>✦ MAKE THIS PATH FIT ME · OPTIONAL</Text>
              <Text style={s.pathFitTitle}>Help Coach understand your starting point</Text>
              <Text style={s.pathFitBody}>
                {runningGoal
                  ? 'Your running experience and what you want to achieve help Coach suggest better sessions and meaningful milestones.'
                  : 'A little about your experience, resources or situation helps Coach suggest a more useful Current Move.'}
              </Text>
              {runningGoal && (
                <View style={s.pathFitPreview}>
                  <Text style={s.pathFitPreviewText}>• Starting level: {runningExperience === 'regular' ? 'Run regularly' : runningExperience === 'some' ? 'Can run a little' : runningExperience === 'starting' ? 'Just starting' : 'Tell Coach'}</Text>
                  <Text style={s.pathFitPreviewText}>• Desired outcome: {runningObjectiveDescription(runningObjective) ?? 'Tell Coach'}</Text>
                </View>
              )}
              <View style={s.pathFitCallToAction}>
                <Text style={s.pathFitActionText}>
                  {showCoachOptions ? 'HIDE COACH QUESTIONS  ↑' : coachContextCount > 0 ? `REVIEW MY DETAILS (${coachContextCount})  →` : 'PERSONALIZE MY PATH  →'}
                </Text>
              </View>
            </Pressable>

            {showCoachOptions && goalTimingKind !== 'ongoing' && (
              <View style={s.whenPanel}>
                <Text style={s.whenLabel}>HOW WOULD YOU LIKE TO WORK ON THIS? · OPTIONAL</Text>
                <Text style={s.whenMuted}>Coach can suggest the right kind of Path, or you can choose. No extra milestones are required.</Text>
                {([
                  ['coach', 'LET COACH SUGGEST', 'The Path fits the kind of goal I described.'],
                  ['checklist', 'SIMPLE CHECKLIST', 'Practical tasks, one outcome, no artificial milestones.'],
                  ['guided', 'GUIDED PATH', 'Meaningful achievements and an adaptable Current Move.'],
                ] as const).map(([value, label, desc]) => (
                  <Pressable key={value} onPress={() => setPathShapeChoice(value)}
                    accessibilityRole="radio" accessibilityState={{ selected: pathShapeChoice === value }}
                    style={[s.whenOption, pathShapeChoice === value && s.whenOptionOn]}>
                    <Text style={s.whenOptionText}>{pathShapeChoice === value ? '✓  ' : ''}{label}</Text>
                    <Text style={s.whenMuted}>{desc}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {runningGoal && showCoachOptions && (
              <View style={s.whenPanel}>
                <Text style={s.whenLabel}>COACH · MAKE THIS RUNNING PATH FIT YOU</Text>
                <Text style={s.whenPrompt}>How comfortable are you with running right now?</Text>
                {([
                  ['starting', 'Just starting'],
                  ['some', 'I can run a little'],
                  ['regular', 'Experienced — I run regularly'],
                  ['unsure', 'Not sure yet'],
                ] as const).map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setRunningExperience(value)}
                    style={[s.whenOption, runningExperience === value && s.whenOptionOn]}
                  >
                    <Text style={s.whenOptionText}>{runningExperience === value ? '✓  ' : ''}{label}</Text>
                  </Pressable>
                ))}
                <Text style={[s.whenPrompt, {marginTop:18}]}>What would you like running to lead to?</Text>
                {([
                  ['improve_time', 'Improve my time or pace'],
                  ['finish_distance', 'Finish the distance'],
                  ['join_event', 'Take part in an event'],
                  ['ongoing_running', 'Keep running regularly'],
                  ['unsure', 'Not sure yet'],
                ] as const).map(([value, label]) => (
                  <Pressable key={value} onPress={() => setRunningObjective(value)}
                    style={[s.whenOption,runningObjective === value && s.whenOptionOn]}>
                    <Text style={s.whenOptionText}>{runningObjective === value ? '✓  ' : ''}{label}</Text>
                  </Pressable>
                ))}
                {(runningObjective === 'improve_time' ||
                  (runningObjective === 'unsure' && inferRunningObjective([title,outcome,clarificationRef.answer].join(' ')) === 'improve_time')) && (
                  <TextInput
                    value={runningPerformanceDetail}
                    onChangeText={setRunningPerformanceDetail}
                    placeholder="Recent finish time or time goal (optional)"
                    placeholderTextColor="#888888"
                    style={[s.input,{minHeight:58,height:58,fontSize:15,marginTop:10,paddingVertical:12}]}
                    accessibilityLabel="Optional known running time or target"
                  />
                )}
                <Pressable onPress={() => setWantsBeginnerPlan((current) => !current)} style={s.whenOption}>
                  <Text style={s.whenOptionText}>{wantsBeginnerPlan ? '✓  ' : ''}Build a beginner run/walk plan</Text>
                </Pressable>
                {scheduleType === 'repeat' && scheduleDays.length === 1 && (
                  <Text style={s.whenMuted}>Coach can suggest more days, but won't add them without asking.</Text>
                )}
              </View>
            )}

            {showCoachOptions && (
              <View style={s.coachStartingPanel}>
                <Text style={s.whenLabel}>ANYTHING ELSE COACH SHOULD KNOW? · OPTIONAL</Text>
                <Text style={s.whenMuted}>
                  Experience, tools you have, what feels difficult, or what you would like to avoid. You can update this later.
                </Text>
                <TextInput
                  value={pathStartingPoint}
                  onChangeText={setPathStartingPoint}
                  placeholder={runningGoal ? 'e.g. I usually run 2 km and prefer outdoor routes' : 'e.g. I have the tools but need help choosing where to start'}
                  placeholderTextColor="#888888"
                  style={s.pathFitInput}
                  multiline
                  maxLength={500}
                  accessibilityLabel="Optional starting point or constraints for Coach"
                />
                <Text style={s.pathFitPrivacy}>Coach planning context · Not automatically shared with Circle</Text>
              </View>
            )}

            <Pressable
              onPress={() => setShowScheduleBuilder((current) => !current)}
              style={s.scheduleSpotlight}
              accessibilityRole="button"
              accessibilityLabel="Choose when to work on this goal. Optional schedule."
              accessibilityState={{ expanded: showScheduleBuilder }}
            >
              <Text style={s.scheduleSpotlightKicker}>◷ MAKE TIME FOR IT · OPTIONAL</Text>
              <Text style={s.scheduleSpotlightTitle}>Choose days and times that work for you</Text>
              <Text style={s.scheduleSpotlightBody}>
                {scheduleIsSet ? describeSchedule(scheduleType, scheduleDays, deadline) : 'Coach can plan around your availability without setting an end date.'}
              </Text>
              <Text style={s.scheduleSpotlightAction}>
                {showScheduleBuilder ? 'HIDE SCHEDULE  ↑' : scheduleIsSet ? 'EDIT MY SCHEDULE  →' : 'SET MY SCHEDULE  →'}
              </Text>
            </Pressable>

            {showScheduleBuilder && (
              <View style={s.builder}>
                <Text style={s.whenLabel}>CHOOSE DAYS AND TIMES</Text>

                <View style={s.rowGap}>
                  <Pressable
                    onPress={() => setScheduleType('once')}
                    style={[s.half, scheduleType === 'once' && s.halfOn]}
                  >
                    <Text style={[s.halfText, scheduleType === 'once' && { color: '#0B0B0B' }]}>ONE TIME</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setScheduleType('repeat')}
                    style={[s.half, scheduleType === 'repeat' && s.halfOn]}
                  >
                    <Text style={[s.halfText, scheduleType === 'repeat' && { color: '#0B0B0B' }]}>REPEATING</Text>
                  </Pressable>
                </View>

                {scheduleType === 'once' && (
                  <View style={[s.builder, { marginBottom: 18 }]}>
                    <Text style={s.sectionLabel}>CHOOSE DATE & TIME</Text>
                    <Pressable onPress={() => setShowTimePicker(true)} style={s.pickButton}>
                      <Text style={s.pickButtonText}>{deadline || '+ SELECT DATE & TIME'}</Text>
                    </Pressable>
                  </View>
                )}

                {scheduleType === 'repeat' && (
                  <>
                    <Text style={s.sectionLabel}>CHOOSE DAYS</Text>

                    <View style={[s.wrap, { marginBottom: 18 }]}>
                      {[
                        { label: 'SUN', day: 1 },
                        { label: 'MON', day: 2 },
                        { label: 'TUE', day: 3 },
                        { label: 'WED', day: 4 },
                        { label: 'THU', day: 5 },
                        { label: 'FRI', day: 6 },
                        { label: 'SAT', day: 7 },
                      ].map(({ label, day }) => {
                        const selected = scheduleDays.some((item) => item.day === day);
                        return (
                          <Pressable key={day} onPress={() => toggleScheduleDay(day)} style={[s.dayChip, selected && s.dayChipOn]}>
                            <Text style={[s.dayChipText, selected && { color: '#0B0B0B' }]}>{label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <Text style={s.sectionLabel}>CHOOSE TIME</Text>

                    {scheduleDays.length === 0 ? (
                      <Text style={s.helpText}>Choose a day first.</Text>
                    ) : (
                      <View style={s.daysPanel}>
                        {scheduleDays.map((item) => {
                          const label = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][item.day - 1];
                          return (
                            <View key={item.day} style={s.dayPanel}>
                              <Text style={s.dayPanelLabel}>{label}</Text>
                              <View style={s.wrap}>
                                {item.times.map((time) => (
                                  <Pressable key={time} onPress={() => removeTimeFromDay(item.day, time)} style={s.timeChip}>
                                    <Text style={s.timeChipText}>{formatScheduleTime(time)} ×</Text>
                                  </Pressable>
                                ))}
                              </View>
                              <Pressable
                                onPress={() => {
                                  setActiveScheduleDay(item.day);
                                  setPendingTime(defaultTimePickerDate());
                                  setShowCustomPicker(true);
                                }}
                                style={[s.pickButton, { marginTop: 8 }]}
                              >
                                <Text style={s.pickButtonText}>+ ADD TIME</Text>
                              </Pressable>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </>
                )}
              </View>
            )}

            {showScheduleBuilder && (
              <>
            <Pressable
              onPress={async () => {
                const suggestion = await getSuggestedSchedule({ goalTitle: title, why, barriers: whyBarriers });

                if (!suggestion) {
                  Alert.alert("Couldn't create a schedule", 'Try again or make your schedule manually.');
                  return;
                }

                setScheduleType(suggestion.type);

                if (suggestion.type === 'repeat') {
                  setScheduleDays(suggestion.days.map((day) => ({ day, times: [suggestion.time] })));
                }

                setShowScheduleBuilder(true);
              }}
              style={s.suggestedButton}
            >
              <Text style={s.link}>Use Coach's suggestion</Text>
            </Pressable>

            <Text style={s.whenMuted}>Or type it:</Text>

            <TextInput
              value={deadline}
              onChangeText={setDeadline}
              placeholder="e.g. Friday at 5 PM, every morning"
              placeholderTextColor="#666"
              style={[s.input, { minHeight: 56, height: 56, paddingVertical: 12 }]}
            />
              </>
            )}

            {showCoachOptions && (
            <Pressable onPress={() => setAutoPrepareNextMove((current) => !current)}
              accessibilityRole="checkbox" accessibilityState={{ checked: autoPrepareNextMove }}
              style={{ borderWidth: 1, borderColor: '#64512C', borderRadius: 12, padding: 13, marginTop: 16 }}>
              <Text style={{ color: '#E9C369', fontWeight: '800', fontSize: 12 }}>
                {autoPrepareNextMove ? '☑' : '☐'} PREPARE MY CURRENT MOVE
              </Text>
              <Text style={{ color: '#BDBDBD', lineHeight: 18, fontSize: 12, marginTop: 4 }}>
                Coach may prepare a suggestion after each session. You choose when to start.
              </Text>
            </Pressable>
            )}
            <Pressable accessibilityRole="button" disabled={saving||quickHistoryLoading} onPress={()=>void previewQuickHistory()} style={{paddingVertical:12}}><Text style={s.link}>{quickHistoryLoading?'Loading private history…':'Review recent workouts for this Path (optional)'}</Text></Pressable>
            {quickHistoryContext&&<View style={{borderWidth:1,borderColor:'#64512C',borderRadius:12,padding:12,gap:8}}><Text style={s.copy}>{quickHistoryContext.summary}</Text><Pressable accessibilityRole="checkbox" accessibilityState={{checked:includeQuickHistory}} onPress={()=>setIncludeQuickHistory(v=>!v)}><Text style={s.link}>{includeQuickHistory?'☑':'☐'} Include this summary in the Coach request</Text></Pressable><Text style={s.copy}>Only this displayed summary is sent to Coach for this Path if selected, including reported work and recovery choices. Reflection notes and HR readings are not sent. Do not include anything you want to keep private.</Text><Pressable onPress={()=>{setQuickHistoryContext(null);setIncludeQuickHistory(false);}}><Text style={s.link}>Remove summary</Text></Pressable></View>}
            <View style={{ marginTop: 20 }}>
              <GoalItButton onPress={create} disabled={saving} loading={saving} />
            </View>

            <Pressable onPress={() => setStep('why')}>
              <Text style={s.backText}>← Back</Text>
            </Pressable>
          </>
        )}

        <GoalTimePicker
          show={showGoalTargetPicker}
          initialDate={goalTargetDate ?? defaultTimePickerDate()}
          onCancel={() => setShowGoalTargetPicker(false)}
          onAdd={(date) => {
            setGoalTargetDate(date);
            setShowGoalTargetPicker(false);
          }}
        />

        <GoalTimePicker
          show={showCustomPicker}
          showDate={false}
          initialDate={pendingTime}
          addedTimes={
            activeScheduleDay !== null
              ? scheduleDays.find((item) => item.day === activeScheduleDay)?.times.map(formatScheduleTime) ?? []
              : []
          }
          onCancel={() => setShowCustomPicker(false)}
          onAdd={(date) => {
            // add the chosen time to the day the user tapped, not to every selected day
            if (activeScheduleDay !== null) addTimeToDay(activeScheduleDay, date);
            setActiveScheduleDay(null);
            setShowCustomPicker(false);
          }}
        />

        <GoalTimePicker
          show={showTimePicker}
          initialDate={oneTimeDate ?? defaultTimePickerDate()}
          onCancel={() => setShowTimePicker(false)}
          onAdd={(date) => {
            setOneTimeDate(date);
            setShowTimePicker(false);
            setDeadline(
              date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
            );
          }}
        />

        {step === 'outcome' && (
          <>
            <Text style={s.h1}>GOAL IT.</Text>

            <Text style={s.copy}>Describe the result you want. GOAL'D IN will use this to build the path.</Text>

            <TextInput
              value={outcome}
              onChangeText={setOutcome}
              placeholder="Work to achieve"
              placeholderTextColor="#666"
              style={s.input}
              multiline
            />

            <GoalItButton
              disabled={saving}
              loading={saving}
              onPress={() => {
                setShowTimePicker(false);
                void create();
              }}
            />

            <Pressable onPress={() => setStep('why')}>
              <Text style={s.backText}>← Back</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0B0B0D', padding: 24, paddingTop: 70 },
  topBack: { alignSelf: 'flex-start', paddingVertical: 12, paddingHorizontal: 4, marginBottom: 8 },
  topBackText: { color: '#D8B24A', fontSize: 14, fontWeight: '900' },
  brand: { color: '#F0D06A', fontWeight: '900', letterSpacing: 3 },
  stepIndicator: { color: '#A78A49', fontSize: 11, fontWeight: '800', letterSpacing: 1.6, marginTop: 22 },
  successOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#090909',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
  successKicker: { color: '#F2CF63', fontSize: 16, fontWeight: '800', letterSpacing: 4 },
  successBig: { color: '#FFFFFF', fontSize: 42, fontWeight: '900', marginTop: 18 },
  successSub: { color: '#999', fontSize: 17, marginTop: 12 },
  buildingOn: { marginBottom: 18, padding: 14, borderWidth: 1, borderColor: '#D8B24A', borderRadius: 12 },
  buildingOnLabel: { color: '#D8B24A', fontSize: 12, fontWeight: '900', letterSpacing: 1.2, marginBottom: 6 },
  buildingOnTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  h1: { fontSize: 30, lineHeight: 35, color: '#E5E5E5', fontWeight: '700', marginTop: 14 },
  copy: { color: '#A9A9A9', fontSize: 15, lineHeight: 21, marginTop: 9, marginBottom: 18 },
  input: {
    minHeight: 94,
    backgroundColor: '#121214',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    color: '#E5E5E5',
    fontSize: 20,
    padding: 18,
    textAlignVertical: 'top',
  },
  speak: { marginTop: 10, alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 12 },
  speakText: { color: '#D4AF37', fontWeight: '700' },
  ideasToggle: { alignSelf: 'flex-start', marginTop: 6, marginBottom: 12, paddingVertical: 12 },
  ideasToggleText: { color: '#D8B24A', fontSize: 14, fontWeight: '700' },
  idea: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: '#3A3426', backgroundColor: '#111111' },
  ideaText: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center' },
  pickLabel: { color: '#D8B24A', marginTop: 14, marginBottom: 10, fontWeight: '800', fontSize: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  reasonChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: '#D8B24A', backgroundColor: 'transparent' },
  reasonChipSelected: { backgroundColor: '#D8B24A' },
  reasonText: { color: '#D8B24A', fontWeight: '800', fontSize: 14 },
  reasonTextSelected: { color: '#111111' },
  whyCoachNote: { backgroundColor: '#181715', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#514427', marginTop: 2, marginBottom: 2 },
  whyCoachLabel: { color: '#D8B24A', fontWeight: '800', fontSize: 12, marginBottom: 8 },
  whyCoachQuestion: { color: '#E5E5E5', fontSize: 16, lineHeight: 23 },
  whyCoachHint: { color: '#A9A9A9', fontSize: 13, marginTop: 8 },
  whyInputWrap: { minHeight: 106, borderColor: '#6A542A', borderWidth: 1, borderRadius: 16, backgroundColor: '#121214' },
  whyInput: { color: '#FFFFFF', fontSize: 17, padding: 16, paddingBottom: 48, minHeight: 106, textAlignVertical: 'top' },
  whyMic: { position: 'absolute', right: 12, bottom: 10, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#282316' },
  whyMicText: { color: '#E3BC5D', fontSize: 13, fontWeight: '800' },
  whyHelpText: { color: '#A9A9A9', fontSize: 14, lineHeight: 21, marginBottom: 12 },
  whyReassurance: { color: '#A9A9A9', fontSize: 13, lineHeight: 20, marginTop: 24 },
  whyDisabled: { opacity: 0.42 },
  whySkipText: { color: '#A9A9A9', textAlign: 'center', marginTop: 18, fontSize: 14 },
  sectionLabel: { color: '#D8B24A', fontWeight: '900', fontSize: 16, marginTop: 28, marginBottom: 14 },
  followUpQuestion: { color: '#D8B24A', fontSize: 16, fontWeight: '700', marginBottom: 10 },
  goldInput: {
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8B24A',
    borderRadius: 10,
    padding: 14,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  link: { color: '#D8B24A', fontWeight: '800', fontSize: 15 },
  barrierChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderWidth: 1, borderColor: '#D8B24A', backgroundColor: 'transparent' },
  barrierText: { color: '#D8B24A', fontWeight: '800', fontSize: 14 },
  builder: { marginTop: 14, padding: 16, borderWidth: 1, borderColor: '#3A3426', borderRadius: 16, backgroundColor: '#111111' },
  whenPanel: { marginTop: 12, padding: 14, borderWidth: 1, borderColor: '#3A3426', borderRadius: 16, backgroundColor: '#111111' },
  whenLabel: { color: '#D8B24A', fontSize: 13, fontWeight: '900', marginBottom: 12, letterSpacing: 0.5 },
  whenPrompt: { color: '#EAEAEA', fontSize: 16, lineHeight: 23, marginBottom: 12, fontWeight: '700' },
  whenMuted: { color: '#A9A9A9', fontSize: 13, lineHeight: 19, marginTop: 10, marginBottom: 8 },
  whenOption: { borderWidth: 1, borderColor: '#4A4232', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginTop: 8 },
  whenOptionOn: { borderColor: '#D8B24A', backgroundColor: '#272217' },
  whenOptionText: { color: '#E3D5AE', fontSize: 14, lineHeight: 19 },
  rowGap: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  half: { flex: 1, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: '#D8B24A', backgroundColor: '#111111', alignItems: 'center' },
  halfOn: { backgroundColor: '#D8B24A' },
  halfText: { color: '#D8B24A', fontWeight: '800', fontSize: 12 },
  pickButton: { borderWidth: 1, borderColor: '#D8B24A', borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  pickButtonText: { color: '#D8B24A', fontWeight: '900' },
  dayChip: { minWidth: 72, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: '#D8B24A', backgroundColor: '#111111', alignItems: 'center' },
  dayChipOn: { backgroundColor: '#D8B24A' },
  dayChipText: { color: '#FFFFFF', fontWeight: '900' },
  helpText: { color: '#8E8E93', marginTop: 4, marginBottom: 8 },
  daysPanel: { padding: 14, borderWidth: 1, borderColor: '#3A3426', borderRadius: 14, backgroundColor: '#111111' },
  dayPanel: { marginBottom: 16 },
  dayPanelLabel: { color: '#D8B24A', fontWeight: '900', marginBottom: 8, letterSpacing: 1 },
  timeChip: { borderWidth: 1, borderColor: '#D8B24A', borderRadius: 99, paddingVertical: 8, paddingHorizontal: 12 },
  timeChipText: { color: '#D8B24A', fontWeight: '800' },
  suggestedButton: { paddingVertical: 12, alignItems: 'flex-start', marginBottom: 8 },
  simpleLink: { minHeight: 48, justifyContent: 'center', paddingVertical: 10, marginTop: 10, alignSelf: 'flex-start' },
  simpleLinkText: { fontSize: 14, color: '#D8B24A', fontWeight: '800' },
  // Visible benefits, expandable details: same simple GOAL IT flow.
  pathFitCard: { marginTop: 16, padding: 16, borderWidth: 1.5, borderColor: '#BE9852', borderRadius: 17, backgroundColor: '#1A1710' },
  pathFitCardOpen: { borderColor: '#F0D06A' },
  pathFitKicker: { fontSize: 11, letterSpacing: 0.7, color: '#EAC776', fontWeight: '900', marginBottom: 8 },
  pathFitTitle: { color: '#FAF6EB', fontSize: 18, lineHeight: 23, fontWeight: '800' },
  pathFitBody: { color: '#C9C3B6', fontSize: 13, lineHeight: 19, marginTop: 6 },
  pathFitPreview: { marginTop: 9, gap: 3 },
  pathFitPreviewText: { color: '#D7B976', fontSize: 12, lineHeight: 17 },
  pathFitCallToAction: { alignSelf: 'stretch', borderRadius: 10, borderWidth: 1, borderColor: '#A88948', marginTop: 13, paddingVertical: 11, paddingHorizontal: 12, alignItems: 'center' },
  pathFitActionText: { color: '#F0D06A', fontWeight: '900', fontSize: 12, letterSpacing: 0.4 },
  coachStartingPanel: { borderWidth: 1, borderColor: '#51452E', borderRadius: 14, padding: 13, marginTop: 8, backgroundColor: '#121213' },
  pathFitInput: { minHeight: 86, color: '#F4F1E8', fontSize: 15, lineHeight: 21, textAlignVertical: 'top', borderWidth: 1, borderColor: '#5B503B', backgroundColor: '#1B1B1B', borderRadius: 11, padding: 13, marginTop: 8 },
  pathFitPrivacy: { fontSize: 11, color: '#98958D', marginTop: 8 },
  scheduleSpotlight: { marginTop: 12, padding: 14, borderRadius: 15, backgroundColor: '#131313', borderWidth: 1, borderColor: '#62512C' },
  scheduleSpotlightKicker: { color: '#D8B24A', fontSize: 11, letterSpacing: 0.5, fontWeight: '900' },
  scheduleSpotlightTitle: { color: '#EEE8D9', fontWeight: '700', fontSize: 15, marginTop: 7 },
  scheduleSpotlightBody: { color: '#A9A9A9', fontSize: 12, lineHeight: 18, marginTop: 4 },
  scheduleSpotlightAction: { color: '#E6C16B', fontWeight: '900', fontSize: 12, marginTop: 10, letterSpacing: 0.3 },
  primary: {
    backgroundColor: '#F0D06A',
    minHeight: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    paddingHorizontal: 24,
    shadowColor: '#D6AA3F',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  primarySelected: { backgroundColor: '#D8B24A' },
  primaryText: { color: '#090909', fontSize: 15, fontWeight: '900', letterSpacing: 1.4 },
  backText: { color: '#A9A9A9', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 22 },
});
