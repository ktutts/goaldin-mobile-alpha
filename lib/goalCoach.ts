import { workoutCoachCatalog } from "../packages/zoned-in-engine/core/workoutCatalog";
import { keepUsersActivityName, polishCoachText, userSource } from "@/lib/coachCopy";
import { supabase } from "@/lib/supabase";
import { chooseGoalSupportTone } from "@/lib/goalSupport";
import type { GoalSupportTone } from "@/lib/goalSupport";


// V8 — Remember the owner's explicit GOAL IT choices in later Coach requests.
// Never look up a goal by an ambiguous title, never consult another user's data,
// and do not treat missing context as evidence of beginner experience.
export type SavedGoalIntent = {
  goalId: string;
  statedGoal: string | null;
  desiredOutcome: string | null;
  clarificationAnswer: string | null;
  goalKind: 'finish-line' | 'ongoing' | 'undecided' | null;
  pathStyle?: 'checklist' | 'guided' | 'ongoing' | null;
  supportTone?: GoalSupportTone;
  targetDate: string | null;
  namedEvent: string | null;
  chosenScheduleDays: Array<{ day: number; times: string[] }>;
  runningExperience: 'regular' | 'some' | 'starting' | 'unsure' | null;
  runningObjective: string | null;
  performanceDetail: string | null;
  wantsBeginnerPlan: boolean | null;
};

const trimField = (v: unknown, max = 240): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

export async function readOwnGoalIntent(goalTitle: string, goalId?: string): Promise<SavedGoalIntent | null> {
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    const userId = auth?.user?.id;
    if (authError || !userId) return null;
    let resolvedId = trimField(goalId, 80);
    if (resolvedId) {
      // An explicit ID must still belong to the authenticated owner.
      const { data, error } = await supabase.from('goals')
        .select('id').eq('id', resolvedId).eq('user_id', userId).maybeSingle();
      if (error || !data) return null;
    } else {
      const title = trimField(goalTitle, 180);
      if (!title) return null;
      // Only resolve exact, uniquely named ACTIVE goals. No "latest match"
      // fallback that might quietly use the wrong person's journey.
      const { data, error } = await supabase.from('goals')
        .select('id').eq('user_id', userId).eq('status', 'active')
        .eq('title', title).limit(2);
      if (error || !data || data.length !== 1) return null;
      resolvedId = String(data[0].id);
    }
    const { data: event, error: eventError } = await supabase.from('events')
      .select('metadata').eq('user_id', userId).eq('object_id', resolvedId)
      .eq('event_type', 'goal_created')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (eventError || !event?.metadata || typeof event.metadata !== 'object') return null;
    const meta: any = event.metadata;
    const intent = meta.goal_context && typeof meta.goal_context === 'object'
      ? meta.goal_context : {};
    const when = meta.when_context && typeof meta.when_context === 'object'
      ? meta.when_context : {};
    const experience = intent.running_experience ?? when.running_experience;
    const kind = when.goal_type_choice;
    const times = Array.isArray(when.schedule_days) ? when.schedule_days.slice(0, 7) : [];
    const chosenScheduleDays: SavedGoalIntent['chosenScheduleDays'] = times.flatMap((item: any) => {
      const day = Number(item?.day);
      if (!Number.isInteger(day) || day < 1 || day > 7) return [];
      return [{ day, times: (Array.isArray(item?.times) ? item.times : [])
        .filter((v: unknown): v is string => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v))
        .slice(0, 6) }];
    });
    return {
      goalId: resolvedId!,
      statedGoal: trimField(intent.stated_goal ?? meta.title),
      desiredOutcome: trimField(intent.desired_outcome, 500),
      clarificationAnswer: trimField(intent.clarification_answer, 400),
      goalKind: ['finish-line', 'ongoing', 'undecided'].includes(kind) ? kind : null,
      pathStyle: ['checklist', 'guided', 'ongoing'].includes(intent.path_style) ? intent.path_style : null,
      supportTone: chooseGoalSupportTone(String(intent.stated_goal ?? meta.title ?? goalTitle), intent.path_style),
      targetDate: /^\d{4}-\d{2}-\d{2}$/.test(when.target_date) ? when.target_date : null,
      namedEvent: trimField(when.event_name),
      chosenScheduleDays,
      runningExperience: ['regular', 'some', 'starting', 'unsure'].includes(experience) ? experience : null,
      runningObjective: trimField(intent.running_objective ?? when.running_objective, 80),
      performanceDetail: trimField(intent.performance_detail ?? when.running_performance_detail),
      wantsBeginnerPlan: typeof when.wants_beginner_plan === 'boolean'
        ? when.wants_beginner_plan : null,
    };
  } catch (error) {
    console.warn('Personal GOAL IT choices unavailable; Coach will not invent them.', error);
    return null;
  }
}

