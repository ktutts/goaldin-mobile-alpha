/** GOAL'D IN — small, deterministic food quantity estimator.
 *  This is NOT an AI nutrition lookup. It uses only foods listed by the app,
 *  and returns null when any part of the description is not understood.
 *  Never treat an unmatched food as zero calories. */
export type CatalogServing = {
  id: string;
  name: string;
  unit: string;
  protein: number;
  carb: number;
  fat: number;
};
export type FoodQuantity = { food: CatalogServing; servings: number };
export type FoodEstimate = {
  items: FoodQuantity[];
  protein: number;
  carbs: number;
  fat: number;
  calories: number;
};

const rounded = (n: number) => Math.round(n * 10) / 10;
const word = (n: string) => n.toLowerCase().trim().replace(/[.,]/g, '').replace(/\s+/g, ' ');
const singular = (s: string) => s.toLowerCase().replace(/halves$/, 'half').replace(/ies$/, 'y').replace(/s$/, '');

const FOOD_ALIASES: Record<string, string[]> = {
  egg: ['large eggs', 'large egg', 'eggs', 'egg'],
  bacon: ['bacon strips', 'bacon strip', 'bacon slices', 'bacon slice', 'bacon'],
  prosciutto: ['prosciutto slices', 'prosciutto slice', 'prosciutto'],
  proteinbar: ['protein bars', 'protein bar'],
  cheeseburger: ['cheeseburgers', 'cheeseburger'],
  fries: ['french fries', 'fries'],
  coffee: ['black coffee'],
};

export function catalogServingCount(amount: string, unit: string): number | null {
  const match = amount.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(?:×|x)?\s*(.+)$/);
  if (!match) return null;
  const count = Number(match[1]);
  const statedUnit = match[2].replace(/^(?:pieces? of|slices? of|strips? of)\s+/, '').trim();
  if (!Number.isFinite(count) || count <= 0 || count > 24) return null;
  const bare = word(unit);
  // Fixed-portion units such as '1 oz' and '3/4 cup' are not interchangeable
  // with an arbitrary amount in another unit.
  if (/^\d/.test(bare)) {
    if (word(statedUnit) !== bare) return null;
  } else if (singular(statedUnit) !== singular(bare)) return null;
  return count;
}

function findAliasCatalog(id: string, foods: CatalogServing[]): CatalogServing | undefined {
  return foods.find(f => f.id === id);
}

/** Parse a complete user description, with NO partially guessed macro totals. */
export function estimateFoodDescription(input: string, foods: CatalogServing[]): FoodEstimate | null {
  const raw = input.trim();
  if (!raw) return null;
  let items: FoodQuantity[] = [];
  // The catalog's own pick format must stay editable: Egg, large · 3 eggs.
  const picked = raw.match(/^(.+?)\s*[·•]\s*(\d+(?:\.\d+)?)\s+(.+)$/);
  if (picked) {
    const food = foods.find(f => word(f.name) === word(picked[1]));
    if (!food) return null;
    const count = catalogServingCount(`${picked[2]} ${picked[3]}`, food.unit);
    if (count === null) return null;
    items = [{ food, servings: count }];
  } else {
    let remainder = raw.toLowerCase()
      .replace(/\bfor (?:breakfast|lunch|dinner|a snack)\b/g, ' ')
      .replace(/^\s*(?:i (?:had|ate)|we (?:had|ate)|today i (?:had|ate))\s+/, '')
      .replace(/[.!?]+$/g, '').trim();
    const aliases = foods.flatMap(food => {
      const variants = FOOD_ALIASES[food.id] ?? [];
      return [...variants, food.name.toLowerCase()].map(alias => ({ alias, food }));
    }).sort((a, b) => b.alias.length - a.alias.length);

    // Consume each ingredient in sequence, even without commas: "3 eggs 2 pieces of prosciutto".
    for (let iteration = 0; iteration < 16; iteration++) {
      remainder = remainder.replace(/^\s*(?:,|;|\+|&|\band\b|\bwith\b)\s*/i, '').trim();
      if (!remainder) break;
      let count = 1;
      const quantity = remainder.match(/^(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six)\s+/);
      if (quantity) {
        const words: Record<string,number> = {a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6};
        count = words[quantity[1]] ?? Number(quantity[1]);
        remainder = remainder.slice(quantity[0].length);
      }
      if (!Number.isFinite(count) || count <= 0 || count > 24) return null;
      remainder = remainder.replace(/^(?:pieces? of|slices? of|strips? of|servings? of|medium)\s+/, '');
      const match = aliases.find(({alias}) => remainder.startsWith(alias) &&
        (remainder.length === alias.length || !/[a-z]/.test(remainder.charAt(alias.length))));
      if (!match) return null;
      items.push({ food: match.food, servings: count });
      remainder = remainder.slice(match.alias.length).trim();
    }
    if (remainder || !items.length) return null;
  }
  const protein = rounded(items.reduce((sum, i) => sum + i.food.protein * i.servings, 0));
  const carbs = rounded(items.reduce((sum, i) => sum + i.food.carb * i.servings, 0));
  const fat = rounded(items.reduce((sum, i) => sum + i.food.fat * i.servings, 0));
  return { items, protein, carbs, fat, calories: Math.round(protein * 4 + carbs * 4 + fat * 9) };
}
