/**
 * V23 · Transparent, offline-first volunteering fit guidance.
 * These are opportunity TYPES, not JustServe listings, confirmed openings,
 * eligibility determinations, or user achievements. No location is collected.
 */
export type VolunteerMotivation = 'open' | 'people' | 'skills' | 'new';
export type VolunteerSchedule = 'open' | 'once' | 'flexible' | 'regular';
export type VolunteerCompany = 'either' | 'solo' | 'circle';
export type VolunteerSetting = 'either' | 'local' | 'remote';
export type VolunteerPathId = 'food' | 'repair' | 'community' | 'mentoring' | 'remote' | 'events';
export type VolunteerPreferences = {
  motivation: VolunteerMotivation;
  schedule: VolunteerSchedule;
  company: VolunteerCompany;
  setting: VolunteerSetting;
};
export const DEFAULT_VOLUNTEER_PREFERENCES: VolunteerPreferences = {
  motivation: 'open', schedule: 'open', company: 'either', setting: 'either',
};
export type VolunteerPath = {
  id: VolunteerPathId;
  title: string;
  description: string;
  consider: string;
  checks: string;
  motivation: VolunteerMotivation[];
  schedules: VolunteerSchedule[];
  company: VolunteerCompany[];
  setting: Exclude<VolunteerSetting, 'either'>;
};
export const VOLUNTEER_PATHS: readonly VolunteerPath[] = [
  { id: 'food', title: 'Food and essentials', description: 'Explore sorting, preparing, packing or distributing supplies.',
    consider: 'A tangible contribution with a clear team task.',
    checks: 'Check the actual shift, registration, lifting needs, and age requirements.',
    motivation: ['people', 'new'], schedules: ['once', 'regular'], company: ['circle'], setting: 'local' },
  { id: 'repair', title: 'Repairs and useful skills', description: 'Look for approved nonprofit repair, maintenance or building projects.',
    consider: 'A place to put practical skills to use, or to learn alongside someone qualified.',
    checks: 'Confirm the exact skill level, supervision, safety equipment and permissions.',
    motivation: ['skills', 'new'], schedules: ['once', 'regular'], company: ['circle'], setting: 'local' },
  { id: 'community', title: 'Neighborhood projects', description: 'Explore cleanup, garden, park or other organized community projects.',
    consider: 'A visible project with a defined task and potential group participation.',
    checks: 'Confirm date, weather, accessibility, tools and any physical demands.',
    motivation: ['people', 'new'], schedules: ['once'], company: ['circle'], setting: 'local' },
  { id: 'mentoring', title: 'Teach or encourage someone', description: 'Explore approved tutoring, mentoring or companionship programs.',
    consider: 'A chance to invest time and attention in another person.',
    checks: 'Confirm training, background checks, safeguarding rules and time commitments.',
    motivation: ['people', 'skills'], schedules: ['regular'], company: ['solo'], setting: 'local' },
  { id: 'remote', title: 'Volunteer from home', description: 'Look for remote administrative, creative, research or support projects.',
    consider: 'Potentially flexible service without a required trip.',
    checks: 'Confirm the project is legitimate, what equipment is needed and how work is reviewed.',
    motivation: ['skills', 'new'], schedules: ['flexible', 'regular'], company: ['solo'], setting: 'remote' },
  { id: 'events', title: 'Help at a community event', description: 'Explore event setup, hospitality, check-in and organizing roles.',
    consider: 'A defined role that may fit a one-time commitment.',
    checks: 'Confirm shift, organizer, training, on-site contact and accessibility.',
    motivation: ['people', 'new'], schedules: ['once'], company: ['circle'], setting: 'local' },
] as const;

function weight(path: VolunteerPath, pref: VolunteerPreferences, index: number): number {
  let score = 0;
  // No secret personality scoring. Values only reflect an expressed preference.
  if (pref.motivation !== 'open') score += path.motivation.includes(pref.motivation) ? 5 : -1;
  if (pref.schedule !== 'open') score += path.schedules.includes(pref.schedule) ? 3 : -1;
  if (pref.company !== 'either') score += path.company.includes(pref.company) ? 2 : 0;
  if (pref.setting !== 'either') score += path.setting === pref.setting ? 7 : -8;
  return score - index / 100; // stable tie-breaker, not a user-facing suitability score
}

