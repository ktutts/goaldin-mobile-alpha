import type { GoalHorizon, PlanningMode } from '@/types/models';
import { classifyJourneyStyle, starterChecklist } from '@/lib/journeyStyle';

export type GoalClassification = {
  horizon: GoalHorizon;
  planningMode: PlanningMode;
};

export type MilestoneDraft = {
  title: string;
  description: string | null;
  weight: number;
  position: number;
  nextMove?: {
    title: string;
    estimatedMinutes?: number | null;
    whyThisMove: string | null;
    steps: string[];
  } | null;
};

type ClassifyGoalInput = {
  title: string;
  deadline?: string | null;
};

type BuildMilestoneInput = {
  title: string;
  outcome?: string | null;
  why?: string | null;
  deadline?: string | null;
  horizon: GoalHorizon;
  planningMode: PlanningMode;
  pathStyle?: 'checklist' | 'guided' | 'ongoing';
};

function daysUntil(deadline?: string | null): number | null {
  if (!deadline) return null;

  const target = new Date(deadline);

  if (Number.isNaN(target.getTime())) {
    return null;
  }

  const now = new Date();

  const difference = target.getTime() - now.getTime();

  return Math.ceil(difference / (1000 * 60 * 60 * 24));
}

export function classifyGoal(
  input: ClassifyGoalInput
): GoalClassification {
  const title = input.title.toLowerCase();
  const days = daysUntil(input.deadline);

  // Very short goal — finish it now.
  if (days !== null && days <= 1) {
    return {
      horizon: 'session',
      planningMode: 'finish',
    };
  }

  // Short goal — finish within a few days.
  if (days !== null && days <= 7) {
    return {
      horizon: 'week',
      planningMode: 'milestones',
    };
  }

  // Longer goals that naturally change over time.
  const evolvingKeywords = [
    'shape',
    'fitness',
    'lose weight',
    'lose fat',
    'weight loss',
    'muscle',
    'stronger',
    'health',
    'run',
    '5k',
    '10k',
    'marathon',
    'habit',
    'sleep',
    'business',
    'save',
    'debt',
  ];

  const isEvolving = evolvingKeywords.some((word) =>
    title.includes(word)
  );

  if (isEvolving) {
    return {
      horizon: 'evolving',
      planningMode: 'weekly_replan',
    };
  }

  // Longer defined goal/project.
  if (days !== null && days > 7) {
    return {
      horizon: 'project',
      planningMode: 'milestones',
    };
  }

  // No deadline yet.
  return {
    horizon: 'project',
    planningMode: 'milestones',
  };
}

export function buildMilestoneDrafts(
  input: BuildMilestoneInput
): MilestoneDraft[] {
  const {
    title,
    outcome,
    why,
    deadline,
    horizon,
    planningMode,
  } = input;

  const target = outcome?.trim() || title.trim();

  const reason = why?.trim()
    ? `Why this matters: ${why.trim()}`
    : null;

  const deadlineText = deadline
    ? `Target date: ${deadline}`
    : null;

  const description = [reason, deadlineText]
    .filter(Boolean)
    .join(' • ') || null;

  const style = input.pathStyle ?? classifyJourneyStyle({ title, outcome });
  if (style === 'ongoing') {
    return [{
      title: `Keep growing: ${target}`,
      description: 'Reached when: I personally confirm a meaningful achievement in this ongoing practice. The practice itself continues.',
      weight: 100, position: 0,
      nextMove: {
        title: `Make one meaningful move toward ${title.trim()}`,
        estimatedMinutes: null,
        whyThisMove: 'One practical action I can choose to take today.',
        steps: ['Choose a manageable action that fits today.', 'Do what I choose and record what actually happened.'],
      },
    }];
  }
  if (style === 'checklist') {
    const list = starterChecklist(title, outcome);
    return [{
      title: `Complete: ${list.outcome}`,
      description: `Reached when: I confirm the practical arrangements or tasks are complete as I intended.`,
      weight: 100,
      position: 0,
      nextMove: {
        title: list.title,
        estimatedMinutes: null,
        whyThisMove: 'Work through the items that apply. Coach and Circle help are optional.',
        steps: list.steps,
      },
    }];
  }

  /*
   * QUICK GOAL
   * Example:
   * Make a birthday cake tonight.
   */
  if (horizon === 'session') {
    return [
      {
        title: `Finish: ${target}`,
        description,
        weight: 100,
        position: 0,
      },
    ];
  }

  /*
   * EVOLVING GOAL
   *
   * Example:
   * Get in shape
   * Lose 30 pounds by June 1
   * Why: cruise
   *
   * We DON'T pretend to know the entire path today.
   * We establish the target, execute this week,
   * measure what happened, then replan.
   */
  if (
    horizon === 'evolving' ||
    planningMode === 'weekly_replan'
  ) {
    return [
      {
        title: `Define the target: ${target}`,
        description,
        weight: 10,
        position: 0,
      },
      {
        title: 'Complete this week’s plan',
        description:
          'Focus on the actions that move the goal forward this week.',
        weight: 30,
        position: 1,
      },
      {
        title: 'Review results and adjust',
        description:
          'Measure what happened, keep what worked, and change what did not.',
        weight: 20,
        position: 2,
      },
      {
        title: `Reach: ${target}`,
        description,
        weight: 40,
        position: 3,
      },
    ];
  }

  /*
   * ONE-WEEK GOAL
   */
  if (horizon === 'week') {
    return [
      {
        title: `Define exactly what done means`,
        description,
        weight: 20,
        position: 0,
      },
      {
        title: `Make the first meaningful move`,
        description: `Start moving toward: ${target}`,
        weight: 30,
        position: 1,
      },
      {
        title: `Finish: ${target}`,
        description,
        weight: 50,
        position: 2,
      },
    ];
  }

  /* No invented halfway milestones for projects with an unknown route.
   * One actual outcome remains in view while Coach adapts subsequent Moves. */
  return [{
    title: `Achieve: ${target}`,
    description: `Reached when: I confirm the actual outcome has been achieved.`,
    weight: 100,
    position: 0,
    nextMove: {
      title: `Take the next useful action toward ${title.trim()}`,
      estimatedMinutes: null,
      whyThisMove: 'The route can adapt as actual work is recorded.',
      steps: [
        'Choose one manageable action that will move this goal forward.',
        'Do the action and record what actually happened so Coach can help with the next Move.',
      ],
    },
  }];
}
