/** GOAL'D IN V19: display preference, not an achievement or a diagnosis.
 * A Path is suggested from stated intent and remains user-adjustable. This
 * classifier is deliberately conservative: ambiguous goals stay guided.
 */
export type JourneyStyle = 'checklist' | 'guided' | 'ongoing';

export type JourneyStyleInput = {
  title: string;
  outcome?: string | null;
  goalType?: string | null;
};

export function classifyJourneyStyle(input: JourneyStyleInput): JourneyStyle {
  const type = (input.goalType ?? '').trim().toLowerCase();
  if (/^(?:ongoing|ongoing practice)$/.test(type)) return 'ongoing';
  if (/^(?:finish-line|finite|finite outcome)$/.test(type)) {
    // Finite describes the destination, not the display. Keep classifying.
  }
  const stated = `${input.title} ${input.outcome || ''}`.trim().toLowerCase();
  // Practical arrangement and logistics goals can be accomplished through a
  // straightforward checklist. Do not use the person's private WHY to infer it.
  if (/\b(?:funeral|memorial|celebration of life|burial|cremation|obituary)\b/i.test(stated) &&
      /\b(?:plan|planning|arrange|organize|prepare|coordinate|handle|put together)\b/i.test(stated))
    return 'checklist';
  if (/\b(?:pack (?:for|my)|organize (?:a |my |the )?(?:trip|event|party|travel documents|documents|paperwork)|prepare (?:a |my |the )?(?:documents|paperwork|packing|travel itinerary)|plan (?:a |my |the )?(?:trip|birthday party|family gathering))\b/i.test(stated))
    return 'checklist';
  if (/^(?:i (?:need|want) to )?(?:call|email|text|book|schedule|pay|submit|pick up|collect)\b.{0,100}$/i.test(input.title.trim()))
    return 'checklist';
  return 'guided';
}

export type ChecklistDraft = { title: string; outcome: string; steps: string[] };
/** Safe, immediately usable fallback when AI is unavailable.
 * Adaptable suggestions; no assumption that any action was completed. */
export function starterChecklist(title: string, outcome?: string | null): ChecklistDraft {
  const named = title.trim();
  const desired = outcome?.trim() || named;
  if (/\b(?:funeral|memorial|celebration of life|burial|cremation|obituary)\b/i.test(named)) {
    return {
      title: 'Take care of the arrangements, one step at a time',
      outcome: 'Arrangements handled in the way I choose',
      steps: [
        'Review any known wishes and decide who should be involved in decisions.',
        'Contact the appropriate funeral home or service provider and discuss available options.',
        'Coordinate a suitable date, location, and practical details with the people involved.',
        'Choose any readings, music, photographs, tributes, or traditions that feel appropriate.',
        'Let the people who need to know have the information they need.',
        'Review remaining arrangements and confirm what is actually finished.',
      ],
    };
  }
  return {
    title: `Take care of ${named}`,
    outcome: `I confirm that ${desired} is done`,
    steps: [
      'Identify the practical details or people involved.',
      'Take care of the first necessary item.',
      'Handle the remaining details that apply to my situation.',
      'Check what is actually finished and what still needs attention.',
    ],
  };
}
