import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { prepareDiscoveryExperience } from '@/lib/discoveryCoach';
import type { CoachDiscovery, DiscoveryExperience } from '@/lib/discoveryCoach';

// Private, owner-only source context for goals created from Discovery.
// It is stored with goal_created in the existing events table (no migration).
// The identical snapshot is cached on the creating device for offline fallback.
export type DiscoveryGoalContext = {
  version: 1;
  title: string;
  idea: string;
  whyYou: string;
  category: string;
  experience: {
    invitation: string;
    tools: string[];
    steps: string[];
    safetyNote: string;
    resourceSearch: string;
    resourceLinks?: Array<{ title: string; url: string; kind: 'directory' }>;
  };
};

export const discoveryGoalContextKey = (goalId: string) =>
  `goaldin-discovery-context-v1-${goalId}`;

const shortText = (input: unknown, max: number): string =>
  typeof input === 'string' ? input.trim().slice(0, max) : '';

export function normalizeDiscoveryGoalContext(value: unknown): DiscoveryGoalContext | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, any>;
  const raw = source.experience;
  if (!raw || typeof raw !== 'object' || source.version !== 1) return null;
  const steps = Array.isArray(raw.steps) ? raw.steps
    .map((x: unknown) => shortText(x, 400)).filter(Boolean).slice(0, 12) : [];
  if (!steps.length) return null;
  const tools = Array.isArray(raw.tools) ? raw.tools
    .map((x: unknown) => shortText(x, 200)).filter(Boolean).slice(0, 12) : [];
  return {
    version: 1,
    title: shortText(source.title, 160),
    idea: shortText(source.idea, 1200),
    whyYou: shortText(source.whyYou, 700),
    category: shortText(source.category, 60),
    experience: {
      invitation: shortText(raw.invitation, 900),
      tools, steps,
      safetyNote: shortText(raw.safetyNote, 700),
      resourceSearch: shortText(raw.resourceSearch, 220),
      resourceLinks: Array.isArray(raw.resourceLinks) ? raw.resourceLinks.slice(0, 3).flatMap((link: any) => {
        const title = shortText(link?.title, 100);
        const url = shortText(link?.url, 350);
        // V23 only ships a vetted JustServe directory, not unverified model URLs.
        if (!title || link?.kind !== 'directory' || !/^https:\/\/www\.justserve\.org\/(?:projects)?\/?(?:\?.*)?$/i.test(url)) return [];
        return [{ title, url, kind: 'directory' as const }];
      }) : [],
    },
  };
}

/**
 * Preserve the exact prepared Discovery experience when the user chooses
 * MAKE IT A GOAL. Calling without a prepared experience is also supported:
 * Coach prepares it FIRST, before any goal is created.
 */
export async function createDiscoveryGoal(
  discovery: CoachDiscovery,
  preparedExperience?: DiscoveryExperience | null,
): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sign in to create a goal.');
  const title = shortText(discovery.title, 160);
  if (!title) throw new Error('This discovery needs a title.');
  const key = `goaldin-discovery-goal-${user.id}-${title.toLowerCase()}`;

  // Never create two goals because a person tapped twice, or overwrite an
  // existing Path just because they tried converting the same Discovery again.
  const existingId = await AsyncStorage.getItem(key);
  if (existingId) {
    const { data } = await supabase.from('goals')
      .select('id').eq('id', existingId).eq('user_id', user.id).maybeSingle();
    if (data?.id) return data.id;
  }

  const experience = preparedExperience ?? await prepareDiscoveryExperience(discovery);
  const snapshot = normalizeDiscoveryGoalContext({
    version: 1,
    title,
    idea: discovery.idea,
    whyYou: discovery.whyYou,
    category: discovery.category,
    experience,
  });
  if (!snapshot) throw new Error('The experience needs usable steps before it can become a Current Move. Please try again.');

  // A Discovery is an invitation to DO something first, not a commitment to
  // arbitrary AI-created phases. The person can expand the Path after trying it.
  const { data: goal, error: goalError } = await supabase.from('goals').insert({
    user_id: user.id, title, status: 'active', is_practice: false,
  }).select('id').single();
  if (goalError || !goal) throw new Error(goalError?.message || 'Could not create goal.');
  // Protect against duplicate goals after a partial network failure.
  await AsyncStorage.setItem(key, goal.id);

  const { data: milestone, error: milestoneError } = await supabase.from('milestones').insert({
    user_id: user.id, goal_id: goal.id,
    title: `First experience: ${title}`.slice(0, 160),
    description: 'Reached when: you confirm what you actually tried, learned or made. This does not automatically complete the overall goal.',
    weight: 1, position: 0, status: 'active',
  }).select('id').single();
  if (milestoneError || !milestone) throw new Error(`Goal created, but first milestone needs attention: ${milestoneError?.message ?? 'not saved'}`);

  const { error: actionError } = await supabase.from('actions').insert({
    user_id: user.id, goal_id: goal.id, milestone_id: milestone.id,
    title: `Try it: ${title}`.slice(0, 160),
    status: 'pending', type: 'task', position: 0,
    steps: snapshot.experience.steps,
    completed_steps: [],
    estimated_minutes: null, // Discovery does not promise a verified duration.
  });
  if (actionError) throw new Error(`Goal created, but Current Move needs attention: ${actionError.message}`);

  // Preserve actionable context across screens and devices. Nothing here is
  // visible to Circle and nothing is shared unless a later user action allows it.
  await AsyncStorage.setItem(discoveryGoalContextKey(goal.id), JSON.stringify(snapshot))
    .catch(error => console.warn('Could not cache private Discovery context:', error));
  const { error: eventError } = await supabase.from('events').insert({
    user_id: user.id, object_id: goal.id, event_type: 'goal_created',
    metadata: {
      title,
      source: 'discovery',
      discovery_idea: snapshot.idea,
      discovery_context: snapshot,
      when_context: {
        version: 1, goal_type_choice: 'undecided', target_date: null,
        schedule_type: null, schedule_days: [], typed_schedule: null,
        auto_prepare_routine: false, // Do not replace the prepared experience.
      },
    },
  });
  if (eventError) console.warn('Private Discovery context saved locally; cloud Journey event unavailable:', eventError.message);
  await AsyncStorage.setItem(`goaldin-auto-prepare-${goal.id}`, 'false')
    .catch(error => console.warn('Could not cache preparation preference:', error));
  return goal.id;
}
