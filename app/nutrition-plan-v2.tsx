import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { MealLookAhead, MealSnapshotShare } from '@/components/MealLookAhead';
import { catalogServingCount, estimateFoodDescription } from '@/lib/foodQuantity';
import {
  DietStyle, DietaryRule, Ingredient, Meal, PROTEIN_CHOICES, STYLE_LABEL, RULE_LABEL, RULE_NOTE, SupportPlan, availableRecipeCount, ingredientMatchesRules, mealMatchesRules, dietaryPrepNotes,
  buildPlan, dateKey, dayLabel, dayOfPlan, evaluatePlan, fmt12, mealCalories, mealCost,
  mealsForDay, normalizePlan, affordableMealOptions, mealSwapOptions, replacePlannedMeal, replaceShoppingIngredient, MealSwapMode, shoppingList, stepTime, toMin, uid,
} from '@/lib/smartPlan';
import {
  NutritionEntry, nutritionTotals, nutritionHasEstimate, caloriesFor, loadNutritionHistory, loggedPlannedMeal,
  logQuickFood, deleteNutritionEntry, readNutritionCoachConsent, setNutritionCoachConsent,
} from '@/lib/nutritionLog';

const G = '#D8B24A', BG = '#080808', C = '#151515', T = '#F4F1E8', M = '#9C9A92';
const TABLE = 'goal_support_plans_v2';
type Tab = 'today' | 'plan' | 'shop' | 'prep';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';


/* Food Prep additions are stored in the existing plan JSON: no new table or migration.
   Nutrition and costs below are general SERVING ESTIMATES, not verified brand labels. */
type MacroValues = { protein: number; carb: number; fat: number };
type KnownFood = MacroValues & { id: string; name: string; unit: string; category: string; price: number; keywords?: string };
type IngredientWithMacro = Ingredient & { knownMacro?: MacroValues };
type SavedMeal = { id: string; title: string; subtitle: string; ingredients: IngredientWithMacro[]; prep: string[]; protein: number; carb: number; fat: number; nutritionReviewNeeded?: boolean; prepReviewNeeded?: boolean };
type HydrationData = {
  reminderOn: boolean; intervalHours: number; firstHour: number; lastHour: number;
  dailyGoalOz: number; glassOz: number; drank: Record<string, number>;
  reminderIds: string[];
};
type FoodPlan = SupportPlan & { hydration?: HydrationData; savedMeals?: SavedMeal[] };
const DEFAULT_WATER: HydrationData = { reminderOn: false, intervalHours: 2, firstHour: 7, lastHour: 19, dailyGoalOz: 64, glassOz: 8, drank: {}, reminderIds: [] };
const WATER_CHANNEL = 'goaldin-water-reminders';
const KNOWN_FOODS: KnownFood[] = [
  { id: 'bacon', name: 'Bacon, cooked', unit: 'slice', category: 'Meat', price: 0.42, protein: 3, carb: 0, fat: 3.3 },
  { id: 'egg', name: 'Egg, large', unit: 'egg', category: 'Dairy & Eggs', price: 0.34, protein: 6.3, carb: 0.4, fat: 4.8 },
  { id: 'avocado', name: 'Avocado', unit: 'half', category: 'Produce', price: 0.85, protein: 1.5, carb: 6, fat: 11 },
  { id: 'cheddar', name: 'Cheddar cheese', unit: '1 oz', category: 'Dairy & Eggs', price: 0.48, protein: 7, carb: 1, fat: 9.4 },
  { id: 'sausage', name: 'Breakfast sausage', unit: 'link', category: 'Meat', price: 0.62, protein: 5, carb: 0.5, fat: 8 },
  { id: 'beef', name: 'Ground beef, cooked', unit: '4 oz', category: 'Meat', price: 2.10, protein: 28, carb: 0, fat: 17 },
  { id: 'bison', name: 'Ground bison, cooked', unit: '4 oz', category: 'Meat', price: 3.50, protein: 28, carb: 0, fat: 7 },
  { id: 'chicken', name: 'Chicken breast, cooked', unit: '4 oz', category: 'Meat', price: 1.70, protein: 35, carb: 0, fat: 4 },
  { id: 'salmon', name: 'Salmon, cooked', unit: '4 oz', category: 'Seafood', price: 3.90, protein: 25, carb: 0, fat: 14 },
  { id: 'shrimp', name: 'Shrimp, cooked', unit: '4 oz', category: 'Seafood', price: 3.00, protein: 27, carb: 0, fat: 1 },
  { id: 'tuna', name: 'Tuna, canned in water', unit: '4 oz', category: 'Seafood', price: 1.45, protein: 26, carb: 0, fat: 1 },
  { id: 'butter', name: 'Butter', unit: '1 tbsp', category: 'Dairy & Eggs', price: 0.20, protein: 0.1, carb: 0, fat: 11.5 },
  { id: 'oliveoil', name: 'Olive oil', unit: '1 tbsp', category: 'Pantry', price: 0.35, protein: 0, carb: 0, fat: 13.5 },
  { id: 'spinach', name: 'Spinach, raw', unit: 'cup', category: 'Produce', price: 0.45, protein: 0.9, carb: 1.1, fat: 0.1 },
  { id: 'broccoli', name: 'Broccoli, cooked', unit: 'cup', category: 'Produce', price: 0.75, protein: 3.7, carb: 11, fat: 0.6 },
  { id: 'asparagus', name: 'Asparagus, cooked', unit: 'cup', category: 'Produce', price: 1.20, protein: 4.3, carb: 7.4, fat: 0.4 },
  { id: 'lettuce', name: 'Romaine lettuce', unit: 'cup', category: 'Produce', price: 0.35, protein: 0.6, carb: 1.5, fat: 0.1 },
  { id: 'cucumber', name: 'Cucumber, sliced', unit: 'cup', category: 'Produce', price: 0.50, protein: 0.8, carb: 3.8, fat: 0.1 },
  { id: 'zucchini', name: 'Zucchini, cooked', unit: 'cup', category: 'Produce', price: 0.70, protein: 1.5, carb: 5, fat: 0.4 },
  { id: 'yogurt', name: 'Plain Greek yogurt', unit: '3/4 cup', category: 'Dairy & Eggs', price: 1.20, protein: 17, carb: 6, fat: 0 },
  { id: 'chia', name: 'Chia seeds', unit: '1 tbsp', category: 'Pantry', price: 0.30, protein: 2, carb: 5, fat: 4 },
  { id: 'tofu', name: 'Firm tofu', unit: '4 oz', category: 'Plant Protein', price: 1.10, protein: 11, carb: 2, fat: 6 },
  // Expand the quick-pick library. These are approximate generic servings, not brand or label claims.
  { id: 'groundturkey', name: 'Ground turkey, cooked', unit: '4 oz', category: 'Meat', price: 1.90, protein: 27, carb: 0, fat: 9 },
  { id: 'turkeybreast', name: 'Turkey breast, cooked', unit: '4 oz', category: 'Meat', price: 1.85, protein: 33, carb: 0, fat: 2 },
  { id: 'chickenthigh', name: 'Chicken thigh, cooked', unit: '4 oz', category: 'Meat', price: 1.40, protein: 28, carb: 0, fat: 11 },
  { id: 'steak', name: 'Lean steak, cooked', unit: '4 oz', category: 'Meat', price: 3.75, protein: 31, carb: 0, fat: 10 },
  { id: 'pork', name: 'Pork chop, cooked', unit: '4 oz', category: 'Meat', price: 2.15, protein: 29, carb: 0, fat: 9 },
  { id: 'turkeybacon', name: 'Turkey bacon, cooked', unit: 'slice', category: 'Meat', price: 0.38, protein: 2, carb: 0, fat: 2.5 },
  { id: 'eggwhite', name: 'Egg white', unit: 'white', category: 'Dairy & Eggs', price: 0.22, protein: 3.6, carb: 0.2, fat: 0 },
  { id: 'cottage', name: 'Cottage cheese', unit: '1/2 cup', category: 'Dairy & Eggs', price: 0.90, protein: 12, carb: 5, fat: 2.5 },
  { id: 'mozzarella', name: 'Mozzarella cheese', unit: '1 oz', category: 'Dairy & Eggs', price: 0.55, protein: 7, carb: 1, fat: 6 },
  { id: 'milk', name: 'Whole milk', unit: 'cup', category: 'Dairy & Eggs', price: 0.40, protein: 8, carb: 12, fat: 8 },
  { id: 'almondmilk', name: 'Unsweetened almond milk', unit: 'cup', category: 'Pantry', price: 0.65, protein: 1, carb: 1, fat: 2.5 },
  { id: 'strawberries', name: 'Strawberries', unit: 'cup', category: 'Fruit', price: 1.20, protein: 1, carb: 12, fat: 0.5 },
  { id: 'blueberries', name: 'Blueberries', unit: 'cup', category: 'Fruit', price: 1.75, protein: 1, carb: 21, fat: 0.5 },
  { id: 'banana', name: 'Banana', unit: 'medium', category: 'Fruit', price: 0.35, protein: 1.3, carb: 27, fat: 0.4 },
  { id: 'apple', name: 'Apple', unit: 'medium', category: 'Fruit', price: 0.70, protein: 0.5, carb: 25, fat: 0.3 },
  { id: 'sweetpotato', name: 'Sweet potato, cooked', unit: 'medium', category: 'Produce', price: 0.75, protein: 2, carb: 24, fat: 0.2 },
  { id: 'potato', name: 'Potato, baked', unit: 'medium', category: 'Produce', price: 0.50, protein: 4, carb: 37, fat: 0.2 },
  { id: 'rice', name: 'Rice, cooked', unit: 'cup', category: 'Grains', price: 0.45, protein: 4, carb: 45, fat: 0.5 },
  { id: 'oatmeal', name: 'Oats, dry', unit: '1/2 cup', category: 'Grains', price: 0.25, protein: 5, carb: 27, fat: 3 },
  { id: 'wholewheat', name: 'Whole-wheat bread', unit: 'slice', category: 'Grains', price: 0.28, protein: 4, carb: 12, fat: 1 },
  { id: 'tortilla', name: 'Flour tortilla', unit: 'medium', category: 'Grains', price: 0.30, protein: 4, carb: 24, fat: 4 },
  { id: 'pasta', name: 'Pasta, cooked', unit: 'cup', category: 'Grains', price: 0.45, protein: 7, carb: 42, fat: 1 },
  { id: 'bellpepper', name: 'Bell pepper', unit: 'cup', category: 'Produce', price: 0.85, protein: 1, carb: 6, fat: 0.2 },
  { id: 'tomato', name: 'Tomato', unit: 'medium', category: 'Produce', price: 0.50, protein: 1, carb: 5, fat: 0.2 },
  { id: 'onion', name: 'Onion, diced', unit: 'cup', category: 'Produce', price: 0.45, protein: 1.5, carb: 15, fat: 0.2 },
  { id: 'mushroom', name: 'Mushrooms, sliced', unit: 'cup', category: 'Produce', price: 0.80, protein: 2.2, carb: 2.3, fat: 0.2 },
  { id: 'kale', name: 'Kale, raw', unit: 'cup', category: 'Produce', price: 0.50, protein: 0.9, carb: 1, fat: 0.3 },
  { id: 'cauliflower', name: 'Cauliflower, cooked', unit: 'cup', category: 'Produce', price: 0.70, protein: 2, carb: 5, fat: 0.3 },
  { id: 'greenbeans', name: 'Green beans, cooked', unit: 'cup', category: 'Produce', price: 0.60, protein: 2, carb: 10, fat: 0.3 },
  { id: 'carrots', name: 'Carrots', unit: 'cup', category: 'Produce', price: 0.40, protein: 1, carb: 12, fat: 0.3 },
  { id: 'blackbeans', name: 'Black beans, cooked', unit: '1/2 cup', category: 'Plant Protein', price: 0.45, protein: 8, carb: 20, fat: 0.5 },
  { id: 'lentils', name: 'Lentils, cooked', unit: '1/2 cup', category: 'Plant Protein', price: 0.42, protein: 9, carb: 20, fat: 0.4 },
  { id: 'almonds', name: 'Almonds', unit: '1 oz', category: 'Pantry', price: 0.80, protein: 6, carb: 6, fat: 14 },
  { id: 'walnuts', name: 'Walnuts', unit: '1 oz', category: 'Pantry', price: 0.95, protein: 4, carb: 4, fat: 18 },
  { id: 'peanutbutter', name: 'Peanut butter', unit: '2 tbsp', category: 'Pantry', price: 0.40, protein: 7, carb: 7, fat: 16 },
  // Generic estimates for common everyday entries. Brand/restaurant values vary.
  { id: 'prosciutto', name: 'Prosciutto', unit: 'slice', category: 'Meat', price: 0.65, protein: 3, carb: 0, fat: 1 },
  { id: 'proteinbar', name: 'Protein bar, generic', unit: 'bar', category: 'Snack', price: 2.25, protein: 20, carb: 23, fat: 8 },
  { id: 'cheeseburger', name: 'Cheeseburger, generic', unit: 'burger', category: 'Meal', price: 5.50, protein: 20, carb: 32, fat: 17 },
  { id: 'fries', name: 'French fries, generic medium', unit: 'portion', category: 'Side', price: 3.00, protein: 4, carb: 44, fat: 17 },
  { id: 'coffee', name: 'Black coffee', unit: 'cup', category: 'Drink', price: 0.75, protein: 0, carb: 0, fat: 0 },
];
type MealIdea = { title: string; subtitle: string; foods: [string, number][]; steps: string[] };
const MEAL_IDEAS: MealIdea[] = [
  { title: 'Bacon, eggs & avocado', subtitle: 'Simple protein-rich breakfast', foods: [['egg',3],['bacon',3],['avocado',1]], steps: ['Cook the bacon until safely done.', 'Cook eggs as desired.', 'Serve with avocado.'] },
  { title: 'Sausage & spinach scramble', subtitle: 'Easy breakfast', foods: [['egg',3],['sausage',2],['spinach',1]], steps: ['Cook sausage thoroughly.', 'Wilt spinach and scramble eggs.', 'Combine and serve.'] },
  { title: 'Cheeseburger bowl', subtitle: 'No bun needed', foods: [['beef',1],['cheddar',1],['lettuce',2],['avocado',1]], steps: ['Cook ground beef to a safe internal temperature.', 'Serve over lettuce.', 'Add cheddar and avocado.'] },
  { title: 'Bison & zucchini skillet', subtitle: 'Quick dinner', foods: [['bison',1],['zucchini',2],['oliveoil',1]], steps: ['Cook ground bison to a safe internal temperature.', 'Sauté zucchini in olive oil.', 'Season to taste.'] },
  { title: 'Chicken avocado salad', subtitle: 'Prepare ahead', foods: [['chicken',1],['avocado',1],['lettuce',2],['cucumber',1],['oliveoil',1]], steps: ['Use fully cooked chicken.', 'Chop produce and toss together.', 'Dress with olive oil.'] },
  { title: 'Salmon & asparagus', subtitle: 'Simple sheet-pan dinner', foods: [['salmon',1],['asparagus',1],['butter',1]], steps: ['Cook salmon to a safe internal temperature.', 'Cook asparagus until tender.', 'Serve with butter.'] },
  { title: 'Shrimp & zucchini', subtitle: 'Light, protein-focused meal', foods: [['shrimp',1],['zucchini',2],['oliveoil',1]], steps: ['Cook shrimp until opaque and safely done.', 'Sauté zucchini in olive oil.', 'Season and serve.'] },
  { title: 'Tuna lettuce cups', subtitle: 'Quick no-cook lunch', foods: [['tuna',1],['lettuce',2],['avocado',1]], steps: ['Drain tuna.', 'Fill washed lettuce leaves.', 'Serve with sliced avocado.'] },
  { title: 'Tofu & greens skillet', subtitle: 'Plant-based option', foods: [['tofu',2],['spinach',2],['oliveoil',1]], steps: ['Cook tofu thoroughly.', 'Wilt spinach in olive oil.', 'Combine and season.'] },
  { title: 'Yogurt & chia bowl', subtitle: 'Easy breakfast or snack', foods: [['yogurt',1],['chia',2]], steps: ['Mix plain yogurt with chia seeds.', 'Let rest so the chia hydrates.'] },
];
const n1 = (x: number) => Math.round(x * 10) / 10;
const n2 = (x: number) => Math.round(x * 100) / 100;
const displayCalories = (value: number) => Math.round(value).toLocaleString();
const displayGrams = (value: number) => String(n1(value));
const getWater = (p: FoodPlan): HydrationData => ({ ...DEFAULT_WATER, ...(p.hydration || {}), drank: p.hydration?.drank || {}, reminderIds: p.hydration?.reminderIds || [] });
function restoreExtras(normalized: SupportPlan, raw: any): FoodPlan {
  const x: FoodPlan = { ...normalized, hydration: raw?.hydration ? getWater(raw as FoodPlan) : undefined,
    savedMeals: Array.isArray(raw?.savedMeals) ? raw.savedMeals : [] };
  // Keep our ingredient-level macro metadata even if smartPlan.normalizePlan discards unrecognized fields.
  if (Array.isArray(raw?.meals)) x.meals = x.meals.map(m => ({ ...m, ingredients: m.ingredients.map(i => {
    const prior = raw.meals.find((old: Meal) => old.id === m.id)?.ingredients?.find((old: Ingredient) => old.id === i.id) as IngredientWithMacro | undefined;
    return prior?.knownMacro ? { ...i, knownMacro: prior.knownMacro } : i;
  }) }));
  return x;
}
function makeIngredient(food: KnownFood, count: number): IngredientWithMacro {
  return { id: uid(), name: food.name, qty: `${count} × ${food.unit}`, cat: food.category,
    price: n2(food.price * count),
    knownMacro: { protein: n1(food.protein * count), carb: n1(food.carb * count), fat: n1(food.fat * count) } };
}
function buildIdea(idea: MealIdea, day: number, time: string): Meal {
  const ingredients = idea.foods.map(([foodId, count]) => makeIngredient(KNOWN_FOODS.find(f => f.id === foodId)!, count));
  const totals = ingredients.reduce((sum, i) => {
    const m = (i as IngredientWithMacro).knownMacro!;
    return { protein: sum.protein + m.protein, carb: sum.carb + m.carb, fat: sum.fat + m.fat };
  }, {protein: 0, carb: 0, fat: 0});
  return { id: uid(), day, time, title: idea.title, subtitle: idea.subtitle,
    protein: n1(totals.protein), carb: n1(totals.carb), fat: n1(totals.fat), ingredients, prep: [...idea.steps] };
}
function cloneSavedMeal(saved: SavedMeal, day: number, time: string): Meal {
  return { ...saved, id: uid(), day, time,
    ingredients: saved.ingredients.map(i => ({ ...i, id: uid(), knownMacro: i.knownMacro && { ...i.knownMacro } })), prep: [...saved.prep] };
}
function nextMealTime(p: SupportPlan, day: number) {
  const dayMeals = mealsForDay(p, day);
  const last = dayMeals[dayMeals.length - 1];
  return last ? stepTime(last.time, 120) : p.preferences.firstMeal;
}
function allowedIdea(idea: MealIdea, p: SupportPlan) {
  const style = String(p.preferences.style).toLowerCase();
  const foods = idea.foods.map(([id]) => KNOWN_FOODS.find(f => f.id === id)!);
  if (foods.some(f => !ingredientMatchesRules(f.name, p.preferences.rules))) return false;
  const animal = ['bacon','sausage','beef','bison','chicken','salmon','shrimp','tuna'];
  const hasMeat = idea.foods.some(([id]) => animal.includes(id));
  if (style.includes('vegan') && (hasMeat || idea.foods.some(([id]) => ['egg','cheddar','butter','yogurt'].includes(id)))) return false;
  if (style.includes('vegetarian') && hasMeat) return false;
  return true;
}
/* Only cancel OUR water reminders, not goal/timer/Circle notifications. */
async function cancelWaterReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  for (const entry of all) {
    if (entry.content.data?.goaldinFeature === 'water-reminder') {
      await Notifications.cancelScheduledNotificationAsync(entry.identifier);
    }
  }
}
async function scheduleWaterReminders(settings: HydrationData): Promise<string[]> {
  if (Platform.OS === 'web') throw new Error('Device notifications require the mobile app.');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(WATER_CHANNEL, {
      name: 'GOAL\'D IN Water', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
    permission = await Notifications.requestPermissionsAsync();
  }
  const permitted = permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (!permitted) throw new Error('Notification permission is off. Enable it in device settings to receive water reminders.');
  const ids: string[] = [];
  await cancelWaterReminders();
  try {
    for (let hour = settings.firstHour; hour <= settings.lastHour; hour += settings.intervalHours) {
      const id = await Notifications.scheduleNotificationAsync({
        content: { title: 'A little water?', body: 'Take a drink when it fits your day.',
          data: { goaldinFeature: 'water-reminder' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute: 0,
          ...(Platform.OS === 'android' ? { channelId: WATER_CHANNEL } : {}) },
      });
      ids.push(id);
    }
    return ids;
  } catch(e) {
    for (const id of ids) await Notifications.cancelScheduledNotificationAsync(id);
    throw e;
  }
}

export default function NutritionPlanV2() {
  const insets = useSafeAreaInsets();
  const { goalId } = useLocalSearchParams<{ goalId?: string }>();
  const linked = typeof goalId === 'string' ? goalId : null;

  const [plan, setPlan] = useState<FoodPlan>(() => buildPlan());
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('today');
  const [day, setDay] = useState(1); // day being viewed/edited in the Plan tab
  const [openId, setOpenId] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveState>('idle');
  const [now, setNow] = useState(new Date());
  const [newTask, setNewTask] = useState('');
  const [dietOpen, setDietOpen] = useState(false);
  const [menuSettingsOpen, setMenuSettingsOpen] = useState(false);
  const [quickFoodOpen, setQuickFoodOpen] = useState(false);
  const [ingredientAmountId, setIngredientAmountId] = useState<string | null>(null);
  const [swapMealId, setSwapMealId] = useState<string | null>(null);
  const [swapMode, setSwapMode] = useState<MealSwapMode>('different');
  const [swapShelf, setSwapShelf] = useState<'ideas' | 'saved' | 'library'>('ideas');
  const [shopSwapKey, setShopSwapKey] = useState<string | null>(null);
  const [undoPlan, setUndoPlan] = useState<SupportPlan | null>(null);
  // Custom ingredient editor; do not insert half-written ingredients into the saved plan.
  const [addingIngredient, setAddingIngredient] = useState(false);
  const [newIngredientName, setNewIngredientName] = useState('');
  const [newIngredientQty, setNewIngredientQty] = useState('');
  const [newIngredientPrice, setNewIngredientPrice] = useState('');
  const [newIngredientCategory, setNewIngredientCategory] = useState('Other');
  const [mealIdeasOpen, setMealIdeasOpen] = useState(false);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [selectedFood, setSelectedFood] = useState('bacon');
  const [foodCount, setFoodCount] = useState(1);
  const [waterBusy, setWaterBusy] = useState(false);
  const [waterSettingsOpen, setWaterSettingsOpen] = useState(false);
  // Actual, user-confirmed nutrition records. Separate from the editable weekly plan.
  const [nutritionEntries, setNutritionEntries] = useState<NutritionEntry[]>([]);
  const [nutritionReady, setNutritionReady] = useState(false);
  const [nutritionError, setNutritionError] = useState('');
  const [nutritionBusy, setNutritionBusy] = useState(false);
  const nutritionLock = useRef(false);
  // A slow history refresh must never replace a newer, confirmed save.
  const nutritionRevisionRef = useRef(0);
  const [nutritionCoachOptIn, setNutritionCoachOptIn] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showQuickMacros,setShowQuickMacros] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickProtein, setQuickProtein] = useState('');
  const [quickCarbs, setQuickCarbs] = useState('');
  const [quickFat, setQuickFat] = useState('');
  const [quickFoodPrefilled, setQuickFoodPrefilled] = useState(false);
  const [foodSaveNotice, setFoodSaveNotice] = useState('');
  const [replacement, setReplacement] = useState<{ mealId: string; ingredientId: string; originalName: string; name: string; qty: string; price: string; everyMeal: boolean } | null>(null);

  const planRef = useRef(plan);
  const planIdRef = useRef<string | null>(null);
  const linkedRef = useRef(linked);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  linkedRef.current = linked;

  /* ---------- clock ---------- */
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayKey = dateKey(now);
  const todayDay = dayOfPlan(plan.startDate, todayKey);

  /* ---------- load ---------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Please sign in again.');
        let q = supabase.from(TABLE).select('id,data').eq('user_id', user.id).eq('kind', 'nutrition').order('updated_at', { ascending: false }).limit(1);
        q = linked ? q.eq('goal_id', linked) : q.is('goal_id', null);
        const { data, error } = await q;
        if (error) throw error;
        if (cancelled) return;
        planIdRef.current = data?.[0]?.id ?? null;
        const next: FoodPlan = data?.[0] ? restoreExtras(normalizePlan(data[0].data), data[0].data) : buildPlan();
        planRef.current = next;
        dirtyRef.current = false;
        setPlan(next);
        setDay(dayOfPlan(next.startDate, dateKey(new Date())));
        setTab('today'); // The diary is always easy to find, even without a meal plan.
        setStatus('idle');
        // Food logging must NOT depend on the separate Coach-consent table.
        // A missing consent migration can never hide otherwise saved food.
        try {
          const records = await loadNutritionHistory();
          if (!cancelled) {
            setNutritionEntries(records);
            setNutritionReady(true);
            setNutritionError('');
          }
        } catch (nutritionFailure: any) {
          if (!cancelled) {
            setNutritionReady(false);
            setNutritionError(nutritionFailure?.message || 'Could not read saved food entries.');
          }
        }
        try {
          const optedIn = await readNutritionCoachConsent();
          if (!cancelled) setNutritionCoachOptIn(optedIn);
        } catch (consentFailure) {
          // Coach-consent settings are optional. The food diary still works.
          console.warn('Nutrition Coach consent setting unavailable:', consentFailure);
          if (!cancelled) setNutritionCoachOptIn(false);
        }
      } catch (e: any) {
        if (!cancelled) Alert.alert('Plan setup', e?.message || 'Could not load plan.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [linked]);

  // Refresh the food diary when returning to this screen. Never overwrite a
  // just-submitted entry while the write is in flight.
  useFocusEffect(useCallback(() => {
    if (!nutritionReady) return;
    let current = true;
    const startingRevision = nutritionRevisionRef.current;
    void loadNutritionHistory().then(records => {
      if (current && !nutritionLock.current && startingRevision === nutritionRevisionRef.current) {
        setNutritionEntries(records);
        setNutritionError('');
      }
    }).catch(error => {
      if (current) setNutritionError(`Could not refresh food history: ${error?.message ?? 'Try again.'}`);
    });
    return () => { current = false; };
  }, [nutritionReady, linked]));

  async function retryFoodLog() {
    try {
      setNutritionBusy(true);
      const rows = await loadNutritionHistory();
      setNutritionEntries(rows);
      setNutritionReady(true);
      setNutritionError('');
    } catch (error: any) {
      setNutritionReady(false);
      setNutritionError(error?.message || 'Could not connect to your food log.');
      Alert.alert('Food log unavailable', error?.message || 'Please check the nutrition log table and sign-in.');
    } finally { setNutritionBusy(false); }
  }

  /* ---------- save (autosave, one request at a time) ---------- */
  const flush = useCallback(async () => {
    if (savingRef.current) { pendingRef.current = true; return; }
    if (!dirtyRef.current) return;
    savingRef.current = true;
    dirtyRef.current = false;
    setStatus('saving');
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('Please sign in again.');
      const payload = {
        user_id: user.id,
        goal_id: linkedRef.current,
        kind: 'nutrition',
        title: 'Nutrition + Shopping',
        data: planRef.current,
        updated_at: new Date().toISOString(),
      };
      const req = planIdRef.current
        ? supabase.from(TABLE).update(payload).eq('id', planIdRef.current).eq('user_id', user.id).select('id').single()
        : supabase.from(TABLE).insert(payload).select('id').single();
      const { data, error } = await req;
      if (error) throw error;
      if (data?.id) planIdRef.current = data.id;
      setStatus(dirtyRef.current ? 'saving' : 'saved');
    } catch (e) {
      dirtyRef.current = true; // keep the changes; user can retry
      setStatus('error');
    } finally {
      savingRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        if (dirtyRef.current) void flush();
      }
    }
  }, []);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (dirtyRef.current) void flush();
  }, [flush]);

  /** Every change goes through here: update state, mark dirty, autosave after a short pause. */
  const edit = useCallback((fn: (p: FoodPlan) => FoodPlan) => {
    const proposed = fn(planRef.current);
    const next: FoodPlan = { ...proposed, hydration: proposed.hydration ?? planRef.current.hydration,
      savedMeals: proposed.savedMeals ?? planRef.current.savedMeals };
    planRef.current = next;
    setPlan(next);
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), 1200);
  }, [flush]);

  async function goBack() {
    if (timerRef.current) clearTimeout(timerRef.current);
    await flush();
    router.back();
  }

  /* ---------- derived ---------- */
  // Old 'meal done' checkboxes were NOT nutrition history. Do not silently
  // convert them into food consumed. Display only confirmed nutrition entries.
  const todayLog = nutritionReady ? Object.fromEntries(nutritionEntries
    .filter(item => item.source === 'planned' && item.log_date === todayKey && item.meal_id)
    .map(item => [item.meal_id as string, true])) : {}; // Older plan checkboxes are not verified food logs.
  const logAwarePlan = nutritionReady ? { ...plan, log: { ...plan.log, [todayKey]: todayLog } } : plan;
  const intel = evaluatePlan(logAwarePlan, todayDay, todayKey, nowMin);
  const loggedToday = nutritionEntries.filter(item => item.log_date === todayKey);
  const consumedToday = nutritionTotals(loggedToday);
  // Only actual supplied estimates count toward nutrition totals; a food name
  // is still a confirmed diary entry even when its macros are unknown.
  const withoutNutritionToday = consumedToday.withoutNutritionCount;
  const recentFoodTitles = [...new Set(nutritionEntries.filter(item=>item.source!=='planned').map(item=>item.title.trim()).filter(Boolean))].slice(0,4);
  const previousDates = [...new Set(nutritionEntries.map(item => item.log_date))].sort().reverse().slice(0, 30);
  const viewMeals = mealsForDay(plan, day);
  const viewProtein = viewMeals.reduce(
  (total, meal) => total + Number(meal.protein || 0),
  0
);

