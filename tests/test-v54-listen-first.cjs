const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
process.chdir(path.resolve(__dirname,'..'));
const files=['app/today.tsx','lib/freeDailyReport.ts','supabase/functions/shared/checkin-conversation.ts','supabase/functions/shared/workout-guidance.ts','supabase/functions/goal-coach/index.ts'];
function compile(f){const r=ts.transpileModule(fs.readFileSync(f,'utf8'),{fileName:f,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});assert.equal(r.diagnostics.filter(d=>d.category===1).length,0,f);return r.outputText;}
for(const f of files)compile(f);
const calls=[],cache=new Map();let handler;
const deno={env:{get:k=>['SUPABASE_URL','SUPABASE_ANON_KEY'].includes(k)?'mock':undefined},serve:fn=>handler=fn};
const router={chooseModelRole:k=>k,dispatchAIRequest:async(role,system,user)=>{if(system.includes('independent safety classifier'))return {decision:'allow'};calls.push({system,body:JSON.parse(user)});return {reply:'Mock reply for transport testing only.',suggestion:'',draftSteps:[],action:{type:'NONE'}};}};
function load(f){f=path.resolve(f);if(cache.has(f))return cache.get(f).exports;const m={exports:{}};cache.set(f,m);new Function('module','exports','require','Deno',compile(f))(m,m.exports,id=>{if(id.startsWith('jsr:'))return {};if(id==='https://esm.sh/@supabase/supabase-js@2')return {createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'mock-user'}},error:null})}})};if(id.endsWith('/router.ts'))return router;if(id.startsWith('.'))return load(path.resolve(path.dirname(f),id));throw Error(id);},deno);return m.exports;}
const {composeDailyCoachNote,freeReportCoachContext,emptyFreeDailyReport}=load(files[1]);
const {checkinConversation,writtenCheckinUpdate}=load(files[2]);const {workoutContextForRequest}=load(files[3]);
const reflection="Got a Grok bot to help Goal'D In";const report={sleep:'okay',recovery:'worn',recoveryScore:''};
const context=freeReportCoachContext(report);assert(context.includes('worn down')&&!context.includes('sore'));
const note=composeDailyCoachNote(reflection,report,'evening');assert(note.includes(reflection));assert(!note.includes('recovery tonight'));
const base={mode:'checkin-coach',moment:'evening',reportedNote:reflection,note,dailyReportContext:context,activeGoals:[{id:'run',title:'Improve my 5K',move:'Run 5K'}]};
assert.equal(checkinConversation(base).latestUserMessage,reflection);assert.equal(checkinConversation(base).supportingContext.dailyReport,context);
assert(!workoutContextForRequest({...base,note:note+'\nStrength workout'}));assert(workoutContextForRequest({...base,followUp:'Can I do a strength workout?'}));
assert.equal(checkinConversation({...base,followUp:'I want to rest',wearableContext:'selected readings'}).supportingContext.selectedWearableReadings,'');
const oldNote=reflection+"\nToday's optional daily report: Sleep (self-reported): okay; Physical recovery (self-reported): sore or worn down.\nRespond to my actual update. If relevant, suggest practical support for recovery tonight or tomorrow.";
const legacy={mode:'checkin-coach',moment:'evening',reportedNote:reflection,note:oldNote};assert.equal(checkinConversation(legacy).latestUserMessage,reflection);assert(!checkinConversation(legacy).supportingContext.dailyReport.includes('sore'));
assert.equal(writtenCheckinUpdate({note:oldNote}),reflection);assert.equal(writtenCheckinUpdate({note:'I want a workout'}),'I want a workout');assert.equal(writtenCheckinUpdate({note:'I want a workout',reportedNote:''}),'');
const blank={...base,reportedNote:'',note:composeDailyCoachNote('',emptyFreeDailyReport(),'evening'),dailyReportContext:''};assert.equal(checkinConversation(blank).latestUserMessage,'');
const today=fs.readFileSync(files[0],'utf8');assert(today.includes('dailyReportContext: freeReportCoachContext(freeDailyReport)'));assert(today.includes("text: writtenUpdate || 'Check-in without a written update'"));assert(today.includes('{directWorkout ? <Pressable'));
load(files[4]);
async function request(body,auth=true){return handler(new Request('http://localhost/mock',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer mock-token'}:{})},body:JSON.stringify(body)}));}
(async()=>{let result=await request(base);assert.equal(result.status,200);assert.equal((await result.json()).action.type,'NONE');let last=calls.at(-1);assert.equal(last.body.latestUserMessage,reflection);assert.equal(last.body.supportingContext.dailyReport,context);assert.equal(last.body.activeGoals.length,0);assert(!('note' in last.body));assert(last.system.includes('PRIMARY CONVERSATION RULE'));assert(!last.system.includes('SERVER-OWNED WORKOUT KNOWLEDGE'));
for(const moment of ['morning','midday','evening']){result=await request({...base,moment});assert.equal(result.status,200);assert.equal(calls.at(-1).body.latestUserMessage,reflection);}
result=await request({...base,followUp:'I want to rest',history:[{role:'coach',text:'Consider running'}],wearableContext:'selected reading'});assert.equal(result.status,200);last=calls.at(-1);assert.equal(last.body.latestUserMessage,'I want to rest');assert.equal(last.body.earlierWrittenUpdate,reflection);assert.equal(last.body.supportingContext.selectedWearableReadings,'');
result=await request({...base,followUp:'Can I do a strength workout?'});assert.equal(result.status,200);assert(calls.at(-1).system.includes('SERVER-OWNED WORKOUT KNOWLEDGE'));
result=await request(legacy);assert.equal(result.status,200);assert.equal(calls.at(-1).body.latestUserMessage,reflection);assert(!calls.at(-1).body.supportingContext.dailyReport.includes('sore'));
result=await request(blank);assert.equal(result.status,200);assert.equal(calls.at(-1).body.hasWrittenMessage,false);
const n=calls.length;result=await request(base,false);assert.equal(result.status,401);assert.equal(calls.length,n);
console.log('V54 PASS: actual Edge handler with mocked AI and auth; primary message preserved, report separated, legacy client, three check-ins, follow-up priority, no forced fitness context, optional action, syntax. Live AI quality not tested.');})().catch(e=>{console.error(e);process.exitCode=1;});