export type GoalCoachResponse = {
  message: string;
  action:
    | "KEEP_MOVE"
    | "ADJUST_MOVE"
    | "RESCHEDULE"
    | "ADJUST_PATH"
    | "RECONSIDER_GOAL";
moveStatus: "unchanged" | "completed" | "needs_adaptation";
suggestedCompletedSteps?: string[];
 recordedProgress?: {
  entryType:
    | "result"
    | "learned"
    | "decision"
    | "blocker"
    | "need"
    | "note";
  content: string;
} | null;
need?: {
  title: string;
  category?: string | null;
  status: "open" | "resolved";
  solutionType?: "product" | "service" | "information" | "person" | "other";
} | null;
  proposedMove?: {
    title: string;
    minutes: number | null;
    steps: string[];
  } | null;

};
export async function getGoalCoachResponse(input: {
  goalTitle: string;
  goalId?: string;
  nextMoveTitle: string;
  nextMoveMinutes?: number | null;
  nextMoveSteps?: string[];
completedSteps?: string[];
  milestones?: string[];

  progressEntries?: Array<{
    entry_type: string;
    content: string;
    created_at?: string;
  }>;

  userMessage: string;
}): Promise<GoalCoachResponse | null> {
  try {
    const goalContext = await readOwnGoalIntent(input.goalTitle, input.goalId);
    const { data, error } = await supabase.functions.invoke("goal-coach", {
      body: { ...input, ...(goalContext ? { goalContext } : {}), trainingCatalog: workoutCoachCatalog() },
    });

    if (error || !data) {
      console.log("GOAL'D IN Coach unavailable.", error);
      return null;
    }
    const source = userSource(
      input.goalTitle, input.nextMoveTitle, input.userMessage,
      ...(input.progressEntries ?? []).map((entry) => entry.content),
    );
    if (typeof data.message === 'string') data.message = polishCoachText(data.message, source);
    if (data.proposedMove && typeof data.proposedMove.title === 'string' && Array.isArray(data.proposedMove.steps)) {
      data.proposedMove = {
        ...data.proposedMove,
        title: keepUsersActivityName(polishCoachText(data.proposedMove.title, source), input.userMessage, input.nextMoveTitle),
        steps: data.proposedMove.steps.map((step: string) => polishCoachText(step, source)).filter(Boolean),
      };
    }

    return data as GoalCoachResponse;
  } catch (error) {
    console.log("GOAL'D IN Coach failed.", error);
    return null;
  }
}

// Multi-step programs are DRAFTS, not ordinary single Next Move coaching.
// A caller must show the proposal and obtain user approval before saving it.
export type GoalProgramMove = { title: string; steps: string[]; minutes: number | null };
export type GoalProgramPhase = { title: string; description: string; moves: GoalProgramMove[] };
export type CoachEvidence = {
  title: string;
  organization: string;
  url: string;
  note: string;
  origin: 'curated' | 'search';
};
export type CoachScheduleAdvice = {
  headline: string;
  explanation: string;
  optionalChange: string;
  permissionRequired: true;
};
export type GoalProgram = {
  title: string;
  summary: string;
  estimatedWeeks: number | null;
  phases: GoalProgramPhase[];
  scheduleAdvice?: CoachScheduleAdvice | null;
  sources?: CoachEvidence[];
  researchStatus?: 'curated' | 'live' | 'unavailable';
};

export async function getGoalProgramProposal(input: {
  goalTitle: string;
  goalId?: string;
  userMessage: string;
  goalKind?: 'finite' | 'ongoing';
  currentMilestone?: string;
  existingMilestones?: string[];
  scheduleSummary?: string;
  researchOptIn?: boolean;
  kneeReadiness?: 'still' | 'better' | 'unsure';
  progressEntries?: Array<{ entry_type: string; content: string; created_at?: string }>;
}): Promise<GoalProgram | null> {
  try {
    const goalContext = await readOwnGoalIntent(input.goalTitle, input.goalId);
    const derivedKind = goalContext?.goalKind === 'ongoing' ? 'ongoing' :
      goalContext?.goalKind === 'finish-line' ? 'finite' : undefined;
    const { data, error } = await supabase.functions.invoke('goal-coach', {
      body: { mode: 'program-plan', ...input, trainingCatalog: workoutCoachCatalog(),
        goalKind: input.goalKind ?? derivedKind,
        ...(goalContext ? { goalContext } : {}) },
    });
    if (error || !data || data.error) {
      console.warn('Could not request a goal program:', error ?? data?.error);
      return null;
    }
    const plan = data.program;
    if (!plan || typeof plan.title !== 'string' || !Array.isArray(plan.phases) ||
      plan.phases.length === 0 || !plan.phases.every((phase: any) =>
        typeof phase.title === 'string' && Array.isArray(phase.moves) &&
        phase.moves.length > 0 && phase.moves.every((move: any) =>
          typeof move.title === 'string' && Array.isArray(move.steps)))) return null;
    return plan as GoalProgram;
  } catch (error) {
    console.warn('Goal program request failed:', error);
    return null;
  }
}