const viewCals = viewMeals.reduce(
  (total, meal) =>
    total +
    Number(meal.protein || 0) * 4 +
    Number(meal.carb || 0) * 4 +
    Number(meal.fat || 0) * 9,
  0
);
  const current = plan.meals.find((m) => m.id === openId) || null;
  const list = shoppingList(plan);
  const affordable = affordableMealOptions(plan).slice(0, 5);
  const categories = [...new Set(list.map((i) => i.cat))];
  const prefs = plan.preferences;
  const hydration = getWater(plan);
  const waterToday = hydration.drank[todayKey] || 0;
  const foodSearchTerm = ingredientSearch.trim().toLowerCase();
  const visibleFoods = (foodSearchTerm
    ? KNOWN_FOODS.filter(f => `${f.name} ${f.category} ${f.keywords || ''}`.toLowerCase().includes(foodSearchTerm)).slice(0, 12)
    : KNOWN_FOODS.slice(0, 6));
  const pickedFood = visibleFoods.find(f => f.id === selectedFood) || visibleFoods[0] || KNOWN_FOODS[0];
  const quickEstimate = estimateFoodDescription(quickTitle, KNOWN_FOODS);

  /* ---------- actions ---------- */
  const setPref = (patch: Partial<SupportPlan['preferences']>) =>
    edit((p) => ({ ...p, preferences: { ...p.preferences, ...patch } }));

  /** Log/undo a REAL meal only after the Supabase write succeeds. Never
   *  recalculate a past record when the weekly recipe changes. */
  async function toggleEaten(id: string) {
    if (nutritionLock.current || !nutritionReady) {
      if (!nutritionReady) Alert.alert('Nutrition log setup needed', 'Run the included Supabase nutrition SQL first. Your meal plan is safe.');
      return;
    }
    const when = dateKey(new Date());
    const meal = planRef.current.meals.find(m => m.id === id);
    if (!meal) return;
    const old = nutritionEntries.find(e => e.log_date === when && e.source === 'planned' && e.meal_id === id);
    if (!old && meal.nutritionReviewNeeded) {
      Alert.alert('Review nutrition first', 'This recipe was customized. Check the updated macros in Meal Details and confirm them before logging what you ate.', [
        { text: 'Later', style: 'cancel' }, { text: 'Review meal', onPress: () => setOpenId(id) },
      ]);
      return;
    }
    nutritionLock.current = true; setNutritionBusy(true);
    try {
      if (old) {
        await deleteNutritionEntry(old.id);
        nutritionRevisionRef.current += 1;
        setNutritionEntries(prev => prev.filter(e => e.id !== old.id));
        setFoodSaveNotice('Meal removed from today’s food log.');
      } else {
        const saved = await loggedPlannedMeal(meal, when);
        nutritionRevisionRef.current += 1;
        setNutritionEntries(prev => [...prev.filter(e => !(e.log_date === when && e.source === 'planned' && e.meal_id === id)), saved]);
        setFoodSaveNotice(`${meal.title} saved to today’s food.`);
      }
      edit(p => {
        const today = { ...(p.log[when] || {}) };
        if (old) delete today[id]; else today[id] = true;
        return { ...p, log: { ...p.log, [when]: today } };
      });
    } catch (e: any) { Alert.alert('Could not save nutrition log', e?.message || 'Try again.'); }
    finally { nutritionLock.current = false; setNutritionBusy(false); }
  }

  async function addQuickLog() {
    if (nutritionLock.current || !nutritionReady) return;
    const parse = (s: string): number | null => s.trim() === '' ? null : Number(s);
    const p = parse(quickProtein), c = parse(quickCarbs), f = parse(quickFat);
    if (!quickTitle.trim()) { Alert.alert('What did you have?', 'Enter a food, meal, or drink.'); return; }
    if (![p,c,f].every(v => v === null || (Number.isFinite(v) && v >= 0 && v <= 1000))) {
      Alert.alert('Check macro amounts', 'Use nonnegative numbers (up to 1000 g), or leave the fields blank.'); return;
    }
    // One database-confirmed write; never clear the form until it succeeds.
    nutritionLock.current = true; setNutritionBusy(true); setFoodSaveNotice('');
    const entryTitle = quickTitle.trim();
    try {
      const saved = await logQuickFood({
        date: dateKey(new Date()), title: entryTitle, protein: p, carbs: c, fat: f,
      });
      if (!saved?.id) throw new Error('The food log did not confirm the saved record.');
      nutritionRevisionRef.current += 1;
      setNutritionEntries(prev => [saved, ...prev.filter(item => item.id !== saved.id)]);
      setFoodSaveNotice(`${entryTitle} saved to today's food.`);
      setShowQuickMacros(false);
      setQuickTitle(''); setQuickProtein(''); setQuickCarbs(''); setQuickFat(''); setQuickFoodPrefilled(false);
      setQuickOpen(false);
    } catch (e: any) {
      Alert.alert('Food was not saved', e?.message || 'Try again. Your entry is still in the form.');
    } finally { nutritionLock.current = false; setNutritionBusy(false); }
  }

  /** Keep a supported food's nutrition attached to its ACTUAL serving count.
   *  Changing 1 egg to 3 eggs recalculates; changing back restores 1 serving.
   *  Unknown foods keep blank macros instead of a misleading zero estimate.
   *  Directly edited macro fields are respected until the user explicitly picks
   *  another catalog food or clears their values.
   */
  function onQuickTitleChange(value: string) {
    setQuickTitle(value);
    setFoodSaveNotice('');
    const estimate = estimateFoodDescription(value, KNOWN_FOODS);
    const manuallyEdited = !quickFoodPrefilled &&
      !!(quickProtein.trim() || quickCarbs.trim() || quickFat.trim());
    if (estimate && !manuallyEdited) {
      setQuickProtein(String(estimate.protein));
      setQuickCarbs(String(estimate.carbs));
      setQuickFat(String(estimate.fat));
      setQuickFoodPrefilled(true);
    } else if (!estimate && quickFoodPrefilled) {
      setQuickProtein(''); setQuickCarbs(''); setQuickFat('');
      setQuickFoodPrefilled(false);
    }
  }

  function chooseQuickFood(id: string) {
    const food = KNOWN_FOODS.find(item => item.id === id);
    if (!food) return;
    setQuickTitle(`${food.name} · 1 ${food.unit}`);
    setQuickFoodPrefilled(true);
    setFoodSaveNotice('');
    setQuickProtein(String(food.protein));
    setQuickCarbs(String(food.carb));
    setQuickFat(String(food.fat));
  }

  function changeQuickServing(delta: number) {
    if (!quickEstimate || quickEstimate.items.length !== 1) return;
    const item = quickEstimate.items[0];
    const count = Math.max(1, Math.min(24, item.servings + delta));
    onQuickTitleChange(`${item.food.name} · ${count} ${item.food.unit}`);
  }

  async function removeLoggedFood(entry: NutritionEntry) {
    if (nutritionLock.current) return;
    nutritionLock.current = true; setNutritionBusy(true);
    try {
      await deleteNutritionEntry(entry.id);
      nutritionRevisionRef.current += 1;
      setNutritionEntries(prev => prev.filter(e => e.id !== entry.id));
      setFoodSaveNotice('');
      if (entry.source === 'planned' && entry.meal_id && entry.log_date === dateKey(new Date())) {
        edit(p => {
          const currentDay = { ...(p.log[entry.log_date] || {}) };
          delete currentDay[entry.meal_id!];
          return { ...p, log: { ...p.log, [entry.log_date]: currentDay } };
        });
      }
    } catch (e: any) { Alert.alert('Could not remove entry', e?.message || 'Try again.'); }
    finally { nutritionLock.current = false; setNutritionBusy(false); }
  }

  async function changeNutritionCoachConsent() {
    if (consentBusy || !nutritionReady) return;
    setConsentBusy(true);
    try {
      const next = !nutritionCoachOptIn;
      await setNutritionCoachConsent(next);
      setNutritionCoachOptIn(next);
    } catch (e: any) { Alert.alert('Could not change Coach permission', e?.message || 'Try again.'); }
    finally { setConsentBusy(false); }
  }


  const toggleOnHand = (key: string) =>
    edit((p) => ({ ...p, onHand: { ...(p.onHand || {}), [key]: !p.onHand?.[key] } }));

  const toggleBought = (key: string) =>
    edit((p) => ({ ...p, bought: { ...p.bought, [key]: !p.bought[key] } }));

  const updateMeal = (id: string, patch: Partial<Meal>) =>
    edit((p) => ({ ...p, meals: p.meals.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));

  /** Keep bought/HAVE flags only for ingredients that still exist in the plan. */
  function reconcileIngredientFlags(p: SupportPlan, meals: Meal[]): SupportPlan {
    const valid = new Set(meals.flatMap(m => m.ingredients.map(i => i.name.trim().toLowerCase()).filter(Boolean)));
    return {
      ...p, meals,
      bought: Object.fromEntries(Object.entries(p.bought || {}).filter(([key]) => valid.has(key))),
      onHand: Object.fromEntries(Object.entries(p.onHand || {}).filter(([key]) => valid.has(key))),
    };
  }

  const updateIngredient = (mealId: string, ingId: string, patch: Partial<Ingredient>) =>
    edit(p => {
      const meals = p.meals.map(meal => {
        if (meal.id !== mealId) return meal;
        const old = meal.ingredients.find(i => i.id === ingId) as IngredientWithMacro | undefined;
        if (!old) return meal;
        const name = patch.name !== undefined ? patch.name : old.name;
        const qty = patch.qty !== undefined ? patch.qty : old.qty;
        const changedFood = name !== old.name || qty !== old.qty;
        if (!changedFood) return {
          ...meal,
          ingredients: meal.ingredients.map(i => i.id === ingId ? {...i,...patch} : i),
        };
        const known = KNOWN_FOODS.find(f => f.name.toLowerCase() === name.trim().toLowerCase());
        const count = known ? catalogServingCount(qty, known.unit) : null;
        // Preserve the last known contribution through intermediate typing:
        // deleting "1" before typing "3" must not destroy the base macros.
        const previous = old.knownMacro;
        const nextServing = known && count !== null ? makeIngredient(known, count) : null;
        const nextKnown = nextServing?.knownMacro;
        const ingredients = meal.ingredients.map(i => i.id === ingId ? {
          ...i, ...patch,
          ...(nextKnown && nextServing ? {
            qty: nextServing.qty, price: nextServing.price, knownMacro: nextKnown,
          } : previous ? {knownMacro: previous} : {}),
        } : i);
        if (previous && nextKnown) {
          // Replaces exactly this ingredient's stored contribution; other
          // ingredients' macros and the rest of the meal are untouched.
          const allKnown = ingredients.every(i => !!(i as IngredientWithMacro).knownMacro);
          return {
            ...meal, ingredients,
            protein: n1(Math.max(0, meal.protein - previous.protein + nextKnown.protein)),
            carb: n1(Math.max(0, meal.carb - previous.carb + nextKnown.carb)),
            fat: n1(Math.max(0, meal.fat - previous.fat + nextKnown.fat)),
            nutritionReviewNeeded: allKnown ? false : meal.nutritionReviewNeeded,
            ...(name !== old.name ? {prepReviewNeeded:true} : {}),
          };
        }
        // Do not zero out nutrition when the new amount is unknown. Require
        // review before a planned meal with unknown amounts can be logged.
        return {...meal, ingredients, nutritionReviewNeeded:true,
          ...(name !== old.name ? {prepReviewNeeded:true} : {})};
      });
      return reconcileIngredientFlags(p, meals);
    });

  function addCustomIngredient(mealId: string) {
    const name = newIngredientName.trim();
    if (!name) { Alert.alert('Enter an ingredient', 'Type a food or product name first.'); return; }
    if (!ingredientMatchesRules(name, planRef.current.preferences.rules)) {
      Alert.alert('Check this ingredient', 'It may conflict with your selected dietary requirements. Verify its label before adding it.');
      return;
    }
    const price = Number(newIngredientPrice);
    if (newIngredientPrice.trim() && (!Number.isFinite(price) || price < 0)) {
      Alert.alert('Invalid cost', 'Enter a nonnegative estimated portion cost.'); return;
    }
    edit(p => reconcileIngredientFlags(p, p.meals.map(m => m.id === mealId ? {
      ...m, nutritionReviewNeeded: true, prepReviewNeeded: true,
      ingredients: [...m.ingredients, {
        id: uid(), name, qty: newIngredientQty.trim(),
        price: newIngredientPrice.trim() ? price : 0,
        cat: newIngredientCategory.trim() || 'Other',
      }],
    } : m)));
    setNewIngredientName(''); setNewIngredientQty(''); setNewIngredientPrice('');
    setNewIngredientCategory('Other'); setAddingIngredient(false); setQuickFoodOpen(false);
  }

  function addKnownFood(mealId: string) {
    const food = pickedFood;
    if (!visibleFoods.length) { Alert.alert('Choose a food', 'Select a matching food or type your own ingredient below.'); return; }
    if (!ingredientMatchesRules(food.name, planRef.current.preferences.rules)) {
      Alert.alert('Check dietary requirements', 'This ingredient may conflict with your selected requirements.'); return;
    }
    const count = Math.max(1, Math.min(24, foodCount));
    const ing = makeIngredient(food, count);
    const m = ing.knownMacro!;
    edit(p => reconcileIngredientFlags(p, p.meals.map(meal => meal.id === mealId ? {
      ...meal, ingredients: [...meal.ingredients, ing], prepReviewNeeded: true,
      protein: n1(meal.protein + m.protein), carb: n1(meal.carb + m.carb), fat: n1(meal.fat + m.fat),
    } : meal)));
    setIngredientSearch(''); setFoodCount(1);
  }

  /** One-tap +/- for foods with an exact catalog serving and stored macro data.
   * Free-text amounts remain editable, but require nutrition review instead. */
  function stepKnownIngredient(mealId: string, ingredientId: string, change: number) {
    edit(p => reconcileIngredientFlags(p, p.meals.map(meal => {
      if (meal.id !== mealId) return meal;
      const old = meal.ingredients.find(i => i.id === ingredientId) as IngredientWithMacro | undefined;
      if (!old?.knownMacro) return meal;
      const food = KNOWN_FOODS.find(f => f.name === old.name);
      const countMatch = /^(\d+) × (.+)$/.exec(old.qty);
      if (!food || !countMatch || countMatch[2] !== food.unit) return meal;
      const count = Number(countMatch[1]);
      const nextCount = Math.max(1, Math.min(24, count + change));
      if (count === nextCount) return meal;
      const updated = makeIngredient(food, nextCount);
      return {
        ...meal,
        ingredients: meal.ingredients.map(i => i.id === ingredientId ? {...i,qty:updated.qty,price:updated.price,knownMacro:updated.knownMacro} : i),
        protein: n1(Math.max(0,meal.protein - old.knownMacro!.protein + updated.knownMacro!.protein)),
        carb: n1(Math.max(0,meal.carb - old.knownMacro!.carb + updated.knownMacro!.carb)),
        fat: n1(Math.max(0,meal.fat - old.knownMacro!.fat + updated.knownMacro!.fat)),
      };
    })));
  }
  const hasKnownServings = (ing: IngredientWithMacro): boolean => {
    const match = /^(\d+) × (.+)$/.exec(ing.qty);
    return !!ing.knownMacro && !!match && KNOWN_FOODS.some(f => f.name === ing.name && f.unit === match[2]);
  };

  function removeIngredientWithNutrition(mealId: string, ingId: string) {
    edit(p => reconcileIngredientFlags(p, p.meals.map(meal => {
      if (meal.id !== mealId) return meal;
      const ing = meal.ingredients.find(i => i.id === ingId) as IngredientWithMacro | undefined;
      const macro = ing?.knownMacro;
      return {
        ...meal, ingredients: meal.ingredients.filter(i => i.id !== ingId),
        ...(macro ? {
          protein: n1(Math.max(0, meal.protein - macro.protein)),
          carb: n1(Math.max(0, meal.carb - macro.carb)),
          fat: n1(Math.max(0, meal.fat - macro.fat)),
        } : { nutritionReviewNeeded: true }),
        prepReviewNeeded: true,
      };
    })));
  }

  function saveFavorite(meal: Meal) {
    const saved: SavedMeal = { id: uid(), title: meal.title, subtitle: meal.subtitle,
      protein: meal.protein, carb: meal.carb, fat: meal.fat,
      ingredients: meal.ingredients.map(i => ({ ...i, id: uid() })), prep: [...meal.prep],
      nutritionReviewNeeded: meal.nutritionReviewNeeded, prepReviewNeeded: meal.prepReviewNeeded };
    edit(p => ({ ...p, savedMeals: [...(p.savedMeals || []), saved] }));
    Alert.alert('Saved to My Meals', 'You can add this meal again on another day.');
  }

  function addSavedMeal(saved: SavedMeal) {
    const meal = cloneSavedMeal(saved, day, nextMealTime(planRef.current, day));
    if (!mealMatchesRules(meal, planRef.current.preferences.rules)) {
      Alert.alert('Dietary requirements', 'This saved meal may conflict with your current requirements. Review before using it.'); return;
    }
    edit(p => ({ ...p, meals: [...p.meals, meal] }));
    setMealIdeasOpen(false); setOpenId(meal.id);
  }

  function addRecipeIdea(idea: MealIdea) {
    if (!allowedIdea(idea, planRef.current)) {
      Alert.alert('Not compatible', 'This recipe may not match your selected eating style or restrictions.'); return;
    }
    const meal = buildIdea(idea, day, nextMealTime(planRef.current, day));
    edit(p => ({ ...p, meals: [...p.meals, meal] }));
    setMealIdeasOpen(false); setOpenId(meal.id);
  }

  function updateWater(patch: Partial<HydrationData>) {
    edit(p => ({ ...p, hydration: { ...getWater(p), ...patch } }));
  }
  function logWater(oz: number) {
    edit(p => {
      const settings = getWater(p);
      const currentOz = settings.drank[todayKey] || 0;
      return { ...p, hydration: { ...settings,
        drank: { ...settings.drank, [todayKey]: Math.max(0, currentOz + oz) } } };
    });
  }
  async function saveWaterReminders(turnOn: boolean) {
    if (waterBusy) return;
    setWaterBusy(true);
    try {
      if (!turnOn) {
        await cancelWaterReminders();
        updateWater({ reminderOn: false, reminderIds: [] });
        Alert.alert('Water reminders off', 'Your water log and goal are unchanged.');
      } else {
        const settings = getWater(planRef.current);
        if (settings.lastHour < settings.firstHour) {
          Alert.alert('Check reminder times', 'The last reminder must be after the first.'); return;
        }
        const ids = await scheduleWaterReminders(settings);
        updateWater({ reminderOn: true, reminderIds: ids });
        Alert.alert('Water reminders on', 'Daily reminders are scheduled on this device. You can change or turn them off here.');
      }
    } catch (e: any) {
      Alert.alert('Could not change reminders', e?.message || 'Please check notification permissions and try again.');
    } finally { setWaterBusy(false); }
  }

  function openReplacement(m: Meal, i: Ingredient) {
    setQuickFoodOpen(false);
    setIngredientAmountId(null);
    setAddingIngredient(false);
    setReplacement({ mealId: m.id, ingredientId: i.id, originalName: i.name,
      name: '', qty: i.qty, price: String(i.price || ''), everyMeal: false });
  }

  function confirmReplacement() {
    if (!replacement) return;
    const nextName = replacement.name.trim();
    if (!nextName) { Alert.alert('Enter a replacement', 'Type the ingredient or product you want instead.'); return; }
    if (!ingredientMatchesRules(nextName, planRef.current.preferences.rules)) {
      Alert.alert('Check dietary requirements', 'This ingredient may conflict with your selected diet rules. Verify it before proceeding.');
      return;
    }
    const price = Number(replacement.price);
    if (replacement.price.trim() && (!Number.isFinite(price) || price < 0)) {
      Alert.alert('Invalid cost', 'Use a nonnegative estimated portion cost.'); return;
    }
    const priceValue = replacement.price.trim() ? price : 0;
    const originalKey = replacement.originalName.trim().toLowerCase();
    const changedCount = replacement.everyMeal
      ? planRef.current.meals.reduce((count,m) => count + m.ingredients.filter(i=>i.name.trim().toLowerCase() === originalKey).length,0)
      : 1;
    Alert.alert('Review ingredient replacement',
      `Replace ${replacement.originalName} with ${nextName} in ${replacement.everyMeal ? `${changedCount} place(s) across the week` : 'this meal'}?\n\nThe shopping list will update. Known catalog servings can update macros; other substitutions need nutrition review. Check the cooking instructions.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Replace', onPress: () => {
          const r = replacement;
          edit(p => reconcileIngredientFlags(p, p.meals.map(m => {
            const affectedIngredients = m.ingredients.filter(i => r.everyMeal
              ? i.name.trim().toLowerCase() === originalKey
              : m.id === r.mealId && i.id === r.ingredientId);
            if (!affectedIngredients.length) return m;
            const catalog = KNOWN_FOODS.find(f => f.name.toLowerCase() === nextName.toLowerCase());
            let protein = m.protein, carb = m.carb, fat = m.fat;
            let canAutoUpdate = !m.nutritionReviewNeeded;
            const ingredients = m.ingredients.map(i => {
              if (!affectedIngredients.includes(i)) return i;
              const qty = r.everyMeal && m.id !== r.mealId ? i.qty : r.qty.trim();
              const match = /^(\d+) × (.+)$/.exec(qty);
              // Meal.ingredients uses the base Ingredient type. The optional
              // macro metadata is stored only for known catalog servings.
              const oldMacro = (i as IngredientWithMacro).knownMacro;
              // Only recalculate when both servings have supported macro data.
              if (oldMacro && catalog && match && match[2] === catalog.unit) {
                const count = Math.max(1, Math.min(24, Number(match[1])));
                const next = makeIngredient(catalog, count);
                const nextMacro = next.knownMacro!;
                protein += nextMacro.protein - oldMacro.protein;
                carb += nextMacro.carb - oldMacro.carb;
                fat += nextMacro.fat - oldMacro.fat;
                return {...i,name:catalog.name,qty:next.qty,price:next.price,knownMacro:nextMacro,alt:undefined};
              }
              // Arbitrary substitutions stay editable, but need nutrition review.
              canAutoUpdate = false;
              return {...i,name:nextName,qty,price:priceValue,knownMacro:undefined,alt:undefined};
            });
            return {...m, ingredients, prepReviewNeeded: true,
              nutritionReviewNeeded: !canAutoUpdate,
              ...(canAutoUpdate ? {protein:n1(Math.max(0,protein)),carb:n1(Math.max(0,carb)),fat:n1(Math.max(0,fat))} : {})};
          })));
          setReplacement(null);
        } },
      ]);
  }


  function applyMealSwap(id: string, replacement: Meal) {
    if (!mealMatchesRules(replacement, planRef.current.preferences.rules)) { Alert.alert('Not compatible', 'This meal conflicts with your dietary requirements.'); return; }
    const previous = planRef.current;
    setUndoPlan(previous);
    edit(p => replacePlannedMeal(p, id, replacement));
    setSwapMealId(null);
    setOpenId(null);
  }

  function applyIngredientSwap(name: string, alternative: { name: string; price: number }) {
    if (!ingredientMatchesRules(alternative.name, planRef.current.preferences.rules)) {
      Alert.alert('Does not match your requirements', 'This ingredient alternative conflicts with a selected dietary restriction.'); return;
    }
    Alert.alert('Review preparation', `Replace ${name} with ${alternative.name} in all planned meals?\n\nCooking instructions and nutrition values may no longer be accurate. Review each affected meal before preparing.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace & review', onPress: () => {
        setUndoPlan(planRef.current);
        edit(p => replaceShoppingIngredient(p, name, alternative));
        setShopSwapKey(null);
        setTab('prep');
      } },
    ]);
  }

  function addMeal() {
    const dayMeals = mealsForDay(plan, day);
    const last = dayMeals[dayMeals.length - 1];
    const time = last ? stepTime(last.time, 120) : prefs.firstMeal;
    const meal: Meal = { id: uid(), day, time, title: 'New meal', subtitle: '', protein: 0, carb: 0, fat: 0, ingredients: [], prep: [] };
    edit((p) => ({ ...p, meals: [...p.meals, meal] }));
    setOpenId(meal.id);
  }

  function deleteMeal(id: string) {
    Alert.alert('Delete meal', 'Remove this meal from the plan?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { setOpenId(null); edit((p) => ({ ...p, meals: p.meals.filter((m) => m.id !== id) })); } },
    ]);
  }

  function closeEditor() {
    setReplacement(null);
    setAddingIngredient(false);
    setOpenId(null);
  }

  function copyDayToAll() {
    Alert.alert('Copy this day', `Replace every other day with ${dayLabel(plan.startDate, day)}'s meals and times?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Copy',
        onPress: () =>
          edit((p) => {
            const src = mealsForDay(p, day);
            const others = p.meals.filter((m) => m.day === day);
            const copies = [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== day).flatMap((d) =>
              src.map((m) => ({ ...m, id: uid(), day: d, ingredients: m.ingredients.map((i) => ({ ...i, id: uid() })), prep: [...m.prep] }))
            );
            return { ...p, meals: [...others, ...copies] };
          }),
      },
    ]);
  }

  function rebuildWeek() {
    const candidate = buildPlan(plan.preferences, plan);
    if (candidate.meals.length < plan.preferences.mealsPerDay * 7) {
      Alert.alert('Not enough matching recipes', 'Your selected requirements do not have enough matching breakfast, main and snack recipes yet. Your current meals are unchanged. Try another combination or edit meals manually.');
      return;
    }
    Alert.alert('Build my week', 'This replaces upcoming planned meals. Your previous activity log stays, but earlier meal IDs may no longer match. Continue?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Build', onPress: () => edit((p) => buildPlan(p.preferences, p)) },
    ]);
  }

  const addTask = () => {
    const text = newTask.trim();
    if (!text) return;
    edit((p) => ({ ...p, prepTasks: [...p.prepTasks, { id: uid(), text, done: false }] }));
    setNewTask('');
  };

  /* ---------- render ---------- */
  if (loading) return <View style={s.center}><ActivityIndicator color={G} /></View>;

  const statusText = status === 'saving' ? 'SAVING…' : status === 'saved' ? 'ALL CHANGES SAVED' : status === 'error' ? 'COULD NOT SAVE · TAP TO RETRY' : 'CHANGES SAVE AUTOMATICALLY';

  return (
    <View style={s.page}>
      <ScrollView contentContainerStyle={[s.scroll,{paddingTop:Math.max(insets.top,12)+12}]} keyboardShouldPersistTaps="handled">
        <View style={s.top}>
          <Pressable onPress={goBack}><Text style={s.back}>‹ BACK</Text></Pressable>
          <Text style={s.brand}>GOAL'D IN</Text>
        </View>
        <Text style={s.kicker}>PLAN · SHOP · PREP · EAT</Text>
        <Text style={s.h1}>Fuel your day.</Text>

        <View style={[s.nav, s.navTop]}>
          {([['today', 'TODAY'], ['plan', 'PLAN'], ['shop', 'SHOP'], ['prep', 'PREP']] as [Tab, string][]).map(([k, l]) => (
            <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => { if (k === 'plan') setDay(todayDay); setTab(k); }} style={[s.navItem, tab === k && s.navSelected]}>
              <Text style={[s.navText, tab === k && s.navOn]}>{l}</Text>
            </Pressable>
          ))}
        </View>

        {/* ================= TODAY ================= */}
        {tab === 'today' && (
          <>
            <Card accent>
              <Text style={s.goldmini}>NEXT PLANNED MEAL{intel.next ? ` · ${fmt12(intel.next.time)}` : ''}</Text>
              {intel.next ? <>
                <Text style={s.title}>{intel.next.title}</Text>
                {intel.next.nutritionReviewNeeded ? <Text style={s.warning}>Recipe changed · review nutrition</Text> : <Text style={s.muted}>{displayCalories(mealCalories(intel.next))} cal · {intel.next.protein} g protein · estimates</Text>}
                {intel.next.prepReviewNeeded && <Text style={s.warning}>Preparation needs review</Text>}
                <View style={{flexDirection:'row',gap:8}}>
                  <Pressable style={[s.primary,{flex:1}]} onPress={()=>setOpenId(intel.next!.id)}><Text style={s.primaryText}>VIEW / EDIT</Text></Pressable>
                  <Pressable style={[s.secondary,{flex:1}]} disabled={nutritionBusy||!nutritionReady} onPress={()=>void toggleEaten(intel.next!.id)}><Text style={s.secondaryText}>ATE AS PLANNED</Text></Pressable>
                </View>
              </> : <>
                <Text style={s.big}>{intel.allDone && intel.meals.length ? "Today's planned meals are logged" : 'Plan something you enjoy'}</Text>
                <Pressable style={s.secondary} onPress={()=>{setDay(todayDay);setTab('plan');}}><Text style={s.secondaryText}>MY MEAL PLAN</Text></Pressable>
              </>}
              <Text style={s.muted}>Ate something different? Record it below.</Text>
              <View style={{flexDirection:'row',gap:8}}>
                <Pressable style={[s.secondary,{flex:1}]} onPress={()=>setTab('shop')}><Text style={s.secondaryText}>SHOP · {intel.bought}/{intel.listCount}</Text></Pressable>
                <Pressable style={[s.secondary,{flex:1}]} onPress={()=>setTab('prep')}><Text style={s.secondaryText}>PREP · {plan.prepTasks.filter(t=>t.done).length}/{plan.prepTasks.length}</Text></Pressable>
              </View>
            </Card>
            <Pressable style={s.secondary} onPress={()=>{setDay(todayDay);setTab('plan');}}><Text style={s.secondaryText}>BUSY DAY? QUICK MEALS & PREP</Text></Pressable>
            {/* ACTUALLY LOGGED macros. Never count a planned meal until confirmed. */}
            <Card accent>
              <Text style={s.goldmini}>TODAY’S FOOD · WHAT YOU ACTUALLY ATE</Text>
              {!nutritionReady ? (
                <View>
                  <Text style={s.muted}>Your food log is not connected yet. The meal plan is separate and still works.</Text>
                  {!!nutritionError && <Text style={s.warning}>{nutritionError}</Text>}
                  <Text style={s.muted}>If the error mentions a missing table, the nutrition-log database migration needs to be applied.</Text>
                  <Pressable disabled={nutritionBusy} onPress={() => void retryFoodLog()} style={s.secondary}><Text style={s.secondaryText}>{nutritionBusy ? 'CHECKING…' : 'RETRY FOOD LOG'}</Text></Pressable>
                </View>
              ) : (
                <>
                  <Text style={s.big}>{consumedToday.count ? `${consumedToday.count} food ${consumedToday.count === 1 ? 'entry' : 'entries'} saved today` : 'What did you eat today?'}</Text>
                  {!!foodSaveNotice && <Text style={s.save}>✓ {foodSaveNotice}</Text>}
                  {!!nutritionError && <Text style={s.warning}>{nutritionError}</Text>}
                  {consumedToday.withNutritionCount > 0 ? <>
                    <View style={s.macros}>
                      <Macro l="PROTEIN" v={`${consumedToday.protein} g`} />
                      <Macro l="CARBS" v={`${consumedToday.carbs} g`} />
                      <Macro l="FAT" v={`${consumedToday.fat} g`} />
                    </View>
                    <Text style={s.cost}>{displayCalories(consumedToday.calories)} CAL · from {consumedToday.withNutritionCount} estimated {consumedToday.withNutritionCount === 1 ? 'entry' : 'entries'}</Text>
                  </> : <Text style={s.muted}>No calorie or macro estimates yet. Your recorded foods are still saved.</Text>}
                  {withoutNutritionToday > 0 && <Text style={s.muted}>{withoutNutritionToday} saved {withoutNutritionToday === 1 ? 'entry has' : 'entries have'} no nutrition estimate. Their calories and macros are unknown, not zero.</Text>}
                  {consumedToday.withNutritionCount > 0 && <Text style={s.muted}>From estimated entries only · Protein: {consumedToday.protein} / {prefs.proteinTarget} g target · Calories: {displayCalories(consumedToday.calories)} / {prefs.calorieTarget} target</Text>}
                  <Text style={s.muted}>These are partial estimates; missing entries or values aren't failures.</Text>
                  <Pressable disabled={nutritionBusy} style={s.primary} onPress={() => setQuickOpen(v => !v)}>
                    <Text style={s.primaryText}>{quickOpen ? 'CLOSE ENTRY' : '+ RECORD WHAT I ATE'}</Text>
                  </Pressable>
                  {quickOpen && <View style={s.replacePanel}>
                    <Text style={s.goldmini}>WHAT DID YOU HAVE?</Text>
                    <TextInput value={quickTitle} onChangeText={onQuickTitleChange} placeholder="e.g. 3 eggs, 2 slices of prosciutto" placeholderTextColor={M} style={s.input} />
                    <Text style={s.muted}>Type a meal naturally, change a quantity, or choose a common food below. Unknown foods still save without nutrition.</Text>
                    {quickEstimate && quickFoodPrefilled && <View style={{marginTop:8,gap:5}}>
                      <Text style={s.muted}>Generic estimate for: {quickEstimate.items.map(i => `${i.servings} × ${i.food.name}`).join(' + ')}. Restaurant portions and packaged bars may differ.</Text>
                      {quickEstimate.items.length === 1 && <View style={[s.row, {alignItems:'center',gap:12}]}>
                        <Pressable accessibilityRole="button" accessibilityLabel="Reduce servings" onPress={() => changeQuickServing(-1)} style={s.ingredientStepButton}><Text style={s.ingredientStepText}>−</Text></Pressable>
                        <Text style={s.ingredientServing}>{quickEstimate.items[0].servings} {quickEstimate.items[0].food.unit}</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel="Increase servings" onPress={() => changeQuickServing(1)} style={s.ingredientStepButton}><Text style={s.ingredientStepText}>+</Text></Pressable>
                      </View>}
                    </View>}
                    {!quickTitle.trim() && recentFoodTitles.length>0 && <View style={{marginTop:8}}>
                      <Text style={s.goldmini}>RECENT FOODS · REVIEW TODAY’S PORTION</Text>
                      <View style={s.chips}>{recentFoodTitles.map(title=><Pressable key={title} style={s.chip} onPress={()=>{onQuickTitleChange(title);}}><Text style={s.chipText}>{title}</Text></Pressable>)}</View>
                    </View>}
                    <View style={s.chips}>
                      {KNOWN_FOODS.filter(f => !quickTitle.trim() || f.name.toLowerCase().includes(quickTitle.trim().toLowerCase())).slice(0, 6).map(f =>
                        <Pressable key={f.id} style={s.chip} onPress={() => chooseQuickFood(f.id)}>
                          <Text style={s.chipText}>{f.name}</Text>
                        </Pressable>)}
                    </View>
                    <Pressable accessibilityRole="button" accessibilityState={{expanded:showQuickMacros}} style={s.secondary} onPress={()=>setShowQuickMacros(v=>!v)}><Text style={s.secondaryText}>{showQuickMacros ? 'HIDE NUTRITION DETAILS' : 'VIEW / EDIT NUTRITION (OPTIONAL)'}</Text></Pressable>
                    {showQuickMacros && <View style={[s.row, {gap: 8, marginTop: 10}]}>
                      <View style={{flex: 1}}><Text style={s.goldmini}>PROTEIN g</Text><TextInput value={quickProtein} onChangeText={v => {setQuickProtein(v);setQuickFoodPrefilled(false);}} keyboardType="decimal-pad" placeholder="Optional" placeholderTextColor={M} style={s.inputSm} /></View>
                      <View style={{flex: 1}}><Text style={s.goldmini}>CARBS g</Text><TextInput value={quickCarbs} onChangeText={v => {setQuickCarbs(v);setQuickFoodPrefilled(false);}} keyboardType="decimal-pad" placeholder="Optional" placeholderTextColor={M} style={s.inputSm} /></View>
                      <View style={{flex: 1}}><Text style={s.goldmini}>FAT g</Text><TextInput value={quickFat} onChangeText={v => {setQuickFat(v);setQuickFoodPrefilled(false);}} keyboardType="decimal-pad" placeholder="Optional" placeholderTextColor={M} style={s.inputSm} /></View>
                    </View>}
                    <Text style={s.muted}>{quickProtein.trim() || quickCarbs.trim() || quickFat.trim() ? `Entered / estimated: P ${quickProtein.trim() || '—'} · C ${quickCarbs.trim() || '—'} · F ${quickFat.trim() || '—'} g. ${caloriesFor(Number(quickProtein) || 0, Number(quickCarbs) || 0, Number(quickFat) || 0)} cal from entered macros. Check portions and labels.` : 'Nutrition is optional. If left blank, your food is recorded without a calorie or macro estimate.'}</Text>
                    <Pressable disabled={nutritionBusy} style={s.primary} onPress={() => void addQuickLog()}><Text style={s.primaryText}>{nutritionBusy ? 'SAVING…' : 'SAVE FOOD LOG ✓'}</Text></Pressable>
                  </View>}
                  {loggedToday.length > 0 && <View style={{marginTop:16}}>
                    <Text style={s.goldmini}>SAVED TODAY</Text>
                    {loggedToday.map(entry => {
                      const noNutrition = !nutritionHasEstimate(entry);
                      return <View key={entry.id} style={[s.row, {alignItems:'center',justifyContent:'space-between',marginTop:10,paddingVertical:7,borderBottomWidth:1,borderColor:'#362F20'}]}>
                        <View style={{flex:1,paddingRight:12}}>
                          <Text style={{color:T,fontSize:14,fontWeight:'800'}}>{entry.title}</Text>
                          <Text style={s.muted}>{noNutrition ? 'Nutrition not provided' : `${Math.round(Number(entry.calories) || 0)} cal estimated`}{entry.source==='planned' ? ' · from your plan' : ''}</Text>
                        </View>
                        <Pressable disabled={nutritionBusy} accessibilityLabel={`Remove ${entry.title}`} onPress={() => Alert.alert('Remove food?',entry.title,[
                          {text:'Cancel',style:'cancel'},
                          {text:'Remove',style:'destructive',onPress:()=>void removeLoggedFood(entry)}
                        ])} style={{paddingVertical:12,paddingHorizontal:8}}><Text style={s.warning}>REMOVE</Text></Pressable>
                      </View>;
                    })}
                  </View>}
                  <Pressable style={s.secondary} onPress={() => setHistoryOpen(v => !v)}><Text style={s.secondaryText}>{historyOpen ? 'HIDE NUTRITION HISTORY' : 'VIEW NUTRITION HISTORY (30 DAYS)'}</Text></Pressable>
                  {historyOpen && <View>
                    {previousDates.length === 0 && <Text style={s.muted}>No nutrition history yet. Confirm your first meal to start.</Text>}
                    {previousDates.map(date => {
                      const foods = nutritionEntries.filter(e => e.log_date === date);
                      const sum = nutritionTotals(foods);
                      return <View key={date} style={{marginTop: 13, paddingTop: 12, borderTopColor: '#46381E', borderTopWidth: 1}}>
                        <Text style={s.goldmini}>{date} · {foods.length} LOGGED</Text>
                        <Text style={s.muted}>{sum.withNutritionCount ? `Estimated P ${sum.protein}g · C ${sum.carbs}g · F ${sum.fat}g · ${displayCalories(sum.calories)} cal` : 'Nutrition not estimated'}{sum.withoutNutritionCount ? ` · ${sum.withoutNutritionCount} without estimates` : ''}</Text>
                        {foods.map(item => <View key={item.id} style={[s.row, {justifyContent:'space-between', alignItems:'center', marginTop:8}]}>
                          <View style={{flex:1}}><Text style={s.muted}>{item.title}</Text><Text style={s.mini}>{item.source !== 'planned' && Number(item.protein_g) === 0 && Number(item.carbs_g) === 0 && Number(item.fat_g) === 0 && Number(item.calories) === 0 ? 'Nutrition not provided' : item.estimated ? 'Estimated' : 'Entered'} · {item.source === 'planned' ? 'from plan' : 'food log'}</Text></View>
                          <Pressable disabled={nutritionBusy} accessibilityLabel={`Remove ${item.title} nutrition entry`} onPress={() => Alert.alert('Remove nutrition entry?', `Remove ${item.title} from ${date}?`, [
                            {text: 'Cancel', style: 'cancel'}, {text:'Remove', style:'destructive', onPress: () => void removeLoggedFood(item)},
                          ])}><Text style={s.warning}>REMOVE</Text></Pressable>
                        </View>)}
                      </View>;
                    })}
                  </View>}
                  <View style={{borderTopWidth: 1, borderTopColor: '#46381E', marginTop: 14, paddingTop: 12}}>
                    <Pressable disabled={consentBusy} onPress={() => void changeNutritionCoachConsent()} style={[s.row, {alignItems:'center', justifyContent:'space-between'}]}>
                      <View style={{flex:1}}>
                        <Text style={s.goldmini}>LET COACH USE MY NUTRITION LOG?</Text>
                        <Text style={s.muted}>Optional · private · logged estimates only. Never shared with Circle.</Text>
                      </View>
                      <Text style={[s.editDietText, {marginLeft: 12}]}>{consentBusy ? 'SAVING...' : nutritionCoachOptIn ? 'ON ✓' : 'OFF'}</Text>
                    </Pressable>
                    <Text style={s.muted}>Coach can consider your recorded nutrition when you ask for training guidance. Turn this off any time.</Text>
                  </View>
                </>
              )}
            </Card>


            <Card>
              <Text style={s.goldmini}>MY MEAL PLAN · {dayLabel(plan.startDate, todayDay)}</Text>
              <Text style={s.big}>{intel.meals.length ? `${intel.meals.length} meals planned · ${intel.doneCount} marked as eaten` : 'No meals planned yet'}</Text>
              <Text style={s.muted}>Planning and eating are separate. Log what you actually ate above, whether it was on the plan or not.</Text>
              {(prefs.workout || prefs.work) ? (
                <Text style={s.muted}>{prefs.workout ? `Workout ${prefs.workout}` : ''}{prefs.workout && prefs.work ? ' · ' : ''}{prefs.work ? `Work ${prefs.work}` : ''}</Text>
              ) : null}
            </Card>

            <Card>
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'center' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.goldmini}>WATER · TODAY</Text>
                  <Text style={s.big}>{waterToday} / {hydration.dailyGoalOz} oz</Text>
                  <Text style={s.muted}>Logged water only · your goal is editable</Text>
                </View>
                <Pressable style={s.editDiet} onPress={() => setWaterSettingsOpen(v => !v)}>
                  <Text style={s.editDietText}>{waterSettingsOpen ? 'CLOSE' : 'SETTINGS'}</Text>
                </Pressable>
              </View>
              <View style={s.waterTrack}><View style={[s.waterFill, { width: `${Math.min(100, Math.round(waterToday / Math.max(1, hydration.dailyGoalOz) * 100))}%` }]} /></View>
              <View style={[s.row, {gap: 8, marginTop: 10}]}>
                <Pressable style={[s.secondary, {flex: 1, marginTop: 0}]} onPress={() => logWater(-hydration.glassOz)}>
                  <Text style={s.secondaryText}>− UNDO GLASS</Text>
                </Pressable>
                <Pressable style={[s.primary, {flex: 1, marginTop: 0}]} onPress={() => logWater(hydration.glassOz)}>
                  <Text style={s.primaryText}>+ {hydration.glassOz} OZ</Text>
                </Pressable>
              </View>
              {waterSettingsOpen && <View style={{marginTop: 16}}>
                <Text style={s.goldmini}>PERSONAL HYDRATION SETTINGS</Text>
                <Stepper label="Daily water goal" value={`${hydration.dailyGoalOz} oz`} onMinus={() => updateWater({dailyGoalOz: Math.max(8, hydration.dailyGoalOz-8)})} onPlus={() => updateWater({dailyGoalOz: Math.min(256, hydration.dailyGoalOz+8)})} />
                <Stepper label="Glass size" value={`${hydration.glassOz} oz`} onMinus={() => updateWater({glassOz: Math.max(1, hydration.glassOz-1)})} onPlus={() => updateWater({glassOz: Math.min(32, hydration.glassOz+1)})} />
                <Stepper label="Remind every" value={`${hydration.intervalHours} hr`} onMinus={() => updateWater({intervalHours: Math.max(1, hydration.intervalHours-1)})} onPlus={() => updateWater({intervalHours: Math.min(4, hydration.intervalHours+1)})} />
                <Stepper label="First reminder" value={fmt12(`${String(hydration.firstHour).padStart(2, '0')}:00`)} onMinus={() => updateWater({firstHour: Math.max(5, hydration.firstHour-1)})} onPlus={() => updateWater({firstHour: Math.min(22, hydration.firstHour+1)})} />
                <Stepper label="Last reminder" value={fmt12(`${String(hydration.lastHour).padStart(2, '0')}:00`)} onMinus={() => updateWater({lastHour: Math.max(5, hydration.lastHour-1)})} onPlus={() => updateWater({lastHour: Math.min(23, hydration.lastHour+1)})} />
                <Text style={s.muted}>Optional local phone notifications; default is OFF. Reminders are suggestions, not a prescribed intake target. Changing reminder times requires saving the schedule again.</Text>
                <Pressable disabled={waterBusy} style={s.primary} onPress={() => void saveWaterReminders(true)}>
                  <Text style={s.primaryText}>{waterBusy ? 'WORKING…' : hydration.reminderOn ? 'UPDATE WATER REMINDERS' : 'TURN ON WATER REMINDERS'}</Text>
                </Pressable>
                <Pressable disabled={waterBusy} style={s.secondary} onPress={() => void saveWaterReminders(false)}>
                  <Text style={s.secondaryText}>TURN REMINDERS OFF</Text>
                </Pressable>
              </View>}
            </Card>

            {intel.meals.length === 0 && (
              <Card>
                <Text style={s.title}>Build your day</Text>
                <Text style={s.muted}>Choose your meals and the exact times you eat them.</Text>
                <Pressable style={s.primary} onPress={() => { setDay(todayDay); setTab('plan'); }}><Text style={s.primaryText}>OPEN MY PLAN</Text></Pressable>
              </Card>
            )}

            {intel.allDone && (
              <Card accent>
                <Text style={s.goldmini}>DONE FOR TODAY</Text>
                <Text style={s.big}>Every meal on today's plan is complete.</Text>
              </Card>
            )}

            {!!intel.blocked && (
              <Card>
                <Text style={s.goldmini}>INGREDIENT CHECK</Text>
                <Text style={s.big}>{intel.blocked}</Text>
                <Pressable style={s.secondary} onPress={() => setTab('shop')}><Text style={s.secondaryText}>OPEN SHOPPING LIST</Text></Pressable>
              </Card>
            )}

            {intel.meals.length > 0 && (
              <>
                <Text style={s.section}>TODAY'S PLAN</Text>
                {intel.meals.map((m) => (
                  <MealCard key={m.id} m={m} done={!!todayLog[m.id]} onOpen={() => setOpenId(m.id)} onToggle={() => void toggleEaten(m.id)} />
                ))}
              </>
            )}
          </>
        )}

        {/* ================= PLAN ================= */}
        {tab === 'plan' && (
          <>
            <Text style={s.section}>MAKE YOUR MENU</Text>
            <Card accent>
              <Text style={s.big}>Meals that fit your day</Text>
              <Text style={s.muted}>Choose a whole week, create one meal, or start with a saved favorite. Everything stays editable.</Text>
              <Pressable style={s.primary} onPress={rebuildWeek} accessibilityRole="button"><Text style={s.primaryText}>MAKE MY 7-DAY MENU</Text></Pressable>
              <View style={{flexDirection:'row',gap:8}}>
                <Pressable style={[s.secondary,{flex:1}]} onPress={addMeal} accessibilityRole="button"><Text style={s.secondaryText}>+ BUILD A MEAL</Text></Pressable>
                <Pressable style={[s.secondary,{flex:1}]} onPress={() => setMealIdeasOpen(v => !v)} accessibilityRole="button"><Text style={s.secondaryText}>BROWSE MEALS</Text></Pressable>
              </View>
              <Text style={s.muted}>Eating style: {STYLE_LABEL[prefs.style]}. Change your preferences under Menu Settings below.</Text>
              <Text style={s.goldmini}>WHAT DO YOU ENJOY?</Text>
              <View style={s.chips}>{PROTEIN_CHOICES.map(name=>{const selected=(prefs.preferredProteins||[]).includes(name);return <Pressable key={name} accessibilityRole="button" accessibilityState={{selected}} style={[s.chip,selected&&s.chipOn]} onPress={()=>edit(p=>{const old=p.preferences.preferredProteins||[];return {...p,preferences:{...p.preferences,preferredProteins:old.includes(name)?old.filter(x=>x!==name):[...old,name]}};})}><Text style={[s.chipText,selected&&s.chipTextOn]}>{name}</Text></Pressable>;})}</View>
              <Text style={s.muted}>Optional preferences guide new menus and swaps. Your saved meals stay as they are until you change them.</Text>
            </Card>

            <Text style={s.section}>7-DAY PLAN</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={s.days}>
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <Pressable key={d} onPress={() => setDay(d)} style={[s.day, d === day && s.dayOn]}>
                    <Text style={[s.dayText, d === day && s.dayTextOn]}>{dayLabel(plan.startDate, d)}</Text>
                    {d === todayDay && <View style={[s.todayDot, d === day && { backgroundColor: '#080808' }]} />}
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            <MealLookAhead key={`${plan.startDate}:${day}`} plan={plan} day={day}
              onSwap={m=>{setSwapMealId(m.id);setSwapMode('quick');setSwapShelf('library');}}
              onBrowse={()=>setMealIdeasOpen(true)}
              onPrep={text=>edit(p=>p.prepTasks.some(t=>!t.done&&t.text.trim().toLowerCase()===text.toLowerCase())?p:{...p,prepTasks:[...p.prepTasks,{id:uid(),text,done:false}]})}/>
            <MealSnapshotShare plan={plan} day={day} kind="menu"/>
            <Card>
              <View style={s.totals}>
                <View><Text style={s.mini}>PROTEIN</Text><Text style={s.total}>{displayGrams(viewProtein)} g</Text></View>
                <View style={{ alignItems: 'flex-end' }}><Text style={s.mini}>CALORIES</Text><Text style={s.total}>{displayCalories(viewCals)}</Text></View>
              </View>
               <Text style={s.muted}>{displayCalories(viewCals)} / {prefs.calorieTarget} planned calories · {viewMeals.some(m => m.nutritionReviewNeeded) ? 'INCLUDES OUTDATED RECIPE ESTIMATES — REVIEW CUSTOM MEALS' : 'estimate'}</Text>
              {viewProtein < prefs.proteinTarget ? (
                <Text style={s.muted}>{displayGrams(prefs.proteinTarget - viewProtein)} g short of your {prefs.proteinTarget} g target. Edit a meal or add one.</Text>
              ) : (
                <Text style={[s.muted, { color: '#78CE8A' }]}>Protein target met.</Text>
              )}
            </Card>

            {viewMeals.length === 0 && <Card><Text style={s.big}>No meals for this day yet</Text><Text style={s.muted}>Choose BUILD A MEAL or BROWSE MEALS above to get started.</Text></Card>}
            {viewMeals.map((m) => (
              <View key={m.id}>
                <MealCard m={m} onOpen={() => setOpenId(m.id)} />
                <View style={{flexDirection:'row',gap:8}}>
                  <Pressable style={[s.secondary,{flex:1}]} onPress={() => { setOpenId(m.id); setIngredientAmountId(null); }} accessibilityRole="button"><Text style={s.secondaryText}>EDIT INGREDIENTS</Text></Pressable>
                  <Pressable style={[s.secondary,{flex:1}]} onPress={() => { setSwapMealId(m.id); setSwapMode('different'); setSwapShelf('ideas'); }} accessibilityRole="button"><Text style={s.secondaryText}>SWAP THIS MEAL</Text></Pressable>
                </View>
              </View>
            ))}
            {mealIdeasOpen && <Card accent>
              <Text style={s.goldmini}>MORE MEALS · PICK ONE TO EDIT</Text>
              <Text style={s.muted}>More ideas beyond the built-in weekly recipe pool. Amounts, nutrition, and prices are rough estimates; check food labels and cooking instructions.</Text>
              {(plan.savedMeals || []).length > 0 && <Text style={s.section}>MY SAVED MEALS</Text>}
              {(plan.savedMeals || []).map(saved => <View key={saved.id} style={s.ingredientCard}>
                <Text style={s.big}>{saved.title}</Text>
                <Text style={s.muted}>Protein {saved.protein} g · {Math.round(saved.protein*4 + saved.carb*4 + saved.fat*9)} cal est.</Text>
                <View style={[s.row, {gap: 12, justifyContent: 'space-between'}]}>
                  <Pressable style={[s.secondary, {flex: 1}]} onPress={() => addSavedMeal(saved)}><Text style={s.secondaryText}>ADD TO THIS DAY</Text></Pressable>
                  <Pressable style={[s.secondary, {paddingHorizontal: 14}]} onPress={() => Alert.alert('Remove saved meal?', saved.title, [
                    {text:'Cancel',style:'cancel'}, {text:'Remove',style:'destructive',onPress:() => edit(p => ({...p,savedMeals:(p.savedMeals || []).filter(x => x.id !== saved.id)}))},
                  ])}><Text style={s.secondaryText}>DELETE</Text></Pressable>
                </View>
              </View>)}
              <Text style={s.section}>RECIPE IDEAS</Text>
              {MEAL_IDEAS.filter(idea => allowedIdea(idea, plan)).map(idea => (
                <View key={idea.title} style={s.ingredientCard}>
                  <Text style={s.big}>{idea.title}</Text>
                  <Text style={s.muted}>{idea.subtitle}</Text>
                  <Pressable style={s.secondary} onPress={() => addRecipeIdea(idea)}><Text style={s.secondaryText}>ADD + CUSTOMIZE</Text></Pressable>
                </View>
              ))}
              <Text style={s.muted}>BUILD MY WEEK still uses the existing smartPlan starter library. These extra ideas are added individually.</Text>
            </Card>}
            {viewMeals.length > 0 && (
              <Pressable style={s.secondary} onPress={copyDayToAll}><Text style={s.secondaryText}>COPY THIS DAY TO ALL DAYS</Text></Pressable>
            )}
            <Pressable style={s.secondary} onPress={() => setMenuSettingsOpen(v => !v)} accessibilityRole="button"><Text style={s.secondaryText}>{menuSettingsOpen ? 'HIDE MENU SETTINGS ↑' : 'MENU SETTINGS & DAILY TARGETS ↓'}</Text></Pressable>
            {menuSettingsOpen && (<>
                         <Text style={s.section}>YOUR EATING STYLE</Text>
             <Card accent>
               <View style={[s.row, { alignItems: 'center', justifyContent: 'space-between' }]}>
                 <View style={{ flex: 1 }}>
                   <Text style={s.goldmini}>PERSONALIZED TO YOU</Text>
                   <Text style={s.big}>{STYLE_LABEL[prefs.style]}</Text>
                   <Text style={s.muted}>{prefs.rules.length ? prefs.rules.map(r => RULE_LABEL[r]).join(' · ') : 'No additional requirements selected'}</Text>
                 </View>
                 <Pressable style={s.editDiet} onPress={() => setDietOpen(v => !v)}><Text style={s.editDietText}>{dietOpen ? 'CLOSE' : 'EDIT MY DIET'}</Text></Pressable>
               </View>
               {dietOpen && <>
                 <Text style={[s.goldmini, { marginTop: 18 }]}>EATING STYLE</Text>
                 <View style={s.chips}>
                   {(Object.keys(STYLE_LABEL) as DietStyle[]).map(k => (
                     <Pressable key={k} onPress={() => setPref({ style: k })} style={[s.chip, prefs.style === k && s.chipOn]}>
                       <Text style={[s.chipText, prefs.style === k && s.chipTextOn]}>{STYLE_LABEL[k]}</Text>
                     </Pressable>
                   ))}
                 </View>
                 <Text style={[s.goldmini, { marginTop: 14 }]}>ADDITIONAL REQUIREMENTS</Text>
                 <View style={s.chips}>
                   {(Object.keys(RULE_LABEL) as DietaryRule[]).map(k => (
                     <Pressable key={k} onPress={() => setPref({ rules: prefs.rules.includes(k) ? prefs.rules.filter(x => x !== k) : [...prefs.rules, k] })} style={[s.chip, prefs.rules.includes(k) && s.chipOn]}>
                       <Text style={[s.chipText, prefs.rules.includes(k) && s.chipTextOn]}>{RULE_LABEL[k]}</Text>
                     </Pressable>
                   ))}
                 </View>
                 <Text style={s.muted}>{RULE_NOTE}</Text>
                 <Text style={s.muted}>Changes to your preferences do not replace existing meals until you choose BUILD MY WEEK.</Text>
               </>}
               <Text style={[s.goldmini, { marginTop: 14 }]}>YOUR DAILY TARGETS</Text>
               <Stepper label="Meals per day" value={String(prefs.mealsPerDay)} onMinus={() => setPref({ mealsPerDay: Math.max(1, prefs.mealsPerDay - 1) })} onPlus={() => setPref({ mealsPerDay: Math.min(6, prefs.mealsPerDay + 1) })} />
               <Stepper label="First meal" value={fmt12(prefs.firstMeal)} onMinus={() => setPref({ firstMeal: stepTime(prefs.firstMeal, -15) })} onPlus={() => setPref({ firstMeal: stepTime(prefs.firstMeal, 15) })} />
               <Stepper label="Last meal" value={fmt12(prefs.lastMeal)} onMinus={() => setPref({ lastMeal: stepTime(prefs.lastMeal, -15) })} onPlus={() => setPref({ lastMeal: stepTime(prefs.lastMeal, 15) })} />
               <Stepper label="Daily protein" value={`${prefs.proteinTarget} g`} onMinus={() => setPref({ proteinTarget: Math.max(40, prefs.proteinTarget - 10) })} onPlus={() => setPref({ proteinTarget: Math.min(400, prefs.proteinTarget + 10) })} />
               <Stepper label="Daily calories" value={`${prefs.calorieTarget} cal`} onMinus={() => setPref({ calorieTarget: Math.max(500, prefs.calorieTarget - 100) })} onPlus={() => setPref({ calorieTarget: Math.min(10000, prefs.calorieTarget + 100) })} />
               <Text style={s.muted}>{availableRecipeCount(prefs)} matching starter recipes. Nutrition values are estimates; generated meals may not meet your daily targets exactly.</Text>
               <Text style={s.muted}>To apply these preferences to a new menu, choose MAKE MY 7-DAY MENU above. That asks before replacing any planned meals.</Text>
             </Card>

            </>)}
          </>
        )}

        {/* ================= SHOP ================= */}
        {tab === 'shop' && (
          <>
            <Card accent>
              <Text style={s.goldmini}>WEEKLY BUDGET</Text>
              <View style={s.budget}>
                <Text style={s.dollar}>$</Text>
                <NumField decimal value={plan.budget} onChange={(v) => edit((p) => ({ ...p, budget: v }))} style={s.budgetInput} />
              </View>
               <Text style={s.muted}>Meal ingredient portion estimates, not a checkout price. Actual package costs may differ. Your edits are reflected in the list below.</Text>
              <View style={s.totals}>
                <View><Text style={s.mini}>ESTIMATED</Text><Text style={s.total}>${intel.total.toFixed(2)}</Text></View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.mini}>{intel.over ? 'OVER' : 'REMAINING'}</Text>
                  <Text style={[s.total, { color: intel.over ? '#FF8F80' : '#78CE8A' }]}>${Math.abs(intel.remaining).toFixed(2)}</Text>
                </View>
              </View>
              {intel.over && <Text style={s.muted}>Over your ingredient estimate budget. Review compatible lower-cost meals below; changes require your approval.</Text>}
            </Card>

            <Text style={s.section}>MAKE MY PLAN MORE AFFORDABLE</Text>
            <Text style={s.muted}>Optional alternatives matched to your selected eating style and ingredient filters. Costs and nutrition are estimates. Verify labels and religious requirements.</Text>
            {affordable.length === 0 && <Card><Text style={s.muted}>No lower-cost compatible starter meals found. You can still edit ingredient costs and portions in a meal.</Text></Card>}
            {affordable.map((x) => (
              <Card key={x.mealId}>
                <Text style={s.goldmini}>{dayLabel(plan.startDate, x.day)} · EST. SAVE ${x.difference.toFixed(2)} PER MEAL</Text>
                <Text style={s.big}>{x.original} → {x.replacement.title}</Text>
                <Text style={s.muted}>${x.oldCost.toFixed(2)} → ${x.newCost.toFixed(2)} · Protein {x.replacement.protein}g · {displayCalories(mealCalories(x.replacement))} cal</Text>
                <Pressable style={s.secondary} onPress={() => Alert.alert('Replace this meal?', `${x.original} → ${x.replacement.title}\nEstimated difference: $${x.difference.toFixed(2)}. Nutrition and ingredients will change. Check dietary labels and preparation requirements.`, [
                  { text: 'Keep current', style: 'cancel' },
                  { text: 'Replace meal', onPress: () => edit(p => ({ ...p, bought: {}, meals: p.meals.map(m => m.id === x.mealId ? x.replacement : m) })) },
                ])}><Text style={s.secondaryText}>REVIEW & REPLACE</Text></Pressable>
              </Card>
            ))}
            <Card>
              <Text style={s.goldmini}>HOME COOKING VS. EATING OUT</Text>
              <Text style={s.big}>What does your usual takeout meal cost?</Text>
              <View style={s.budget}><Text style={s.dollar}>$</Text><NumField decimal value={plan.diningOutCost || 0} onChange={(v) => edit(p => ({ ...p, diningOutCost: v }))} style={s.budgetInput} /></View>
              <Text style={s.muted}>Enter your own typical price. This comparison is not a record of money saved.</Text>
              {plan.diningOutCost ? <Text style={s.save}>A ${plan.diningOutCost.toFixed(2)} takeout meal vs. a ${((plan.meals.reduce((sum, m) => sum + mealCost(m), 0)) / Math.max(1, plan.meals.length)).toFixed(2)} average home meal (ingredient portion estimate).</Text> : null}
            </Card>

            <Card accent>
              <Text style={s.goldmini}>WHAT DO YOU ALREADY HAVE?</Text>
              <Text style={s.big}>Check your kitchen before shopping</Text>
              <Text style={s.muted}>Tap HAVE beside an ingredient only when you have enough for the whole week's recipes. Shopping checkmarks below are separate.</Text>
              <View style={s.totals}>
                <View><Text style={s.mini}>EST. STILL TO BUY</Text><Text style={s.total}>${intel.estimatedToBuy.toFixed(2)}</Text></View>
                <View style={{ alignItems: 'flex-end' }}><Text style={s.mini}>EST. ON HAND</Text><Text style={s.total}>${intel.estimatedAlreadyHave.toFixed(2)}</Text></View>
              </View>
              <Text style={s.muted}>Based on ingredient portion estimates, not package prices or verified savings. For partial quantities, leave HAVE off and adjust your list manually.</Text>
            </Card>
            <Text style={s.section}>GROCERY LIST · {intel.bought}/{intel.listCount}</Text>
            <MealSnapshotShare plan={plan} day={day} kind="grocery"/>
            {list.length === 0 && <Card><Text style={s.muted}>Your list builds itself from the ingredients in your meals.</Text></Card>}
            {categories.map((cat) => (
              <View key={cat}>
                <Text style={s.goldmini}>{cat.toUpperCase()}</Text>
                {list.filter((i) => i.cat === cat).map((x) => (
                  <Card key={x.id}>
                    <View style={s.row}>
                      <Pressable onPress={() => toggleBought(x.id)} style={[s.check, !!plan.bought[x.id] && s.checkOn]}><Text>{plan.bought[x.id] ? '✓' : ''}</Text></Pressable>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={[s.big, !!plan.bought[x.id] && s.struck]}>{x.name}</Text>
                        <Text style={s.muted}>{x.qty ? `${x.qty} · ` : ''}used in {x.uses} meal{x.uses === 1 ? '' : 's'}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 7 }}>
                        <Pressable onPress={() => toggleOnHand(x.id)} style={[s.check, !!plan.onHand?.[x.id] && s.checkOn, { width: 64, height: 30, alignItems: 'center', justifyContent: 'center' }]}>
                          <Text style={{ color: plan.onHand?.[x.id] ? '#101010' : G, fontSize: 11, fontWeight: '800' }}>{plan.onHand?.[x.id] ? 'HAVE ✓' : 'HAVE?'}</Text>
                        </Pressable>
                        <Text style={s.price}>{plan.onHand?.[x.id] ? 'ON HAND' : `$${x.price.toFixed(2)}`}</Text>
                        <Pressable onPress={() => setShopSwapKey(shopSwapKey === x.id ? null : x.id)}><Text style={s.goldmini}>↔ SWAP</Text></Pressable>
                      </View>
                    </View>
                    {shopSwapKey === x.id && <View style={{ marginTop: 12 }}>
                       <Text style={s.muted}>Suggested lower-cost alternatives, or type any replacement from a meal's ingredient editor. Prices are estimates.</Text>
                       <Pressable style={s.secondary} onPress={() => {
                         const matched = plan.meals.find(m => m.ingredients.some(i => i.name.trim().toLowerCase() === x.id));
                         const ingredient = matched?.ingredients.find(i => i.name.trim().toLowerCase() === x.id);
                         if (matched && ingredient) { setShopSwapKey(null); setTab('plan'); setDay(matched.day); setOpenId(matched.id); openReplacement(matched, ingredient); }
                       }}><Text style={s.secondaryText}>TYPE MY OWN REPLACEMENT</Text></Pressable>
                      {plan.meals.flatMap(m => m.ingredients).filter(i => i.name.trim().toLowerCase() === x.id && !!i.alt && i.alt.price < i.price).slice(0, 1).map(i => (
                        <Pressable key={i.id} style={s.secondary} onPress={() => applyIngredientSwap(x.name, i.alt!)}>
                          <Text style={s.secondaryText}>{i.alt!.name} · est. ${i.alt!.price.toFixed(2)} / portion</Text>
                        </Pressable>
                      ))}
                      {!plan.meals.some(m => m.ingredients.some(i => i.name.trim().toLowerCase() === x.id && !!i.alt && i.alt.price < i.price)) && <Text style={s.muted}>No verified recipe-compatible alternative available. Open a meal to edit ingredients manually.</Text>}
                    </View>}
                  </Card>
                ))}
              </View>
            ))}
            {list.length > 0 && (
              <Pressable style={s.secondary} onPress={() => edit((p) => ({ ...p, bought: {} }))}><Text style={s.secondaryText}>START A NEW SHOPPING TRIP</Text></Pressable>
            )}
          </>
        )}

        {/* ================= PREP ================= */}
        {tab === 'prep' && (
          <>
            <Text style={s.section}>MEAL PREP</Text>
            {dietaryPrepNotes(prefs.rules).length > 0 && <Card accent>
              <Text style={s.goldmini}>YOUR PREPARATION REQUIREMENTS</Text>
              {dietaryPrepNotes(prefs.rules).map(note => <Text key={note} style={s.muted}>• {note}</Text>)}
              <Text style={s.muted}>{RULE_NOTE}</Text>
            </Card>}
            <Card>
              <Text style={s.title}>Prep once. Remove decisions all week.</Text>
              {plan.prepTasks.map((t, i) => (
                <View key={t.id} style={[s.row, { marginTop: 12, alignItems: 'center' }]}>
                  <Pressable onPress={() => edit((p) => ({ ...p, prepTasks: p.prepTasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)) }))} style={[s.check, t.done && s.checkOn]}><Text>{t.done ? '✓' : ''}</Text></Pressable>
                  <Text style={[s.prep, { flex: 1, marginTop: 0, marginLeft: 12 }, t.done && s.struck]}>{i + 1}. {t.text}</Text>
                  <Pressable onPress={() => edit((p) => ({ ...p, prepTasks: p.prepTasks.filter((x) => x.id !== t.id) }))} hitSlop={10}><Text style={s.x}>✕</Text></Pressable>
                </View>
              ))}
              <View style={[s.row, { marginTop: 16, alignItems: 'center' }]}>
                <TextInput value={newTask} onChangeText={setNewTask} onSubmitEditing={addTask} placeholder="Add a prep task" placeholderTextColor={M} style={[s.input, { flex: 1 }]} returnKeyType="done" />
                <Pressable onPress={addTask} style={s.addBtn}><Text style={s.addBtnText}>ADD</Text></Pressable>
              </View>
              <Pressable style={s.secondary} onPress={() => edit((p) => ({ ...p, prepTasks: p.prepTasks.map((x) => ({ ...x, done: false })) }))}><Text style={s.secondaryText}>RESET FOR A NEW WEEK</Text></Pressable>
            </Card>

            <Text style={s.section}>PREPARE YOUR MEALS</Text>
             <Text style={s.muted}>Open any meal to replace turkey with bison, add a product, or remove ingredients. Grocery items update automatically. Customized nutrition and cooking instructions are flagged for review.</Text>
            {mealsForDay(plan, todayDay).map(m => <View key={m.id}>
              <MealCard m={m} onOpen={() => setOpenId(m.id)} />
              <Pressable style={s.secondary} onPress={() => { setSwapMealId(m.id); setSwapMode('different'); setSwapShelf('ideas'); }}><Text style={s.secondaryText}>↔ SWAP BEFORE PREP</Text></Pressable>
            </View>)}
            <Text style={s.section}>YOUR SCHEDULE</Text>
            <Card>
              <Text style={s.muted}>Shown on your Today screen so meals fit your day.</Text>
              <Text style={[s.goldmini, { marginTop: 14 }]}>WORKOUT TIME</Text>
              <TextInput value={prefs.workout} onChangeText={(v) => setPref({ workout: v })} placeholder="e.g. 5:30 PM" placeholderTextColor={M} style={s.input} />
              <Text style={[s.goldmini, { marginTop: 14 }]}>WORK HOURS</Text>
              <TextInput value={prefs.work} onChangeText={(v) => setPref({ work: v })} placeholder="e.g. 8 AM – 4 PM" placeholderTextColor={M} style={s.input} />
            </Card>

            <Text style={s.section}>YOUR DIET</Text>
            <Card>
              <Pref a="Style" b={STYLE_LABEL[prefs.style]} />
              <Pref a="Meals per day" b={String(prefs.mealsPerDay)} />
              <Pref a="Eating window" b={`${fmt12(prefs.firstMeal)} – ${fmt12(prefs.lastMeal)}`} />
              <Pref a="Protein target" b={`${prefs.proteinTarget} g / day`} />
              <Pref a="Calorie target" b={`${prefs.calorieTarget} cal / day`} />
            </Card>
          </>
        )}

        {undoPlan && <Pressable style={s.secondary} onPress={() => { const old = undoPlan; setUndoPlan(null); edit(() => old); }}><Text style={s.secondaryText}>↶ UNDO LAST SWAP</Text></Pressable>}
        <Pressable style={s.secondary} onPress={() => { dirtyRef.current = true; void flush(); }} disabled={status === 'saving'}>
          <Text style={[s.secondaryText, status === 'error' && { color: '#FF8F80' }]}>{statusText}</Text>
        </Pressable>
        <Text style={s.disclaimer}>GOAL'D IN organizes the plan you choose and does not override clinician instructions.</Text>
      </ScrollView>

      {/* ================= SHARED MEAL SWAP ================= */}
      {swapMealId && (() => {
        const target = plan.meals.find(m => m.id === swapMealId);
        if (!target) return null;
        const options = mealSwapOptions(plan, target, swapMode);
        return <View style={s.overlay}>
          <Pressable style={{ flex: 1 }} onPress={() => setSwapMealId(null)} />
          <View style={s.sheet}><View style={s.handle} /><ScrollView>
            <Text style={s.goldmini}>SWAP · {target.title}</Text>
            <Text style={s.title}>Find a better fit</Text>
            <View style={s.chips}>{([['cheaper','💰 CHEAPER'], ['nutrition','🥗 NUTRITION'], ['different','🍽 DIFFERENT'], ['quick','QUICK ≤15 MIN']] as [MealSwapMode,string][]).map(([mode,label]) =>
              <Pressable key={mode} style={[s.chip, swapMode === mode && s.chipOn]} onPress={() => {setSwapMode(mode);if(mode==='quick')setSwapShelf('library');}}><Text style={[s.chipText, swapMode === mode && s.chipTextOn]}>{label}</Text></Pressable>
            )}</View>
            <View style={s.chips}>
              {([['ideas','MEAL IDEAS'],['saved','MY SAVED MEALS'],['library','OTHER OPTIONS']] as const).map(([shelf,label]) => (
                <Pressable key={shelf} style={[s.chip,swapShelf===shelf && s.chipOn]} onPress={() => setSwapShelf(shelf)} accessibilityRole="button"><Text style={[s.chipText,swapShelf===shelf && s.chipTextOn]}>{label}</Text></Pressable>
              ))}
            </View>
            <Text style={s.muted}>Tap one replacement to use it for this meal. Options honor basic selected food rules; check actual labels and portions.</Text>
            {swapShelf === 'saved' && (plan.savedMeals || []).some(saved => mealMatchesRules(cloneSavedMeal(saved,target.day,target.time),plan.preferences.rules)) && <>
              <Text style={s.section}>MY SAVED MEALS</Text>
              {(plan.savedMeals || []).filter(saved => mealMatchesRules(cloneSavedMeal(saved,target.day,target.time),plan.preferences.rules)).map(saved => (
                <View key={saved.id} style={s.ingredientCard}>
                  <Text style={s.big}>{saved.title}</Text>
                  <Text style={s.muted}>My recipe · {saved.protein}g protein</Text>
                  <Pressable style={s.secondary} onPress={() => applyMealSwap(target.id,cloneSavedMeal(saved,target.day,target.time))}><Text style={s.secondaryText}>USE THIS MEAL</Text></Pressable>
                </View>
              ))}
            </>}
            {swapShelf === 'saved' && !(plan.savedMeals || []).some(saved => mealMatchesRules(cloneSavedMeal(saved,target.day,target.time),plan.preferences.rules)) && <Text style={s.muted}>No saved meals match these preferences yet. Save a custom meal from its details to reuse it later.</Text>}
            {swapShelf === 'ideas' && <>
            <Text style={s.section}>MEAL IDEAS</Text>
            {MEAL_IDEAS.filter(idea => allowedIdea(idea,plan)).map(idea => (
              <View key={idea.title} style={s.ingredientCard}>
                <Text style={s.big}>{idea.title}</Text>
                <Text style={s.muted}>{idea.subtitle}</Text>
                <Pressable style={s.secondary} onPress={() => applyMealSwap(target.id,buildIdea(idea,target.day,target.time))}><Text style={s.secondaryText}>SWAP TO THIS MEAL</Text></Pressable>
              </View>
            ))}
            </>}
            {swapShelf === 'library' && <>
            <Text style={s.section}>OTHER MATCHING MEALS</Text>
            {!options.length && <Text style={s.muted}>No matching options in this filter. Try another filter or a saved meal.</Text>}
            {options.map((m, i) => <Card key={`${m.title}-${i}`}>
              <Text style={s.big}>{m.title}</Text>
              <Text style={s.muted}>${mealCost(m).toFixed(2)} / meal · {m.protein}g protein · {displayCalories(mealCalories(m))} cal</Text>
              {swapMode==='quick'&&<Text style={s.muted}>{m.subtitle}</Text>}
              <Text style={s.muted}>{m.ingredients.map(x => x.name).join(', ')}</Text>
              <Pressable style={s.secondary} onPress={() => applyMealSwap(target.id, m)}><Text style={s.secondaryText}>USE THIS MEAL</Text></Pressable>
            </Card>)}
            </>}
            <Pressable style={s.secondary} onPress={() => setSwapMealId(null)}><Text style={s.secondaryText}>CANCEL</Text></Pressable>
          </ScrollView></View>
        </View>;
      })()}
      {/* ================= MEAL EDITOR ================= */}
      {current && (
        <View style={s.overlay}>
          <Pressable style={{ flex: 1 }} onPress={closeEditor} />
          <View style={s.sheet}>
            <View style={s.handle} />
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={s.goldmini}>{fmt12(current.time)} · {dayLabel(plan.startDate, current.day)} · MEAL DETAILS</Text>
              <TextInput value={current.title} onChangeText={(v) => updateMeal(current.id, { title: v })} placeholder="Meal name" placeholderTextColor={M} style={s.sheetTitleInput} />
              <TextInput value={current.subtitle} onChangeText={(v) => updateMeal(current.id, { subtitle: v })} placeholder="Short note (optional)" placeholderTextColor={M} style={s.input} />
               {nutritionEntries.some(e => e.source === 'planned' && e.meal_id === current.id && e.log_date === todayKey) &&
                 <Text style={s.muted}>This meal was already logged. Editing the plan will not change your saved nutrition history; remove the log and log again if you ate a different portion.</Text>}

              <Stepper label="Time" value={fmt12(current.time)} onMinus={() => updateMeal(current.id, { time: stepTime(current.time, -15) })} onPlus={() => updateMeal(current.id, { time: stepTime(current.time, 15) })} />

               {(current.nutritionReviewNeeded || current.prepReviewNeeded) && (
                 <View style={s.reviewBox}>
                   <Text style={s.goldmini}>CUSTOMIZED MEAL · REVIEW NEEDED</Text>
                   {current.nutritionReviewNeeded && <Text style={s.muted}>The macros below are the previous recipe estimates until you update them for your chosen ingredients. They are not recalculated from an unverified product name.</Text>}
                   {current.prepReviewNeeded && <Text style={s.muted}>Check the cooking instructions and food-safety requirements for the replacement before preparing.</Text>}
                 </View>
               )}
               <View style={s.macros}>
                 <MacroInput l="PROTEIN g" v={current.protein} onChange={(v) => updateMeal(current.id, { protein: v })} />
                <MacroInput l="CARB g" v={current.carb} onChange={(v) => updateMeal(current.id, { carb: v })} />
                <MacroInput l="FAT g" v={current.fat} onChange={(v) => updateMeal(current.id, { fat: v })} />
              </View>
               <Text style={s.cost}>{displayCalories(mealCalories(current))} CAL · {current.nutritionReviewNeeded ? 'OLD NUTRITION ESTIMATE · REVIEW' : 'ESTIMATE'} · ${mealCost(current).toFixed(2)} EST. PER MEAL</Text>
               {current.nutritionReviewNeeded && <Pressable style={s.secondary} onPress={() => Alert.alert('Confirm nutrition review', 'Confirm only after updating or verifying the protein, carb, and fat values for your customized ingredients.', [
                 {text:'Keep reviewing',style:'cancel'},
                 {text:'I verified these values',onPress:()=>updateMeal(current.id,{nutritionReviewNeeded:false})},
               ])}><Text style={s.secondaryText}>✓ CONFIRM UPDATED NUTRITION</Text></Pressable>}
              {(plan.diningOutCost || 0) > 0 && <Text style={s.muted}>Vs. your usual ${plan.diningOutCost?.toFixed(2)} takeout meal: ${Math.max(0, (plan.diningOutCost || 0) - mealCost(current)).toFixed(2)} potential difference, not confirmed savings.</Text>}

              <Pressable style={s.secondary} onPress={() => { setOpenId(null); setSwapMealId(current.id); setSwapMode('different'); setSwapShelf('ideas'); }}><Text style={s.secondaryText}>↔ SWAP THIS MEAL</Text></Pressable>
               <Pressable style={s.secondary} onPress={() => saveFavorite(current)}>
                 <Text style={s.secondaryText}>☆ SAVE TO MY MEALS</Text>
               </Pressable>
               <Text style={s.section}>INGREDIENTS · MAKE IT YOURS</Text>
               <Text style={s.muted}>Tap a food to edit its amount or swap it. Shopping updates with your changes.</Text>
               {current.ingredients.map((i) => (
                 <View key={i.id} style={s.ingredientCard}>
                   <View style={s.row}>
                     <View style={{flex:1,minWidth:0}}>
                       <Text style={s.ingredientName}>{i.name || 'New ingredient'}</Text>
                       <Text style={s.ingredientAmount}>{i.qty || 'Set amount'} · ~${i.price.toFixed(2)}</Text>
                     </View>
                     <Pressable accessibilityRole="button" accessibilityLabel={`Swap ${i.name}`}
                       style={s.swapButton} onPress={() => openReplacement(current,i)}><Text style={s.ingredientAction}>SWAP</Text></Pressable>
                     <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${i.name}`} hitSlop={10}
                       onPress={() => removeIngredientWithNutrition(current.id,i.id)}><Text style={[s.x,{marginLeft:8,padding:6}]}>✕</Text></Pressable>
                   </View>
                   {hasKnownServings(i as IngredientWithMacro) ? (
                     <View style={s.ingredientAdjustRow}>
                       <Text style={s.ingredientAdjustHint}>AMOUNT</Text>
                       <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${i.name}`} style={s.ingredientStepButton}
                         onPress={() => stepKnownIngredient(current.id,i.id,-1)}><Text style={s.ingredientStepText}>−</Text></Pressable>
                       <Text style={s.ingredientServing}>{i.qty}</Text>
                       <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${i.name}`} style={s.ingredientStepButton}
                         onPress={() => stepKnownIngredient(current.id,i.id,1)}><Text style={s.ingredientStepText}>+</Text></Pressable>
                       <Pressable accessibilityRole="button" onPress={() => setIngredientAmountId(id => id === i.id ? null : i.id)}><Text style={s.ingredientEditAmount}>EDIT</Text></Pressable>
                     </View>
                   ) : (
                     <Pressable accessibilityRole="button" onPress={() => setIngredientAmountId(id => id === i.id ? null : i.id)}
                       style={s.ingredientAdjustRow}><Text style={s.ingredientEditAmount}>✎ EDIT AMOUNT</Text></Pressable>
                   )}
                   {ingredientAmountId === i.id && <View style={[s.row, { marginTop: 9, alignItems: 'center' }]}>
                     <TextInput value={i.qty} onChangeText={v => updateIngredient(current.id, i.id, { qty: v })} placeholder="Amount e.g. 4 oz" placeholderTextColor={M} style={[s.inputSm, { flex: 2 }]} />
                     <NumField decimal value={i.price} onChange={v => updateIngredient(current.id, i.id, { price: v })} style={[s.inputSm, { flex: 1, marginLeft: 6 }]} />
                   </View>}
                   {replacement?.mealId === current.id && replacement.ingredientId === i.id && (
                     <View style={s.replacePanel}>
                       <Text style={s.goldmini}>REPLACE {i.name.toUpperCase()}</Text>
                       <TextInput value={replacement.name} onChangeText={v => setReplacement(r => r ? {...r,name:v} : r)} placeholder="Type replacement, e.g. ground bison" placeholderTextColor={M} style={s.input} />
                       <Text style={s.muted}>Search or pick a common swap:</Text>
                       <View style={s.chips}>{(replacement.name.trim() ? KNOWN_FOODS.filter(food => food.name.toLowerCase().includes(replacement.name.trim().toLowerCase())).slice(0, 6) : KNOWN_FOODS.slice(0, 4)).map(food => (
                         <Pressable key={food.id} style={s.chip} onPress={() => setReplacement(r => r ? {...r,name:food.name,qty:`1 × ${food.unit}`,price:String(food.price)} : r)}><Text style={s.chipText}>{food.name}</Text></Pressable>
                       ))}</View>
                       <View style={[s.row, { gap: 8, marginTop: 8 }]}>
                         <TextInput value={replacement.qty} onChangeText={v => setReplacement(r => r ? {...r,qty:v} : r)} placeholder="Amount (1 lb)" placeholderTextColor={M} style={[s.inputSm,{flex:2}]} />
                         <TextInput value={replacement.price} keyboardType="decimal-pad" onChangeText={v => setReplacement(r => r ? {...r,price:v} : r)} placeholder="Est. $" placeholderTextColor={M} style={[s.inputSm,{flex:1}]} />
                       </View>
                       <Pressable style={s.row} onPress={() => setReplacement(r => r ? {...r,everyMeal:!r.everyMeal} : r)}>
                         <View style={[s.check, replacement.everyMeal && s.checkOn, {marginTop:10}]}><Text>{replacement.everyMeal ? '✓' : ''}</Text></View>
                         <Text style={[s.muted,{flex:1, marginLeft:12, marginTop:13}]}>Replace this ingredient in every planned meal this week</Text>
                       </Pressable>
                       <Pressable style={s.primary} onPress={confirmReplacement}><Text style={s.primaryText}>REVIEW & REPLACE</Text></Pressable>
                       <Pressable style={s.secondary} onPress={() => setReplacement(null)}><Text style={s.secondaryText}>CANCEL</Text></Pressable>
                     </View>
                   )}
                 </View>
               ))}
                <Pressable style={s.primary} onPress={() => {setQuickFoodOpen(v => !v);setAddingIngredient(false);}} accessibilityRole="button"><Text style={s.primaryText}>{quickFoodOpen ? 'CLOSE FOOD SEARCH' : '+ ADD INGREDIENT'}</Text></Pressable>
                {quickFoodOpen && <View style={s.replacePanel}>
                  <Text style={s.goldmini}>SEARCH FOODS & INGREDIENTS</Text>
                  <Text style={s.muted}>Search foods, choose servings, and add. Estimates are editable.</Text>
                  <TextInput value={ingredientSearch} onChangeText={setIngredientSearch} placeholder="Search bacon, egg, bison…" placeholderTextColor={M} style={s.input} />
                  <View style={s.chips}>{visibleFoods.map(food => (
                    <Pressable key={food.id} style={[s.chip, pickedFood.id === food.id && s.chipOn]} onPress={() => {setSelectedFood(food.id); setFoodCount(1);}}>
                      <Text style={[s.chipText, pickedFood.id === food.id && s.chipTextOn]}>{food.name}</Text>
                    </Pressable>
                  ))}</View>
                  {visibleFoods.length === 0 && <Text style={s.muted}>No match? Add it as a custom ingredient below.</Text>}
                  <Stepper label="Servings" value={`${foodCount} × ${pickedFood.unit}`} onMinus={() => setFoodCount(n => Math.max(1, n-1))} onPlus={() => setFoodCount(n => Math.min(24, n+1))} />
                  <Text style={s.muted}>Adds approx. P {n1(pickedFood.protein * foodCount)} g · C {n1(pickedFood.carb * foodCount)} g · F {n1(pickedFood.fat * foodCount)} g · ${ (pickedFood.price * foodCount).toFixed(2)} portion cost</Text>
                  {visibleFoods.length > 0 && <Pressable style={s.primary} onPress={() => {addKnownFood(current.id);setQuickFoodOpen(false);}}><Text style={s.primaryText}>+ ADD {pickedFood.name.toUpperCase()}</Text></Pressable>}
                </View>}

               {quickFoodOpen && (!addingIngredient ? (
                 <Pressable style={s.secondary} onPress={() => {setReplacement(null);setNewIngredientName(ingredientSearch.trim());setAddingIngredient(true);}}><Text style={s.secondaryText}>CAN'T FIND IT? ADD ANY FOOD</Text></Pressable>
               ) : (
                 <View style={s.replacePanel}>
                   <Text style={s.goldmini}>ADD YOUR OWN FOOD · ESTIMATES NEED REVIEW</Text>
                   <TextInput value={newIngredientName} onChangeText={setNewIngredientName} placeholder="Product or ingredient name" placeholderTextColor={M} style={s.input} />
                   <TextInput value={newIngredientQty} onChangeText={setNewIngredientQty} placeholder="Amount, e.g. 2 tbsp or 1 lb" placeholderTextColor={M} style={s.input} />
                   <View style={[s.row,{gap:10,marginTop:6}]}>
                     <TextInput value={newIngredientCategory} onChangeText={setNewIngredientCategory} placeholder="Category" placeholderTextColor={M} style={[s.inputSm,{flex:1}]} />
                     <TextInput value={newIngredientPrice} onChangeText={setNewIngredientPrice} keyboardType="decimal-pad" placeholder="Est. $" placeholderTextColor={M} style={[s.inputSm,{flex:1}]} />
                   </View>
                   <Pressable style={s.primary} onPress={() => addCustomIngredient(current.id)}><Text style={s.primaryText}>ADD TO MEAL & SHOPPING LIST</Text></Pressable>
                   <Pressable style={s.secondary} onPress={() => setAddingIngredient(false)}><Text style={s.secondaryText}>CANCEL</Text></Pressable>
                 </View>
               ))}
              <Text style={s.section}>PREP · ONE STEP PER LINE</Text>
               <TextInput value={current.prep.join('\n')} onChangeText={(v) => updateMeal(current.id, { prep: v.split('\n') })} multiline placeholder="How to make it" placeholderTextColor={M} style={[s.input, { minHeight: 90, textAlignVertical: 'top' }]} />
               {current.prepReviewNeeded && <Pressable style={s.secondary} onPress={() => Alert.alert('Confirm preparation review', 'Confirm only after reviewing the cooking instructions, safe temperatures, and handling needs for your customized ingredients.', [
                 {text:'Keep reviewing',style:'cancel'},
                 {text:'Instructions reviewed',onPress:()=>updateMeal(current.id,{prepReviewNeeded:false})},
               ])}><Text style={s.secondaryText}>✓ CONFIRM PREPARATION REVIEW</Text></Pressable>}

              {current.day === todayDay && (
                <Pressable disabled={nutritionBusy || !nutritionReady} style={s.primary} onPress={() => { void toggleEaten(current.id); closeEditor(); }}>
                  <Text style={s.primaryText}>{todayLog[current.id] ? 'REMOVE FOOD LOG' : 'ATE AS PLANNED ✓'}</Text>
                </Pressable>
              )}
              <Pressable style={s.secondary} onPress={closeEditor}><Text style={s.secondaryText}>DONE</Text></Pressable>
              <Pressable style={{ alignItems: 'center', marginTop: 16 }} onPress={() => deleteMeal(current.id)}><Text style={[s.secondaryText, { color: '#FF8F80' }]}>DELETE MEAL</Text></Pressable>
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
}

