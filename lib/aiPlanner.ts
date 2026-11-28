import { coachAllowanceMessage } from './coachAllowance';
import { supabase } from '@/lib/supabase';
import type { GoalHorizon, PlanningMode } from '@/types/models';
import type { MilestoneDraft } from '@/lib/goalPlanner';
import { classifyJourneyStyle, type JourneyStyle } from '@/lib/journeyStyle';

export type AIPlan = {
  pathStyle?: JourneyStyle;
  normalizedTitle: string;
  outcome: string | null;
  horizon: GoalHorizon;
  planningMode: PlanningMode;
  needsClarification: boolean;
  clarificationQuestion: string | null;
  clarificationOptions: string[];
  milestones: MilestoneDraft[];
  firstMove: {
    title: string;
    estimatedMinutes?: number | null;
    whyThisMove: string | null;
    steps: string[];
  } | null;
  coachMessage: string | null;
  planStatus?: string;
};

type PlanningRequest = {
  title: string;
  outcome?: string | null;
  why?: string | null;
  deadline?: string | null;
  schedule?: string | null;
  whenContext?: string | null;
};

type GoalIntent = {
  experiencedRunner: boolean;
  timeImprovement: boolean;
  beginnerPlanRequested: boolean;
  ongoing: boolean;
  scheduleChosen: boolean;
  shortOneActionGoal: boolean;
  pathStyle: JourneyStyle;
};

const shortText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

