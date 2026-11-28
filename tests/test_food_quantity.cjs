const assert = require('node:assert/strict');
const fs=require('fs'); const ts=require('typescript'); const vm=require('vm');
const content=fs.readFileSync(__dirname+'/../lib/foodQuantity.ts','utf8');
const js=ts.transpileModule(content,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const m={exports:{}};vm.runInNewContext(js,{module:m,exports:m.exports,require});
const {estimateFoodDescription:estimate,catalogServingCount:count}=m.exports;
const foods=[
{id:'egg',name:'Egg, large',unit:'egg',protein:6.3,carb:0.4,fat:4.8},
{id:'bacon',name:'Bacon, cooked',unit:'slice',protein:3,carb:0,fat:3.3},
{id:'prosciutto',name:'Prosciutto',unit:'slice',protein:3,carb:0,fat:1},
{id:'proteinbar',name:'Protein bar, generic',unit:'bar',protein:20,carb:23,fat:8},
{id:'cheeseburger',name:'Cheeseburger, generic',unit:'burger',protein:20,carb:32,fat:17},
{id:'fries',name:'French fries, generic medium',unit:'portion',protein:4,carb:44,fat:17},
{id:'coffee',name:'Black coffee',unit:'cup',protein:0,carb:0,fat:0},
];
function check(title,p,c,f,items){const got=estimate(title,foods);assert(got,title+' did not parse'); assert.deepEqual([got.protein,got.carbs,got.fat,got.items.length],[p,c,f,items],title); return got;}
check('Egg, large · 1 egg',6.3,0.4,4.8,1);
check('Egg, large · 3 eggs',18.9,1.2,14.4,1);
check('3 eggs',18.9,1.2,14.4,1);
check('3 eggs 2 pieces of prosciutto',24.9,1.2,16.4,2);
check('I had 3 eggs and 2 slices of prosciutto for breakfast',24.9,1.2,16.4,2);
check('a protein bar for lunch',20,23,8,1);
check('a cheeseburger and fries for dinner',24,76,34,2);
check('Bacon, cooked · 2 slices',6,0,6.6,1);
check('Black coffee',0,0,0,1);
assert.equal(estimate('3 eggs, 2 pieces of prosciutto and mystery item',foods),null);
assert.equal(estimate('a protein bar and a surprise smoothie',foods),null);
assert.equal(estimate('3 egg whites',foods),null);
assert.equal(estimate('Egg, large · 0 egg',foods),null);
assert.equal(count('1 × slice','slice'),1);
assert.equal(count('3 slices','slice'),3);
assert.equal(count('1 × egg','egg'),1);
assert.equal(count('3 eggs','egg'),3);
assert.equal(count('3 tbsp','egg'),null);
// Critical round trip: editing to three and back to one restores original values.
const before=estimate('Egg, large · 1 egg',foods), changed=estimate('Egg, large · 3 eggs',foods), restored=estimate('Egg, large · 1 egg',foods);
assert.deepEqual([before.protein,changed.protein,restored.protein],[6.3,18.9,6.3]);
console.log('PASS: 18 parsing/amount cases, including real meals and 1→3→1 serving regression.');
