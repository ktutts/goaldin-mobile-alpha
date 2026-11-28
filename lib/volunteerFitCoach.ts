import { supabase } from '@/lib/supabase';
import type { VolunteerPath, VolunteerPreferences } from '@/lib/volunteerFit';

/** Optional, on-demand AI explanation; never a substitute for a live listing. */
export async function askVolunteerFitCoach(
  path: VolunteerPath, prefs: VolunteerPreferences,
): Promise<{ guidance: string; nextStep: string; question: string }> {
  const { data, error } = await supabase.functions.invoke('goal-coach', {
    body: {
      mode: 'volunteer-fit', pathwayId: path.id,
      preferences: { motivation: prefs.motivation, schedule: prefs.schedule,
        company: prefs.company, setting: prefs.setting },
    },
  });
  if (error || data?.error || typeof data?.reply?.guidance !== 'string' || !data.reply.guidance.trim()) {
    throw new Error(data?.error || error?.message || 'Coach could not compare the options.');
  }
  return {
    guidance: data.reply.guidance.trim(),
    nextStep: typeof data.reply.nextStep === 'string' ? data.reply.nextStep.trim() : '',
    question: typeof data.reply.question === 'string' ? data.reply.question.trim() : '',
  };
}