// Treat only explicit GOAL IT answers as experience evidence. A 5K title by
// itself never means beginner, experienced, or competing in an event.
function explicitIntent(input: PlanningRequest, whenContext: string): GoalIntent {
  const when = whenContext.toLowerCase();
  const objective = `${input.title} ${input.outcome ?? ''}`.toLowerCase();
  const runningChoice = /running experience:\s*(?:experienced\s*\/\s*runs regularly|regular\b|experienced\b|i run regularly)/i.test(when);
  const beginnerRequested = /(?:beginner run\/walk explicitly requested:\s*yes|interested in a gradual beginner plan:\s*yes)/i.test(when);
  const fasterByChoice = /running objective:\s*improve an existing running finish time or pace|running objective:\s*improve_time/i.test(when);
  const fasterByWords = /\b(?:improv(?:e|ing)|beat|lower|reduce|faster|quicker|shave|personal best|personal record)\b.{0,65}\b(?:time|pace|speed|5\s?k|10\s?k|run|finish|record)\b|\b(?:time|pace|speed|5\s?k|10\s?k)\b.{0,45}\b(?:improv(?:e|ing)|faster|quicker|beat)\b/i.test(objective);
  const timingChosen = /goal type:\s*ongoing|goal type:\s*ongoing practice/i.test(when);
  const chosenSchedule = /chosen work schedule:\s*(?!not selected|none)/i.test(when) ||
    (!!input.schedule?.trim() && !/^not selected$/i.test(input.schedule.trim()));
  // Only unambiguous small one-action goals get a compactness safeguard.
  // A runner's 5K time goal, a restoration, and complex skills are not short.
  const simple = !/\b(?:5\s?k|10\s?k|marathon|restore|restoration|renovat|launch|build|learn|improve|business|train for|finish time|pace|record)\b/i.test(objective) &&
    (/^(?:i want to\s+)?(?:row(?: on a rower)?|walk|stretch|meditate|read)\b.{0,65}\b(?:\d{1,2}\s*(?:minutes?|mins?))\b/i.test(input.title.trim()) ||
     /^(?:i want to\s+)?(?:call|text|phone)\s+(?:my\s+)?[a-z][\w\s'-]{0,35}$/i.test(input.title.trim()));
  return {
    experiencedRunner: runningChoice,
    timeImprovement: fasterByChoice || fasterByWords,
    beginnerPlanRequested: beginnerRequested,
    ongoing: timingChosen,
    scheduleChosen: chosenSchedule,
    shortOneActionGoal: simple,
    pathStyle: /goal type:\s*(?:ongoing|ongoing practice)/i.test(when) ? 'ongoing' :
      /path shape choice:\s*checklist/i.test(when) ? 'checklist' :
      /path shape choice:\s*guided/i.test(when) ? 'guided' :
      classifyJourneyStyle({ title: input.title, outcome: input.outcome,
        goalType: /goal type:\s*(ongoing|ongoing practice|finish-line)/i.exec(when)?.[1] || null }),
  };
}

function isCompleteMove(move: any): boolean {
  return !!move && typeof move.title === 'string' && !!move.title.trim() &&
    (!('steps' in move) || (Array.isArray(move.steps) &&
      move.steps.every((step: unknown) => typeof step === 'string'))) &&
    (move.estimatedMinutes == null ||
      (typeof move.estimatedMinutes === 'number' &&
       Number.isFinite(move.estimatedMinutes) && move.estimatedMinutes > 0));
}

function inspectAIPlan(data: unknown, intent: GoalIntent, input: PlanningRequest): string[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['invalid JSON response'];
  const plan = data as Record<string, any>;
  if (plan.error) return ['planner returned an error'];
  if (plan.needsClarification === true) {
    const question = shortText(plan.clarificationQuestion);
    if (!question) return ['clarification lacks a real question'];
    if (intent.experiencedRunner && !intent.beginnerPlanRequested &&
        /\b(?:beginner|new to running|just starting|running experience|how experienced)\b/i.test(question))
      return ['asks again about explicitly stated running experience'];
    if (intent.scheduleChosen &&
        /\b(?:which days|what days|training days|choose your schedule|when do you want to train)\b/i.test(question))
      return ['asks again about the chosen schedule'];
    return [];
  }
  if (intent.pathStyle === 'checklist' && plan.pathStyle && plan.pathStyle !== 'checklist')
    return ['planner changed a practical checklist into a different Path type'];
  if (!Array.isArray(plan.milestones) || plan.milestones.length < 1 || plan.milestones.length > 12)
    return ['missing or unreasonable number of milestones'];
  if (!plan.milestones.every((m: any) => m && typeof m.title === 'string' && m.title.trim() &&
    (m.description == null || typeof m.description === 'string') &&
    (m.nextMove == null || isCompleteMove(m.nextMove))))
    return ['malformed milestone or proposed move'];
  if (!isCompleteMove(plan.firstMove)) return ['no actionable first Current Move'];
  const issues: string[] = [];
  const titles: string[] = plan.milestones.map((m: any) => String(m.title).trim());
  if (intent.pathStyle === 'checklist') {
    if (plan.milestones.length !== 1) issues.push('inflated checklist into arbitrary milestones');
    const moveSteps = plan.milestones[0]?.nextMove?.steps;
    if (!Array.isArray(moveSteps) || moveSteps.length < 3) issues.push('missing actionable checklist tasks');
  }
  const startText = [plan.firstMove.title, ...(plan.firstMove.steps ?? []),
    titles[0], plan.milestones[0].description].join(' ').toLowerCase();
  if (intent.shortOneActionGoal && titles.length > 2)
    issues.push('small one-action goal expanded into a multi-stage program');
  if (titles.some(title => /^(?:week|stage|phase|chapter)\s*\d+\b|^(?:begin|complete)\s+week\s*\d+\b/i.test(title)))
    issues.push('calendar stage presented as an accomplishment');
  if (intent.scheduleChosen && /^(?:pick|choose|set|decide|select)\b.{0,45}\b(?:training days|workout days|schedule|days to train)\b/i.test(plan.firstMove.title))
    issues.push('asks for a schedule the user already selected');
  const text = `${input.title} ${input.outcome ?? ''}`.toLowerCase();
  const isPlanningTheGoal = /\b(?:plan|create|organize|set up|make)\b.{0,25}\b(?:schedule|routine|plan|calendar)\b/.test(text);
  if (!isPlanningTheGoal && titles.some(title =>
    /^(?:set|choose|pick|create|build|plan|follow)\b.{0,45}\b(?:weekly|training|workout)\b.{0,35}\b(?:schedule|routine|plan)\b/i.test(title)))
    issues.push('administrative schedule mistaken for a major milestone');

  if (intent.experiencedRunner && !intent.beginnerPlanRequested) {
    if (/couch[ -]?to[ -]?5\s?k|beginner\s+(?:run|running|walk)|learn to run|first ever run|never run before|start running from scratch|one.minute run.{0,40}walk/i.test(startText))
      issues.push('beginner workout assigned to an experienced runner');
    if (titles.some(t => /\b(?:my first 5\s?k|first ever 5\s?k|learn to run|couch[ -]?to[ -]?5\s?k)\b/i.test(t)))
      issues.push('beginner achievement assigned to an experienced runner');
  }
  if (intent.experiencedRunner && intent.timeImprovement && !intent.beginnerPlanRequested) {
    if (titles.some(t => /^(?:establish|record|measure|determine|check|assess)\b.{0,45}\b(?:baseline|starting pace|starting time)\b/i.test(t)))
      issues.push('recording a baseline elevated into a milestone');
    const joined = titles.join(' | ');
    if (/\b(?:target race|first 5\s?k race|register for (?:a |the )?(?:race|event))\b/i.test(joined) &&
      !/\b(?:race|event)\b/i.test(input.outcome ?? ''))
      issues.push('race invented instead of requested performance improvement');
    const last = titles[titles.length - 1];
    if (!/\b(?:improv(?:e|ed|ement)|faster|quicker|pace|time|personal best|personal record|p\.?r\.?|p\.?b\.?|beat|performance|speed)\b/i.test(last))
      issues.push('summit ignores the intended faster-time outcome');
  }
  if (intent.ongoing && titles.some(t => /^(?:finish my entire|complete my entire|finish this life|reach the final end)\b/i.test(t)))
    issues.push('ongoing practice given an artificial final summit');
  return issues;
}

function repairInstructions(issues: string[], intent: GoalIntent): string {
  const requested = issues.join('; ');
  return [
    'PLAN QUALITY REPAIR — the previous draft contradicted the user or created false milestones.',
    `Issues to correct: ${requested}.`,
    'Keep the EXACT stated destination and experience. A Current Move is one concrete action; an earned Path Stone is recorded AFTER real effort; a Milestone is a significant demonstrable result, NOT a week, scheduling step or baseline check.',
    'Build only as many genuine milestones as the goal needs, including ONE for a simple goal. The route may be planned one Current Move at a time, with the user reviewing any change.',
    intent.pathStyle === 'checklist' ? 'CHECKLIST: exactly one outcome milestone; 3–6 concrete tasks within its firstMove.steps. No arbitrary first milestone or halfway point.' : '',
    intent.experiencedRunner && !intent.beginnerPlanRequested ? 'This person RUNS REGULARLY. Do not assign Couch-to-5K, novice run/walk workouts, or a first-ever-distance goal.' : '',
    intent.timeImprovement ? 'The destination is an actual improved finish time or pace, confirmed by the user, not merely finishing or registering for a race. Do not invent baseline numbers or target times.' : '',
    intent.ongoing ? 'Ongoing practice has NO artificial finish line.' : '',
    'Return the existing AIPlan JSON fields and an actionable firstMove; do not claim any work is complete.',
  ].filter(Boolean).join('\n');
}

export class PlanSafetyStop extends Error {}
export async function getAIPlan(input: PlanningRequest): Promise<AIPlan | null> {
  try {
    // Older callers sometimes appended timing choices inside WHY; newer
    // GOAL IT versions pass a separate whenContext. Keep both compatible.
    const marker = 'WHEN CONTEXT — user choices (do not treat suggestions as facts):';
    const combinedWhy = input.why ?? '';
    const markerIndex = combinedWhy.indexOf(marker);
    const userWhy = markerIndex >= 0 ? combinedWhy.slice(0, markerIndex).trim() : combinedWhy.trim();
    const whenContext = input.whenContext?.trim() ||
      (markerIndex >= 0 ? combinedWhy.slice(markerIndex).trim() : '');
    const intent = explicitIntent(input, whenContext);
    const baseBody = { ...input, why: userWhy || null, whenContext: whenContext || null };

    const requestPlan = async (body: typeof baseBody): Promise<unknown> => {
      const { data, error } = await supabase.functions.invoke('plan-goal', { body });
      if (error || !data) {
        console.warn('GOAL IT planner unavailable; no plan was saved from this response.');
        throw new PlanSafetyStop((await coachAllowanceMessage(error)) || 'Coach could not safely prepare this goal. Please try again. No goal was saved.');
      }
      return data;
    };

    let candidate = await requestPlan(baseBody);
    let issues = inspectAIPlan(candidate, intent, input);
    if (candidate === null) return null; // Do not retry a network outage.
    if (issues.length) {
      // One bounded retry only; never save a knowingly mismatched initial Path.
      // Do not print personal WHY, outcome, or full model responses to logs.
      console.warn('Initial GOAL IT plan needs a quality repair:', issues.join('; '));
      candidate = await requestPlan({
        ...baseBody,
        whenContext: [whenContext, repairInstructions(issues, intent)].filter(Boolean).join('\n\n'),
      });
      issues = inspectAIPlan(candidate, intent, input);
    }
    if (issues.length) {
      console.warn('GOAL IT planner could not produce a trustworthy draft:', issues.join('; '));
      throw new PlanSafetyStop('Coach could not prepare a reliable plan. Please clarify your goal and try again. Nothing was saved.');
    }
    return candidate as AIPlan;
  } catch (_error) {
    console.warn('GOAL IT planner request failed; no AI plan applied.');
    if (_error instanceof PlanSafetyStop) throw _error;
    throw new PlanSafetyStop('Coach could not safely prepare this goal. Please try again. No goal was saved.');
  }
}

export async function getWhySuggestions(title: string): Promise<string[]> {
  if (!title.trim()) return [];
  try {
    const { data, error } = await supabase.functions.invoke('plan-goal', {
      body: { mode: 'why-suggestions', title: title.trim() },
    });
    if (error || !Array.isArray(data?.suggestions)) return [];
    return data.suggestions
      .filter((item: unknown): item is string =>
        typeof item === 'string' && item.trim().length > 0)
      .map((item: string) => item.trim())
      .slice(0, 5);
  } catch (_error) {
    return [];
  }
}
