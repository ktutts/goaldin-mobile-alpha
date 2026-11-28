import { publicWorkoutCatalog } from './workout-catalog.generated.ts';
import { writtenCheckinUpdate } from './checkin-conversation.ts';

// Select context from the actual user request, never from a caller-supplied
// catalog, private journal history, resource results or AI-generated drafts.
const fitness = /\b(?:5\s?k|10\s?k|half.marathon|marathon|workouts?|exercise|fitness|gym|cardio|aerobic|strength|resistance|weightlifting|lifting weights|weight training|muscle|body composition|lose (?:fat|weight)|fat loss|fat burning|weight loss|endurance|running|run|jog(?:ging)?|walk(?:ing)?|row(?:ing|er)?|cycl(?:e|ing)|bike|swim(?:ming)?|mobility|sprints?|heart.rate|bpm|zoned.in|training zones|dumbbells?|kettlebells?|treadmill|squats?|push.ups?)\b/i;
const clean=(value:unknown,limit=700)=>typeof value==='string'?value.slice(0,limit):'';
const supportedModes=new Set(['','checkin-coach','move-assist','quick-move','continue-milestone','program-plan','discovery-followup','discovery-experience','discovery']);
export function workoutContextForRequest(value:unknown):boolean {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const r=value as Record<string,unknown>,mode=clean(r.mode,40);
  if(!supportedModes.has(mode))return false;
  if(mode==='discovery')return clean(r.direction,32).toUpperCase()==='MOVE'||fitness.test(clean(r.userMessage));
  if(mode==='checkin-coach'){
    // A direct follow-up wins; active fitness goals are not a reason to push workouts into a private life reflection.
    return fitness.test(clean(r.followUp)||writtenCheckinUpdate(r));
  }
  const goal=r.goalContext&&typeof r.goalContext==='object'?r.goalContext as Record<string,unknown>:{};
  return fitness.test([r.goalTitle,r.userMessage,r.nextMoveTitle,r.moveTitle,r.item,r.currentMilestone,r.title,r.idea,r.question,r.blocker,goal.statedGoal,goal.desiredOutcome].map(v=>clean(v)).join(' '));
}
export function planWorkoutContext(title:string,outcome:string,whenContext:string):boolean {
  return fitness.test([title,outcome,whenContext].map(v=>clean(v,1200)).join(' '));
}
const guidance = `\n\nZONED IN / GOAL'D IN — SERVER-OWNED WORKOUT KNOWLEDGE (public app capabilities, not clinical evidence):
${JSON.stringify(publicWorkoutCatalog)}
Use only if relevant to the person's actual request. Never turn grief, family, practical tasks, or other non-fitness goals into workouts. Preserve the existing response JSON schema and all safety, intent, schedule, privacy and approval rules. The four named purposes are a compact training vocabulary, NOT a hierarchy, medical prescription or actual measured HR zones. Custom is a program option, not a fifth zone. A single program can mix purposes across stages. Blue is a valuable foundation and body-composition option, including resistance and strength; muscle growth depends on suitable load, reps, progressive training and recovery, not a particular heart rate. Fat oxidation during a session is not proof of body fat loss. Do not prescribe individual BPM from a color. Do not infer ability, equipment, injury clearance, available time, HR, readiness or recent results. Use the latest explicit request and confirmed experience. If important details are missing, ask one focused question or offer an adaptable low-risk example, not a compulsory questionnaire. Avoid training through pain; higher effort is optional and appropriate only to the person's readiness. Examples are editable starting points, not a fixed library limit. You can propose new resistance, cardio and mixed workouts with clear exercise, duration or sets/reps, recovery and optional equipment alternatives. Match the stated time budget including warm-up/rest/cooldown unless the person explicitly specifies main-activity time only. Do not invent a template ID or say a custom draft is already saved.\nAPP CAPABILITIES: GOAL'D IN LIVE offers stopwatch, countdown, intervals and Workout Studio (up to eight initial stages, optional stage cues, editable training purpose, session-wide optional HR target). Users can manually save a local program or share it to an accepted Circle connection for review; no automatic share, invite, group session, workout history sync, real-HR broadcast, device connection or goal progress. Local laptop timer casting is an Android development preview only; do not offer it as a public production capability. The standalone ZONED IN app and trainer multi-participant sessions are not released. Historical health records are distinct from live BLE HR; never imply a particular wearable is supported without verification. Do not imply a Coach text proposal automatically creates a LIVE program, starts a timer, or applies a change. Offer a manual review/use of LIVE or the existing Current Move only where useful. Never treat a finished timer as a confirmed goal or milestone.\n`;
export function withWorkoutGuidance(systemPrompt:string, relevant:boolean):string {
  return relevant?systemPrompt+guidance:systemPrompt;
}