export function suggestVolunteerPaths(prefs: VolunteerPreferences, limit = 3): VolunteerPath[] {
  return [...VOLUNTEER_PATHS].sort((a, b) => {
    const ai = VOLUNTEER_PATHS.indexOf(a), bi = VOLUNTEER_PATHS.indexOf(b);
    return weight(b, prefs, bi) - weight(a, prefs, ai);
  }).slice(0, Math.max(0, Math.min(6, limit)));
}

export function volunteerFitReason(path: VolunteerPath, pref: VolunteerPreferences): string {
  const reasons: string[] = [];
  if (pref.motivation === 'skills' && path.motivation.includes('skills')) reasons.push('You want to use skills you have.');
  if (pref.motivation === 'people' && path.motivation.includes('people')) reasons.push('You want to help people directly.');
  if (pref.motivation === 'new' && path.motivation.includes('new')) reasons.push('You are open to trying something unfamiliar.');
  if (pref.schedule === 'once' && path.schedules.includes('once')) reasons.push('This type can be worth checking for a one-time role.');
  if (pref.schedule === 'flexible' && path.schedules.includes('flexible')) reasons.push('Look for self-directed or flexible tasks.');
  if (pref.schedule === 'regular' && path.schedules.includes('regular')) reasons.push('This may suit a recurring commitment.');
  if (pref.company === 'circle' && path.company.includes('circle')) reasons.push('You could ask whether an organizer accepts a group.');
  if (pref.setting !== 'either' && pref.setting === path.setting) reasons.push(pref.setting === 'remote' ? 'This type can be done remotely.' : 'This type is generally in person.');
  return reasons.slice(0, 2).join(' ') || path.consider;
}

// Official JustServe directory. Search results are shown by JustServe itself.
// We never claim the URL points to a specific available volunteer project.
export const JUSTSERVE_DIRECTORY = 'https://www.justserve.org/projects';
export function justServeBrowseUrl(location = ''): string {
  const cityOrZip = location.trim().slice(0, 80);
  // Explicit input only. Never infer device GPS, exact location or profile address.
  return cityOrZip
    ? `${JUSTSERVE_DIRECTORY}?location=${encodeURIComponent(cityOrZip)}`
    : JUSTSERVE_DIRECTORY;
}

export function volunteerDiscoveryPlan(path: VolunteerPath): {
  discovery: { title: string; hook: string; whyYou: string; idea: string; explore: string;
    readiness: 'within_reach'; readinessReason: string; category: string; imageTheme: string; verification: 'curated_idea' };
  experience: { invitation: string; steps: string[]; tools: string[]; safetyNote: string;
    resourceSearch: string; suggestedWin: string;
    resourceLinks: Array<{ title: string; url: string; kind: 'directory' }> };
} {
  return {
    discovery: {
      title: `Explore ${path.title.toLowerCase()} volunteering`,
      hook: 'Look for a real way to help that fits your circumstances.',
      whyYou: `You considered ${path.title.toLowerCase()} in Discovery. This is an exploration, not a confirmed volunteer placement.`,
      idea: path.description,
      explore: 'Check current opportunities and choose whether to register.',
      readiness: 'within_reach',
      readinessReason: 'Opportunity, requirements and availability must be verified with the organizer.',
      category: 'HELP', imageTheme: 'connection', verification: 'curated_idea',
    },
    experience: {
      invitation: 'Start with a real listing, not a made-up project. You decide whether to commit.',
      steps: [
        'Open the JustServe volunteer directory and enter your preferred city or ZIP.',
        `Look for a ${path.title.toLowerCase()} opportunity and check its requirements, schedule and organization.`,
        'If it fits, choose whether to register or contact the organizer. Nothing is booked by GOAL’D IN.',
        'After participating, record only what you actually did or learned.',
      ],
      tools: [], safetyNote: path.checks,
      resourceSearch: '', suggestedWin: 'After participation, record the service you personally completed.',
      resourceLinks: [{ title: 'Explore volunteering on JustServe', url: JUSTSERVE_DIRECTORY, kind: 'directory' }],
    },
  };
}