/* ---------- small components ---------- */

function Card({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return <View style={[s.card, accent && s.cardAccent]}>{children}</View>;
}
function Ring({ value }: { value: number }) {
  return <View style={s.ring}><Text style={s.ringVal}>{value}%</Text><Text style={s.ringLab}>GOAL'D IN</Text></View>;
}
function Macro({ l, v }: { l: string; v: string }) {
  return <View style={s.macro}><Text style={s.macroVal}>{v}</Text><Text style={s.macroLab}>{l}</Text></View>;
}
function MacroInput({ l, v, onChange }: { l: string; v: number; onChange: (n: number) => void }) {
  return (
    <View style={s.macro}>
      <NumField value={v} onChange={onChange} style={s.macroInput} />
      <Text style={s.macroLab}>{l}</Text>
    </View>
  );
}
function Pref({ a, b }: { a: string; b: string }) {
  return <View style={s.pref}><Text style={s.muted}>{a}</Text><Text style={s.prefVal}>{b}</Text></View>;
}
function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={s.stepRow}>
      <Text style={s.muted}>{label}</Text>
      <View style={s.stepCtl}>
        <Pressable style={s.stepBtn} onPress={onMinus} hitSlop={6}><Text style={s.stepBtnText}>−</Text></Pressable>
        <Text style={s.stepVal}>{value}</Text>
        <Pressable style={s.stepBtn} onPress={onPlus} hitSlop={6}><Text style={s.stepBtnText}>+</Text></Pressable>
      </View>
    </View>
  );
}
function MealCard({ m, done, onOpen, onToggle }: { m: Meal; done?: boolean; onOpen: () => void; onToggle?: () => void }) {
  return (
    <Pressable onPress={onOpen}>
      <Card>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.goldmini}>{fmt12(m.time)}</Text>
            <Text style={[s.big, !!done && s.struck]}>{m.title}</Text>
             <Text style={s.muted}>P {m.protein} · C {m.carb} · F {m.fat} · {displayCalories(mealCalories(m))} cal · ${mealCost(m).toFixed(2)}{m.nutritionReviewNeeded ? ' · OLD ESTIMATES' : ''}</Text>
             {(m.nutritionReviewNeeded || m.prepReviewNeeded) && <Text style={s.warning}>CUSTOMIZED · {m.nutritionReviewNeeded ? 'NUTRITION' : ''}{m.nutritionReviewNeeded && m.prepReviewNeeded ? ' + ' : ''}{m.prepReviewNeeded ? 'PREP' : ''} REVIEW NEEDED</Text>}
          </View>
          {onToggle && (
            <Pressable accessibilityLabel={done ? 'Remove confirmed food log' : 'Ate as planned: log estimated meal nutrition'}
              onPress={onToggle} hitSlop={8} style={{borderColor: G, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 9, justifyContent: 'center'}}>
              <Text style={{color: done ? '#78CE8A' : G, fontSize: 10, fontWeight: '900'}}>{done ? 'LOGGED ✓' : 'ATE ✓'}</Text>
            </Pressable>
          )}
        </View>
      </Card>
    </Pressable>
  );
}
/** Numeric input that keeps what the user typed (so "12." and an empty field work) and reports a number. */
function NumField({ value, onChange, style, decimal = false }: { value: number; onChange: (n: number) => void; style?: any; decimal?: boolean }) {
  const [t, setT] = useState(value ? String(value) : '');
  useEffect(() => {
    if (Number(t) !== value) setT(value ? String(value) : '');
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <TextInput
      value={t}
      keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
      placeholder="0"
      placeholderTextColor={M}
      onChangeText={(v) => {
        const c = v.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, '');
        setT(c);
        onChange(Number(c) || 0);
      }}
      style={style}
    />
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 20, paddingBottom: 60 },
  top: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 0 },
  back: { color: M, fontWeight: '900' },
  brand: { color: G, fontWeight: '900', letterSpacing: 2 },
  kicker: { color: G, fontSize: 11, fontWeight: '900', letterSpacing: 1.4, marginTop: 28 },
  h1: { color: T, fontSize: 30, lineHeight: 36, fontWeight: '900', marginTop: 8, marginBottom: 3 },
  card: { backgroundColor: C, borderWidth: 1, borderColor: '#292929', borderRadius: 22, padding: 18, marginTop: 10 },
  cardAccent: { backgroundColor: '#121009', borderColor: '#705A20' },
  hero: { flexDirection: 'row', alignItems: 'center' },
  ring: { width: 104, height: 104, borderRadius: 52, borderWidth: 9, borderColor: G, alignItems: 'center', justifyContent: 'center' },
  ringVal: { color: T, fontSize: 25, fontWeight: '900' },
  ringLab: { color: G, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  goldmini: { color: G, fontSize: 10, fontWeight: '900', letterSpacing: 1.1 },
  title: { color: T, fontSize: 23, fontWeight: '900', marginTop: 5 },
  big: { color: T, fontSize: 16, fontWeight: '900', marginTop: 4 },
  muted: { color: M, fontSize: 13, lineHeight: 19, marginTop: 4 },
  macros: { flexDirection: 'row', gap: 8, marginTop: 14 },
  macro: { flex: 1, backgroundColor: '#1D1D1D', borderRadius: 13, padding: 10, alignItems: 'center' },
  macroVal: { color: T, fontSize: 11, fontWeight: '900', textAlign: 'center' },
  macroInput: { color: T, fontSize: 16, fontWeight: '900', textAlign: 'center', minWidth: 50, padding: 0 },
  macroLab: { color: M, fontSize: 8, fontWeight: '900', marginTop: 4 },
  cost: { color: G, fontWeight: '900', marginTop: 14 },
  primary: { backgroundColor: G, borderRadius: 15, paddingVertical: 14, alignItems: 'center', marginTop: 15 },
  primaryText: { color: '#080808', fontWeight: '900', fontSize: 11, letterSpacing: 1 },
  secondary: { borderWidth: 1, borderColor: '#4B4122', borderRadius: 15, paddingVertical: 13, alignItems: 'center', marginTop: 13 },
  secondaryText: { color: G, fontWeight: '900', fontSize: 10, letterSpacing: 1 },
  section: { color: T, fontSize: 14, fontWeight: '900', letterSpacing: 1, marginTop: 24, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  check: { width: 31, height: 31, borderRadius: 10, borderWidth: 1, borderColor: '#555', alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: '#78CE8A', borderColor: '#78CE8A' },
  struck: { textDecorationLine: 'line-through', opacity: 0.55 },
  days: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  day: { width: 54, height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#333', alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: G, borderColor: G },
  dayText: { color: M, fontWeight: '900', fontSize: 12 },
  dayTextOn: { color: '#080808' },
  todayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: G, marginTop: 4 },
  waterTrack: { marginTop: 14, backgroundColor: '#302A1B', height: 7, borderRadius: 5, overflow: 'hidden' },
  waterFill: { backgroundColor: G, height: '100%', borderRadius: 5 },
  budget: { flexDirection: 'row', alignItems: 'center' },
  dollar: { color: G, fontSize: 28, fontWeight: '900' },
  budgetInput: { flex: 1, color: T, fontSize: 29, fontWeight: '900', borderBottomWidth: 1, borderBottomColor: '#4B4122' },
  totals: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  mini: { color: M, fontSize: 9, fontWeight: '900' },
  total: { color: G, fontSize: 25, fontWeight: '900', marginTop: 3 },
  save: { color: '#78CE8A', fontWeight: '900', marginTop: 8 },
  price: { color: G, fontWeight: '900' },
  prep: { color: T, fontSize: 14, lineHeight: 22, marginTop: 10 },
  pref: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#252525' },
  prefVal: { color: T, fontSize: 12, fontWeight: '800', maxWidth: '62%', textAlign: 'right' },
  nav: { flexDirection: 'row', backgroundColor: '#111', borderRadius: 16, borderWidth: 1, borderColor: '#343025', padding: 5 },
  navTop: { marginTop: 20, marginBottom: 14 },
  navSelected: { backgroundColor: '#352C14', borderRadius: 11 },
  editDiet: { borderColor: G, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 12, marginLeft: 8 },
  editDietText: { color: G, fontWeight: '900', fontSize: 9 },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 13 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#444', marginBottom: 5 },
  dotOn: { backgroundColor: G },
  navText: { color: M, fontSize: 11, fontWeight: '900' },
  navOn: { color: G },
  disclaimer: { color: '#666', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 14 },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.72)' },
  sheet: { backgroundColor: '#111', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: '#333', padding: 22, paddingBottom: 34, maxHeight: '88%' },
  handle: { width: 48, height: 5, borderRadius: 3, backgroundColor: '#444', alignSelf: 'center', marginBottom: 18 },
  sheetTitleInput: { color: T, fontSize: 24, fontWeight: '900', marginTop: 5, marginBottom: 8, padding: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 6 },
  chip: { borderWidth: 1, borderColor: '#4B4122', borderRadius: 14, paddingVertical: 9, paddingHorizontal: 12 },
  chipOn: { backgroundColor: G, borderColor: G },
  chipText: { color: G, fontSize: 11, fontWeight: '900' },
  chipTextOn: { color: '#080808' },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  stepCtl: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: { width: 34, height: 34, borderRadius: 11, borderWidth: 1, borderColor: '#4B4122', alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { color: G, fontSize: 18, fontWeight: '900' },
  stepVal: { color: T, fontWeight: '900', fontSize: 13, minWidth: 82, textAlign: 'center' },
  input: { color: T, fontSize: 14, borderBottomWidth: 1, borderBottomColor: '#333', paddingVertical: 8, marginTop: 4 },
  inputSm: { color: T, fontSize: 13, backgroundColor: '#1D1D1D', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
   ingredientName: {fontSize:14,fontWeight:'900',color:T},
   ingredientAmount: {fontSize:12,color:'#C4B9A4',marginTop:4},
   ingredientAction: {fontSize:11,fontWeight:'900',color:'#F2CE82'},
   ingredientAdjustRow: {flexDirection:'row',alignItems:'center',gap:7,marginTop:9,minHeight:34},
   ingredientAdjustHint: {color:'#AE9D7B',fontSize:10,fontWeight:'900',marginRight:2},
   ingredientStepButton: {width:34,height:34,borderWidth:1,borderColor:'#7D622F',borderRadius:10,alignItems:'center',justifyContent:'center'},
   ingredientStepText: {fontSize:18,fontWeight:'900',color:G},
   ingredientServing: {color:'#FFF2D6',fontSize:12,fontWeight:'800',minWidth:65,textAlign:'center'},
   ingredientEditAmount: {color:'#E6BE6D',fontSize:11,fontWeight:'900',paddingHorizontal:8,paddingVertical:8},
   ingBox: { marginBottom: 10 },
   ingredientCard: { backgroundColor: '#171511', borderColor: '#504225', borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 10 },
   swapButton: { borderWidth: 1, borderColor: '#6D5427', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 9, alignSelf: 'center' },
   replacePanel: { backgroundColor: '#221D13', borderColor: '#977333', borderWidth: 1, borderRadius: 14, padding: 13, marginTop: 12, marginBottom: 8 },
   reviewBox: { backgroundColor: '#282012', borderColor: '#C49242', borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 14 },
   warning: { color: '#FFD37B', fontSize: 10, fontWeight: '800', marginTop: 6 },
  x: { color: M, fontSize: 14, fontWeight: '900' },
  addBtn: { marginLeft: 10, backgroundColor: G, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  addBtnText: { color: '#080808', fontWeight: '900', fontSize: 10, letterSpacing: 1 },
});
