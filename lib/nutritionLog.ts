/**
 * Private, confirmed nutrition logs. Not the planned meal schedule.
 * Requires the SQL migration bundled with this update.
 */
import { supabase } from '@/lib/supabase';
import type { Meal } from '@/lib/smartPlan';

export type NutritionEntry = {
  id: string;
  user_id: string;
  log_date: string;
  source: 'planned' | 'quick';
  meal_id: string | null;
  title: string;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  calories: number;
  estimated: boolean;
  created_at: string;
};

export type NutritionTotals = {
  protein: number; carbs: number; fat: number; calories: number;
  count: number; withNutritionCount: number; withoutNutritionCount: number;
};

/**
 * Older free-text entries stored zero for missing macros. New entries preserve
 * the difference in the existing `estimated` column: false = no estimate was
 * supplied, true = estimated nutrition was supplied. No schema change needed.
 * Legacy quick entries with all-zero macros cannot be distinguished retroactively.
 */
export function nutritionHasEstimate(entry: NutritionEntry): boolean {
  if (entry.source === 'planned') return true;
  if (Number(entry.protein_g) !== 0 || Number(entry.carbs_g) !== 0 ||
      Number(entry.fat_g) !== 0 || Number(entry.calories) !== 0) return true;
  // Legacy quick entries with all zeros are also treated as unestimated.
  return false;
}

function nutritionDbError(error: any): Error {
  const message = String(error?.message || 'The nutrition log could not be saved.');
  const code = String(error?.code || '');
  if (code === '42P01' || code === 'PGRST205' || /relation .*nutrition_log_entries.*does not exist|table .*nutrition_log_entries.*not found|could not find the table/i.test(message)) {
    return new Error('The nutrition_log_entries table is missing in Supabase. Apply the nutrition-log setup SQL, then try again. ' + message);
  }
  if (code === '42501' || /row.level security|permission denied|not authorized/i.test(message)) {
    return new Error('Supabase blocked this food entry. Check the nutrition_log_entries Row Level Security policies for the signed-in account. ' + message);
  }
  return new Error(message);
}


const round = (n: number) => Math.round(n * 10) / 10;
const safe = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1000 ? round(n) : null;
export const caloriesFor = (p: number, c: number, f: number) => Math.round(p * 4 + c * 4 + f * 9);

async function currentUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error(error?.message || 'Please sign in again.');
  return data.user.id;
}

export async function loadNutritionHistory(days = 30): Promise<NutritionEntry[]> {
  const id = await currentUserId();
  const since = new Date();
  since.setHours(12, 0, 0, 0);
  since.setDate(since.getDate() - days);
  const start = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`;
  const { data, error } = await supabase.from('nutrition_log_entries').select('*')
    .eq('user_id', id).gte('log_date', start).order('log_date', { ascending: false })
    .order('created_at', { ascending: false }).limit(300);
  if (error) throw nutritionDbError(error);
  return (data || []) as NutritionEntry[];
}

export async function loggedPlannedMeal(meal: Meal, date: string): Promise<NutritionEntry> {
  const id = await currentUserId();
  if (meal.nutritionReviewNeeded) throw new Error('Review and confirm the customized meal macros before logging it.');
  const p = safe(meal.protein), c = safe(meal.carb), f = safe(meal.fat);
  if (p === null || c === null || f === null) throw new Error('Meal macros need correction before logging.');
  const { data, error } = await supabase.from('nutrition_log_entries').upsert({
    user_id: id, log_date: date, source: 'planned', meal_id: meal.id,
    title: meal.title.trim().slice(0, 180) || 'Planned meal',
    protein_g: p, carbs_g: c, fat_g: f, calories: caloriesFor(p, c, f), estimated: true,
  }, { onConflict: 'user_id,log_date,source,meal_id' }).select('*').single();
  if (error || !data) throw error || new Error('Could not save nutrition entry.');
  return data as NutritionEntry;
}

/** Save what was ACTUALLY eaten; nutrition figures are optional. */
export async function logQuickFood(entry: {
  date: string; title: string;
  protein?: number | null; carbs?: number | null; fat?: number | null;
}): Promise<NutritionEntry> {
  const title = String(entry.title ?? '').trim();
  if (!title) throw new Error('Enter what you ate or drank.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) throw new Error('Invalid food-log date.');

  // Blank macros are intentionally distinct from a genuine 0 entered by the
  // person. The existing table requires numbers, so store 0 as a placeholder
  // but set estimated=false if NO nutrition estimate was provided.
  const supplied = [entry.protein, entry.carbs, entry.fat].some(n => n !== null && n !== undefined);
  const p = safe(entry.protein ?? 0), c = safe(entry.carbs ?? 0), f = safe(entry.fat ?? 0);
  if (p === null || c === null || f === null) {
    throw new Error('Macro values must be between 0 and 1000 grams, or left blank.');
  }
  const userId = await currentUserId();
  const { data, error } = await supabase.from('nutrition_log_entries').insert({
    user_id: userId, log_date: entry.date, source: 'quick', meal_id: null,
    title: title.slice(0, 180), protein_g: p, carbs_g: c, fat_g: f,
    calories: supplied ? caloriesFor(p, c, f) : 0,
    estimated: supplied,
  }).select('*').single();
  if (error) throw nutritionDbError(error);
  if (!data?.id || String(data.title ?? '').trim() === '') {
    throw new Error('The database did not confirm the saved food. Please retry.');
  }
  return data as NutritionEntry;
}

export async function deleteNutritionEntry(entryId: string) {
  const id = await currentUserId();
  const { error } = await supabase.from('nutrition_log_entries').delete().eq('id', entryId).eq('user_id', id);
  if (error) throw error;
}

export async function readNutritionCoachConsent() {
  const id = await currentUserId();
  const { data, error } = await supabase.from('nutrition_coach_permissions')
    .select('coach_opt_in').eq('user_id', id).maybeSingle();
  if (error) throw error;
  return data?.coach_opt_in === true;
}

export async function setNutritionCoachConsent(enabled: boolean) {
  const id = await currentUserId();
  const { error } = await supabase.from('nutrition_coach_permissions')
    .upsert({ user_id: id, coach_opt_in: enabled, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}

export function nutritionTotals(entries: NutritionEntry[]): NutritionTotals {
  return entries.reduce((sum, entry) => {
    const hasEstimate = nutritionHasEstimate(entry);
    return {
      protein: hasEstimate ? round(sum.protein + Number(entry.protein_g || 0)) : sum.protein,
      carbs: hasEstimate ? round(sum.carbs + Number(entry.carbs_g || 0)) : sum.carbs,
      fat: hasEstimate ? round(sum.fat + Number(entry.fat_g || 0)) : sum.fat,
      calories: hasEstimate ? sum.calories + Number(entry.calories || 0) : sum.calories,
      count: sum.count + 1,
      withNutritionCount: sum.withNutritionCount + (hasEstimate ? 1 : 0),
      withoutNutritionCount: sum.withoutNutritionCount + (hasEstimate ? 0 : 1),
    };
  }, { protein: 0, carbs: 0, fat: 0, calories: 0, count: 0,
    withNutritionCount: 0, withoutNutritionCount: 0 });
}
