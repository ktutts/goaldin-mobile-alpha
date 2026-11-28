const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript');const root=path.resolve(__dirname,'..');
const policyFile=fs.readFileSync(path.join(root,'supabase/functions/resource-finder/policy.ts'),'utf8');
const edgeFile=fs.readFileSync(path.join(root,'supabase/functions/resource-finder/index.ts'),'utf8');
const toJs=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function runJS(js,requireFn,ctx={}){const mod={exports:{}};vm.runInNewContext(js,{module:mod,exports:mod.exports,require:requireFn,URL,Response,Request,AbortSignal,Date,Math,Set,Map,...ctx});return mod.exports;}
const policy=runJS(toJs(policyFile),()=>{});
let captured=null,searchCount=0,api='api-key',budgetAllowed=true,budgetCalls=0;let handler;
const Deno={env:{get:key=>({SUPABASE_URL:'https://test.supabase.co',SUPABASE_ANON_KEY:'anon',TAVILY_API_KEY:api,SUPABASE_SERVICE_ROLE_KEY:'service-key'})[key]},serve:fn=>{handler=fn}};
const db={rpc:async (name,args)=>{assert.equal(name,'claim_resource_lookup');assert.equal(args.p_user_id,'user-one');budgetCalls++;return {data:budgetAllowed,error:null}},auth:{getUser:async token=>({data:{user:token==='valid'?{id:'user-one'}:null},error:null})},from:table=>{
 assert.equal(table,'goals');return {select(){return this},eq(col,val){if(col==='user_id')assert.equal(val,'user-one');return this},maybeSingle:async()=>({data:{id:'goal-one'},error:null})};
}};
const createClient=()=>db;
const fetch=async (url,init)=>{
 searchCount++;captured={url,init};
 return new Response(JSON.stringify({results:[
 {title:'Beginner Color Wheel Lesson',url:'https://www.adobe.com/color',content:'Useful color relationships'},
 {title:'Bad destination',url:'javascript:alert(1)',content:'unsafe'},
 ]}),{status:200,headers:{'Content-Type':'application/json'}});
};
runJS(toJs(edgeFile),name=>{
 if(name==='jsr:@supabase/functions-js/edge-runtime.d.ts')return {};
 if(name==='https://esm.sh/@supabase/supabase-js@2')return {createClient};
 if(name==='./policy.ts')return policy;
 throw new Error(`unexpected import ${name}`);
},{Deno,fetch});
async function call(obj,token='valid'){
 return handler(new Request('https://local.test',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(obj)}));
}
(async()=>{
 const body={theme:'color',kind:'knowledge',query:'interactive color wheel theory beginner',goalId:'12345678-1234-1234-1234-123456789012'};
 let res=await call(body,'invalid');assert.equal(res.status,401);
 res=await call({...body,query:'john@example.com task'});assert.equal(res.status,400);
 res=await call({...body,theme:'personal'});assert.equal(res.status,403);
 res=await call(body);assert.equal(res.status,200);
 let data=await res.json();assert.equal(data.status,'live');assert.equal(data.results.length,1);
 assert.equal(searchCount,1);assert.equal(budgetCalls,1,'durable search budget claimed once for a new query');
 assert.equal(captured.url,'https://api.tavily.com/search');
 assert.equal(captured.init.headers.Authorization,'Bearer api-key');
 const sent=JSON.parse(captured.init.body);
 assert.equal(sent.query,body.query);assert.equal(sent.search_depth,'basic');
 assert.equal(sent.include_answer,false);assert.equal(sent.include_raw_content,false);
 assert.ok(!captured.init.body.includes('user-one'));
 res=await call(body);assert.equal(res.status,200);assert.equal(searchCount,1,'cached lookup avoids second search cost');
 budgetAllowed=false;res=await call({...body,query:'color harmony different lesson'});assert.equal(res.status,429);assert.equal(searchCount,1,'no external API request after quota denial');
 api='';res=await call({...body,query:'color harmony interactive tool'});
 data=await res.json();assert.equal(data.status,'not-configured');assert.equal(searchCount,1);
 console.log('V26 durable-budget aware resource-finder auth, opt-in, safe query, Tavily contract, web URL validation, cache and no-key behavior PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
