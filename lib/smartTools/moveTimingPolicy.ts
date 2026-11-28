/**
 * V21: A duration estimate is not consent to offer or start a timer.
 * Use timers for real timed activity or an explicit countdown request, not
 * administrative, conversational, or emotionally sensitive responsibilities.
 * This only controls suggestions and UI. It never alters stored progress.
 */
export type MoveTimingContext = {
  goalTitle?: string | null;
  milestoneTitle?: string | null;
  nextMoveTitle?: string | null;
  steps?: readonly string[] | null;
  estimatedMinutes?: number | null;
};
export type MoveTimingPolicy = {
  offerTimer: boolean;
  showEstimatedMinutes: boolean;
  mayStartEstimatedTimer: boolean;
  reason: 'sensitive' | 'administrative' | 'timed-activity' | 'explicit-timer' | 'untimed';
};
const SENSITIVE = /\b(?:funeral|memorial|celebration of life|burial|cremation|obituary|bereavement|grief|grieving|end.of.life|hospice)\b/i;
const ADMINISTRATIVE = /^(?:compile|collect|coordinate|arrange|organize|organise|plan|prepare|research|compare|review|choose|select|decide|discuss|talk|contact|call|phone|email|text|write|list|document|identify|find out|ask|gather|confirm|book|schedule|make arrangements|reach out|look into|request|read|reflect|log|summarize|celebrate|share|shop|purchase|order|pay|submit|fill out|create a list|check|consider|budget|estimate costs?|get quotes?|meet with)\b/i;
const ACTIVITY = /\b(?:run|running|jog|jogging|walk|walking|hike|hiking|swim|swimming|cycle|cycling|bike|biking|ride|riding|row|rowing|workout|exercise|lift|lifting|strength training|stretch|stretching|yoga|pilates|cardio|dance|dancing|practice|rehearse|meditate|breathing exercise|warm\s*up|cool\s*down|intervals?|sprints?)\b/i;
const EXPLICIT_TIMER = /\b(?:set|start|use|run|try|do)\s+(?:(?:a|the|my)\s+)?(?:timer|countdown|pomodoro)\b|\b(?:timed (?:session|workout|practice|exercise|intervals?|rounds?)|countdown timer)\b/i;
const DURATION = /\b\d+(?:\.\d+)?\s*[- ]?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i;

export function getMoveTimingPolicy(context: MoveTimingContext): MoveTimingPolicy {
  const goal = String(context.goalTitle ?? '');
  const milestone = String(context.milestoneTitle ?? '');
  const move = String(context.nextMoveTitle ?? '').trim();
  const steps = (context.steps ?? []).filter((value): value is string => typeof value === 'string');
  const sensitive = SENSITIVE.test([goal, milestone, move].join(' '));
  const admin = ADMINISTRATIVE.test(move);
  const explicitTimer = EXPLICIT_TIMER.test([move, ...steps].join(' '));
  const timedActivity = ACTIVITY.test(move);
  const hasExplicitDuration = DURATION.test([move, ...steps].join(' '));
  const intentionallyTimedFocus = /^(?:read|study|write|focus|draw|paint)\b/i.test(move) && hasExplicitDuration;
  const estimatedMinutes = Number(context.estimatedMinutes);
  const validEstimate = Number.isFinite(estimatedMinutes) && estimatedMinutes > 0 && estimatedMinutes <= 240;
  const offerTimer = !!move && !sensitive && (explicitTimer || intentionallyTimedFocus || (!admin && timedActivity));
  return {
    offerTimer,
    // An AI-guessed estimate should never look like a commitment to a timed session.
    showEstimatedMinutes: offerTimer && validEstimate && hasExplicitDuration,
    mayStartEstimatedTimer: offerTimer && validEstimate && hasExplicitDuration,
    reason: sensitive ? 'sensitive' : (explicitTimer || intentionallyTimedFocus) ? 'explicit-timer' : admin ? 'administrative'
      : timedActivity ? 'timed-activity' : 'untimed',
  };
}
