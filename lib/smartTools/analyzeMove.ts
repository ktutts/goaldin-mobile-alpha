import type { SmartToolsContext, ToolSuggestion, TimerStage } from './types';
import { getMoveTimingPolicy } from './moveTimingPolicy';

export type MoveToolProfile = {
  planningOnly: boolean;
  timerApplicable: boolean;
  heartRate: boolean;
  rhythm: boolean;
  tuner: boolean;
  drawerLayout: boolean;
  prompt: string;
};

/** Local, explainable suggestions. Never invent a device connection or a time. */
export function getMoveToolProfile(context: SmartToolsContext): MoveToolProfile {
  const move = (context.nextMoveTitle || '').trim().toLowerCase();
  const timing = getMoveTimingPolicy(context);
  const text = [context.goalTitle, context.milestoneTitle, context.nextMoveTitle, ...context.steps]
    .filter(Boolean).join(' ').toLowerCase();
  const planningOnly = /\b(plan|planning|choose|select|decide|schedule|outline|research|compare|prepare|sketch|design|buy|purchase|order|shop|read|write|watch|gather)\b/.test(move) &&
    !/\b(start (the )?(run|walk|workout)|perform|practice|exercise|complete an? interval)\b/.test(move);
  const heartRate = timing.offerTimer && !planningOnly && /\b(5k|run|running|jog|jogging|walk|walking|cycling|bike|cardio|rowing|workout|exercise|fitness|intervals?|aerobic|treadmill)\b/.test(text);
  const tuner = !planningOnly && timing.reason !== 'sensitive' && /\b(guitar|ukulele|violin|cello|bass guitar|tuning|tune strings)\b/.test(text);
  const rhythm = !planningOnly && timing.reason !== 'sensitive' && /\b(metronome|rhythm|tempo|beat|strum|strumming|chord|guitar|piano|drum|drumming|music practice|violin|ukulele|dance steps)\b/.test(text);
  const drawerLayout = /\b(drawer|organizer|organiser|compartment|utensil divider|drawer insert)\b/.test(text);
  const prompt = timing.reason === 'sensitive'
    ? 'Handle this at your own pace. Coach can help with information or a specific request to someone you choose.'
    : timing.reason === 'administrative'
    ? 'Coach can help you work through the arrangements or decisions, one task at a time.'
    : planningOnly
    ? 'This is a planning Move. Coach can help with a checklist and examples; start a timer only if you choose.'
    : heartRate ? 'For this activity: connect an optional heart-rate sensor, then start your timer when ready.'
    : (tuner || rhythm) ? 'For this practice: use the tuner or rhythm tool if they help, then start when ready.'
    : drawerLayout ? 'For this project: use the layout helper or examples, then record your progress.'
    : 'Coach can help you get ready, find examples, or record what you actually did.';
  return { planningOnly, timerApplicable: timing.offerTimer, heartRate, rhythm, tuner, drawerLayout, prompt };
}

// Convert ONE clearly stated duration per step to a stage. Multiple different
// durations in one step (e.g. "walk 1 min, run 2 min x5") are ambiguous without
// repetition parsing; do not invent a timer for them.
function singleDuration(text: string): number | null {
  const pattern = /\b(\d+(?:\.\d+)?)\s*[- ]?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/gi;
  const matches = [...text.matchAll(pattern)];
  if (matches.length !== 1 || /\b(?:repeat|repeated|sets?|rounds?|cycles?)\b|(?:\bx|×)\s*\d+\b|\b\d+\s*(?:times|rounds|sets)\b/i.test(text)) return null;
  const amount = Number(matches[0][1]);
  const unit = matches[0][2].toLowerCase();
  const seconds = unit.startsWith('h') ? amount * 3600 : unit.startsWith('s') ? amount : amount * 60;
  return Number.isFinite(seconds) && seconds >= 1 && seconds <= 4 * 3600 ? Math.round(seconds) : null;
}

