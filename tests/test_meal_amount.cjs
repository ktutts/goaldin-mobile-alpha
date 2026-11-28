const assert=require('node:assert/strict');const ts=require('typescript');const fs=require('fs');const vm=require('vm');
const file=fs.readFileSync(__dirname+'/../lib/foodQuantity.ts','utf8');const helperModule={exports:{}};vm.runInNewContext(ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:helperModule,exports:helperModule.exports});
let plan={meals:[{id:'m',ingredients:[{id:'i',name:'Egg, large',qty:'1 × egg',price:0.34,knownMacro:{protein:6.3,carb:0.4,fat:4.8}}],protein:6.3,carb:0.4,fat:4.8,nutritionReviewNeeded:false}],onHand:{},bought:{}};
const food={id:'egg',name:'Egg, large',unit:'egg',protein:6.3,carb:0.4,fat:4.8};
const screen=fs.readFileSync(__dirname+'/../app/nutrition-plan-v2.tsx','utf8');
const start=screen.indexOf('  const updateIngredient =');const end=screen.indexOf('\n  function addCustomIngredient(',start);
assert(start>-1 && end>start);
const code=screen.slice(start,end)+'\nglobalThis._updateIngredient = updateIngredient;';
const context={KNOWN_FOODS:[food],catalogServingCount:helperModule.exports.catalogServingCount,
 n1:n=>Math.round(n*10)/10,
 makeIngredient:(f,c)=>({id:'x',qty:`${c} × ${f.unit}`,knownMacro:{protein:Math.round(f.protein*c*10)/10,carb:Math.round(f.carb*c*10)/10,fat:Math.round(f.fat*c*10)/10}}),
 reconcileIngredientFlags:(p,meals)=>({...p,meals}),edit:(fn)=>{plan=fn(plan)},globalThis:null};
context.globalThis=context;
vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,context);
const update=context._updateIngredient;
function verify(p,c,f,qty){const m=plan.meals[0];assert.equal(m.protein,p);assert.equal(m.carb,c);assert.equal(m.fat,f);assert.equal(m.ingredients[0].qty,qty);}
update('m','i',{qty:'3 × egg'});verify(18.9,1.2,14.4,'3 × egg');
update('m','i',{qty:'1 × egg'});verify(6.3,0.4,4.8,'1 × egg');
update('m','i',{qty:'3'});assert.equal(plan.meals[0].nutritionReviewNeeded,true); // partially typed, do not erase baseline
update('m','i',{qty:'3 eggs'});verify(18.9,1.2,14.4,'3 × egg');assert.equal(plan.meals[0].nutritionReviewNeeded,false);
update('m','i',{qty:'1 egg'});verify(6.3,0.4,4.8,'1 × egg');
console.log('PASS: planned-meal ingredient serving amount 1→3→1 and partial-text round trip.');
