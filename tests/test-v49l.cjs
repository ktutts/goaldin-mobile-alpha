const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const file=path.join(root,'lib','mealLookAhead.ts');
const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});
assert.equal(js.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
const mod={exports:{}};new Function('exports','module',js.outputText)(mod.exports,mod);
const {compareMealWindow,grocerySnapshot,mealDaySnapshot}=mod.exports;
assert.equal(compareMealWindow(15,60),'conflict');assert.equal(compareMealWindow(30,30),'fits');assert.equal(compareMealWindow(null,30),'unknown');assert.equal(compareMealWindow(30,0),'unknown');assert.equal(compareMealWindow(-1,20),'unknown');assert.equal(compareMealWindow(30,NaN),'unknown');
const ingredient=(name,qty,cat='Produce')=>({name,qty,cat});
const plan={bought:{milk:true},onHand:{salt:true},meals:[{id:'1',day:1,time:'18:00',title:'Soup',protein:55,ingredients:[ingredient('Onion','1 cup'),ingredient('Milk','1 cup','Dairy'),ingredient('Salt','1 tsp','Pantry')]},{id:'2',day:2,time:'17:00',title:'Tacos',ingredients:[ingredient('onion','1 cup'),ingredient('onion','1/2 cup'),ingredient('Beef','1 lb','Meat')]},{id:'3',day:1,time:'08:00',title:'Eggs',ingredients:[]}]};
const snapshot=grocerySnapshot(plan);assert.match(snapshot,/2 × \(1 cup\) \+ 1\/2 cup/);assert.match(snapshot,/Beef/);assert.doesNotMatch(snapshot,/Milk|Salt|Soup|protein/);assert.equal(grocerySnapshot({meals:[],bought:{}}),'');
const day=mealDaySnapshot(plan.meals,1,'MON');assert.match(day,/08:00 — Eggs[\s\S]+18:00 — Soup/);assert.doesNotMatch(day,/Tacos|protein|Onion/);assert.equal(mealDaySnapshot(plan.meals,7,'SUN'),'');
for(const f of ['app/nutrition-plan-v2.tsx','components/MealLookAhead.tsx']){const result=ts.transpileModule(fs.readFileSync(path.join(root,f),'utf8'),{fileName:f,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});assert.equal(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,f);}
const app=fs.readFileSync(path.join(root,'app/nutrition-plan-v2.tsx'),'utf8');assert.match(app,/<MealLookAhead key=/);assert.match(app,/kind="grocery"/);assert.match(app,/kind="menu"/);assert.match(app,/ACTUALLY LOGGED macros/);
console.log('V49L helper assertions and TSX syntax checks passed. Device UI and full project typecheck remain required.');