// A request for help RIGHT NOW is not a request for a multi-week program.
// This produces one reviewable action. It never saves or starts anything.
export type QuickMoveProposal = {
  milestoneTitle: string;
  milestonePurpose: string;
  move: { title: string; steps: string[]; minutes: number | null };
  note: string;
  activityMinutes: number;
  totalMinutes: number | null;
};
export async function getQuickMoveProposal(input: {
  goalTitle: string;
  goalId?: string;
  userMessage: string;
  activityMinutes: number;
  kneeReadiness?: 'still' | 'better' | 'unsure';
  lastMilestone?: string;
  previousActions?: string[];
  progressEntries?: Array<{ entry_type: string; content: string; created_at?: string }>;
}): Promise<QuickMoveProposal | null> {
  try {
    const goalContext = await readOwnGoalIntent(input.goalTitle, input.goalId);
    const { data, error } = await supabase.functions.invoke('goal-coach', {
      body: { mode: 'quick-move', ...input, trainingCatalog: workoutCoachCatalog(), ...(goalContext ? { goalContext } : {}) },
    });
    if (error || data?.error) {
      console.warn('Quick move unavailable:', error ?? data?.error);
      return null;
    }
    const proposal = data?.proposal;
    if (!proposal || typeof proposal.milestoneTitle !== 'string' ||
      !proposal.milestoneTitle.trim() || typeof proposal.move?.title !== 'string' ||
      !proposal.move.title.trim() || !Array.isArray(proposal.move?.steps) ||
      !proposal.move.steps.every((item: unknown) => typeof item === 'string')) return null;
    const source = userSource(
      input.goalTitle, input.userMessage, input.lastMilestone,
      ...(input.progressEntries ?? []).map((entry) => entry.content),
    );
    proposal.milestoneTitle = polishCoachText(proposal.milestoneTitle, source);
    proposal.milestonePurpose = polishCoachText(String(proposal.milestonePurpose ?? ''), source);
    proposal.move.title = keepUsersActivityName(polishCoachText(proposal.move.title, source), input.userMessage);
    proposal.move.steps = proposal.move.steps.map((step: string) => polishCoachText(step, source)).filter(Boolean);
    proposal.note = polishCoachText(String(proposal.note ?? ''), source);
    if (!proposal.move.steps.length) proposal.move.steps = [`Do ${proposal.move.title} at a comfortable pace.`];
    return proposal as QuickMoveProposal;
  } catch (error) {
    console.warn('Quick move failed:', error);
    return null;
  }
}


/** V20: help with ONE unfinished real-world task, not a new Path or Move.
 * The response stays private and read-only until the owner acts on it.
 */
export type MoveAssistance = {
  guidance: string;
  suggestedActions: string[];
};
export async function getMoveAssistance(input: {
  goalId: string;
  goalTitle: string;
  moveTitle: string;
  item: string;
  completedItems?: string[];
}): Promise<MoveAssistance | null> {
  if (!input.goalId || !input.item.trim()) return null;
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return null;
    const { data: owned, error: ownerError } = await supabase.from('goals')
      .select('id').eq('id', input.goalId).eq('user_id', auth.user.id).maybeSingle();
    if (ownerError || !owned) return null;
    const goalContext = await readOwnGoalIntent(input.goalTitle, input.goalId);
    const { data, error } = await supabase.functions.invoke('goal-coach', {
      body: {
        mode: 'move-assist', trainingCatalog: workoutCoachCatalog(), goalId: input.goalId,
        goalTitle: input.goalTitle, moveTitle: input.moveTitle,
        item: input.item.slice(0, 300),
        completedItems: (input.completedItems ?? []).slice(0, 20),
        ...(goalContext ? { goalContext } : {}),
      },
    });
    if (error || !data || typeof data.guidance !== 'string' || !data.guidance.trim()) return null;
    return {
      guidance: data.guidance.trim().slice(0, 900),
      suggestedActions: (Array.isArray(data.suggestedActions) ? data.suggestedActions : [])
        .filter((v: unknown): v is string => typeof v === 'string' && !!v.trim())
        .slice(0, 3).map((v: string) => v.trim().slice(0, 240)),
    };
  } catch (error) {
    console.warn('Move assistance is unavailable; nothing was changed.', error);
    return null;
  }
}