// A narrow, deterministic walk/run interval parser. A complex instruction is
// NEVER silently dropped while surrounding steps become a misleading timer.
// Example: "Run for 1 minute, then walk for 1.5 minutes. Repeat this for 20 minutes."
function intervalStages(step: string): TimerStage[] | null {
  const verb='run|jog|walk|cycle|bike|ride|row|sprint|rest|recover|work|swim';
  const unit='seconds?|secs?|minutes?|mins?|hours?|hrs?';
  const duration=`(\\d+(?:\\.\\d+)?)\\s*[- ]?\\s*(${unit})`;
  const sequence=new RegExp(`\\b(${verb})\\s+(?:for\\s+)?${duration}\\s*[,;]?\\s*(?:then|and|followed\\s+by|/)\\s*(${verb})\\s+(?:for\\s+)?${duration}\\b`,'i');
  const repeat=new RegExp(`\\b(?:repeat(?:\\s+(?:this|that|the\\s+(?:sequence|pattern|interval|cycle)))?\\s+for|continue(?:\\s+(?:alternating|this))?\\s+for)\\s+${duration}\\b`,'i');
  const match=sequence.exec(step);
  const total=repeat.exec(step);
  if (!match || !total) return null;
  // If there are other durations or instructions in the step, require review.
  const allDurations=[...step.matchAll(/\b\d+(?:\.\d+)?\s*[- ]?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/gi)];
  if (allDurations.length!==3) return null;
  const seconds=(value:string, u:string):number=>{
    const n=Number(value),unitName=u.toLowerCase();
    return Math.round(n*(unitName.startsWith('h')?3600:unitName.startsWith('s')?1:60));
  };
  const one=seconds(match[2],match[3]);
  const two=seconds(match[5],match[6]);
  const totalSeconds=seconds(total[1],total[2]);
  if (one<1 || two<1 || totalSeconds<one+two || totalSeconds>4*3600) return null;
  // Only auto-build whole cycles. Partial or ambiguous cycles need user review.
  const cycles=totalSeconds/(one+two);
  if (!Number.isInteger(cycles) || cycles>40) return null;
  const stages:TimerStage[]=[];
  const label=(verb:string)=>verb.charAt(0).toUpperCase()+verb.slice(1).toLowerCase();
  for (let i=0;i<cycles;i++) {
    stages.push({label:`${label(match[1])} · interval ${i+1}/${cycles}`,seconds:one});
    stages.push({label:`${label(match[4])} · interval ${i+1}/${cycles}`,seconds:two});
  }
  return stages;
}

function hasDuration(step:string):boolean {
  return /\b\d+(?:\.\d+)?\s*[- ]?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i.test(step);
}

/** Ask for review rather than generating a misleading partial workout. */
export function needsTimerReview(context:SmartToolsContext):boolean {
  if (!getMoveTimingPolicy(context).offerTimer || getMoveToolProfile(context).planningOnly) return false;
  return context.steps.some(step=>hasDuration(step) && !intervalStages(step) && singleDuration(step)===null);
}

export function analyzeMove(context: SmartToolsContext): ToolSuggestion[] {
  const tools: ToolSuggestion[] = [];
  const profile = getMoveToolProfile(context);
  const stages: TimerStage[] = [];
  if (profile.timerApplicable && !profile.planningOnly && !needsTimerReview(context)) {
    for (const step of context.steps) {
      const intervals=intervalStages(step);
      if (intervals) { stages.push(...intervals); continue; }
      const seconds=singleDuration(step);
      if (seconds!==null) stages.push({label:step,seconds});
    }
    if (stages.length>0) {
      tools.push({id:'guided-timer',type:'timer',label:stages.length>1?'Guided timer':stages[0].label,
        reason:'Explicit timing found in Current Move checklist (including repeated intervals)',
        suggestedSeconds:stages.reduce((sum,stage)=>sum+stage.seconds,0),timerStages:stages,editable:true});
    } else {
      const seconds=singleDuration(context.nextMoveTitle);
      if (seconds!==null) tools.push({id:'move-timer',type:'timer',label:context.nextMoveTitle,
        reason:'Explicit duration in Current Move title',suggestedSeconds:seconds,editable:true});
    }
  }
  if (profile.heartRate) {
    tools.push({id:'activity-tracking',type:'activity_tracking',label:'Track activity',
      reason:'Physical activity in this Move; recording starts only when you start the timer',editable:false});
  }
  if (/\b(rowing|rower|ergometer|concept2)\b/i.test(context.nextMoveTitle)) {
    tools.push({id:'rowing-equipment',type:'equipment',label:'Rowing machine',
      reason:'Rowing activity identified',editable:false});
  }
  if (/\b(how do i|how to|where do i start|don't know|dont know|not sure|beginner|first time|help me|what should i|no experience)\b/i.test(
    [context.nextMoveTitle,...context.steps].join(' '))) {
    tools.push({id:'proactive-guidance',type:'guidance',label:'ASK YOUR COACH',
      reason:'The Move mentions uncertainty or asks for help',editable:false});
  }
  return tools;
}
