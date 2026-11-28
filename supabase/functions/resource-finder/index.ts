import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isTheme, isKind, validSearchTerms, sanitizeWebResults } from './policy.ts';

/** V26: user-initiated retrieval. A durable, database-backed quota must succeed
 * BEFORE calling the external provider; this prevents cross-instance overages.
 * INTERNAL TESTING: production abuse controls/provider contracts still require review. */
const commonHeaders={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:commonHeaders});
const recent=new Map<string,number[]>();
const memo=new Map<string,{time:number;value:unknown}>();
function recentAllowance(uid:string):boolean {
 const now=Date.now();
 if(recent.size>1500)recent.clear();
 const old=(recent.get(uid)||[]).filter(t=>now-t<3600_000);
 if(old.length>=12||old.filter(t=>now-t<60_000).length>=3){recent.set(uid,old);return false;}
 old.push(now);recent.set(uid,old);return true;
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:commonHeaders});
 if(req.method!=='POST')return json({error:'POST required.'},405);
 try {
  const token=req.headers.get('Authorization')||'';
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
  if(!token.startsWith('Bearer ')||!url||!anon)return json({error:'Sign in to find resources.'},401);
  const db=createClient(url,anon,{global:{headers:{Authorization:token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:identity,error:identityError}=await db.auth.getUser(token.slice(7));
  const user=identity?.user;
  if(identityError||!user)return json({error:'Your session expired. Sign in again.'},401);
  const input=await req.json().catch(()=>null);
  if(!input||!isTheme(input.theme)||!isKind(input.kind))return json({error:'Choose a valid resource theme and type.'},400);
  const query=validSearchTerms(input.query);
  if(!query)return json({error:'Review search terms (5–160 characters; no email or personal identifiers).'},400);
  if(input.theme==='personal'&&input.sensitiveOptIn!==true)return json({error:'Confirm before searching for a sensitive situation.'},403);
  const goalId=typeof input.goalId==='string'?input.goalId.slice(0,80):'';
  if(goalId){
   if(!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(goalId))return json({error:'Invalid goal.'},400);
   const {data:owned,error:ownershipError}=await db.from('goals').select('id').eq('id',goalId).eq('user_id',user.id).maybeSingle();
   if(ownershipError||!owned)return json({error:'Goal not accessible.'},403);
  }
  const apiKey=Deno.env.get('TAVILY_API_KEY');
  if(!apiKey)return json({status:'not-configured',results:[],message:'Configure TAVILY_API_KEY as a Supabase secret to enable live web lookup.'});
  const cacheKey=[user.id,input.theme,input.kind,query.toLowerCase()].join('::');
  const hit=memo.get(cacheKey);
  if(hit&&Date.now()-hit.time<10*60_000)return json(hit.value);
  if(!recentAllowance(user.id))return json({error:'Search limit reached for now. Use saved or curated links.'},429);
  const serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!serviceKey)return json({error:'Search budget is unavailable. Curated links still work.'},503);
  // Admin credential stays inside the Edge Function and is never sent to the app.
  const budgetDb=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:budgetApproved,error:budgetError}=await budgetDb.rpc('claim_resource_lookup',{p_user_id:user.id});
  if(budgetError)return json({error:'Search budget is unavailable. Curated links still work.'},503);
  if(budgetApproved!==true)return json({error:'The shared search allowance has been reached. Saved and curated resources still work.'},429);
  // External lookup: only query text reviewed and submitted by the user.
  // No user identity, email, goal ID, health, Circle, WHY or reflection notes.
  let response:Response;
  try{
   response=await fetch('https://api.tavily.com/search',{
    method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
    body:JSON.stringify({query,search_depth:'basic',max_results:6,include_answer:false,
      include_raw_content:false,include_images:false,safe_search:true,topic:'general'}),
    signal:AbortSignal.timeout(8500),
   });
  }catch{return json({error:'Search provider could not be reached. Curated links still work.'},503);}
  if(!response.ok){
   if(response.status===429)return json({error:'Search provider rate limit reached. Try later.'},429);
   return json({error:'Search provider unavailable. Curated links still work.'},503);
  }
  const body=await response.json().catch(()=>null);
  const searchedAt=new Date().toISOString();
  const result={status:'live',searchedAt,results:sanitizeWebResults(body,input.kind,searchedAt)};
  if(memo.size>500)memo.clear();memo.set(cacheKey,{time:Date.now(),value:result});
  return json(result);
 }catch{return json({error:'Resources could not be loaded. Curated links still work.'},500);}
});
