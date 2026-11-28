import { parsePlusEntitlement } from '../plus-access/policy.ts';

const headers = {'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const reply = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers});
export function coachPreflight(req:Request):Response|null {
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
  if(req.method!=='POST') return reply({error:'POST required'},405);
  return null;
}
// Opt-in during beta. A claim is made once per admitted endpoint request, not per model call.
// No private prompt content is stored. Never trust user ID or membership supplied in a body.
export async function coachAllowance(req:Request, statusOnly=false):Promise<Response|null> {
  if(Deno.env.get('GOALDIN_COACH_QUOTAS')!=='enabled') return statusOnly?reply({enabled:false}):null;
  const auth=req.headers.get('authorization')||'';
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!auth.startsWith('Bearer ')) return reply({error:'Sign in to use Coach.'},401);
  if(!url||!anon||!service) return reply({error:'Coach allowance is temporarily unavailable.'},503);
  try {
    const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2');
    const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error}=await client.auth.getUser(auth.slice(7));
    if(error||!user) return reply({error:'Sign in to use Coach.'},401);
    // During an entitlement outage, retain the FREE allowance but do not grant unverified PLUS.
    let plus=false, membershipVerified=false;
    const key=Deno.env.get('REVENUECAT_REST_API_KEY');
    if(key) try {
      const r=await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(user.id)}`,{headers:{Authorization:`Bearer ${key}`,Accept:'application/json'},signal:AbortSignal.timeout(5000)});
      if(r.status===404) membershipVerified=true;
      else if(r.ok){plus=parsePlusEntitlement(await r.json()).active;membershipVerified=true;}
    } catch { /* FREE fallback, no entitlement granted */ }
    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error:quotaError}=await admin.rpc('goaldin_coach_allowance_v49h',{p_user_id:user.id,p_plus:plus,p_claim:!statusOnly});
    if(quotaError||!data||typeof data.allowed!=='boolean'||!Number.isInteger(data.remaining)||!Number.isInteger(data.limit)||typeof data.resetAt!=='string') return reply({error:'Coach allowance is temporarily unavailable.'},503);
    const result={enabled:true,remaining:data.remaining,limit:data.limit,resetAt:data.resetAt,appLimited:data.appLimited===true,tier:plus?'plus':'free',membershipVerified};
    if(statusOnly)return reply(result);
    if(!data.allowed)return reply({...result,code:'COACH_ALLOWANCE_REACHED',error:data.appLimited?'Coach is at its shared beta allowance. Your saved plans and tools still work.':'You have reached today’s Coach request allowance. Your saved plans and tools still work.'},429);
    return null;
  } catch { return reply({error:'Coach allowance is temporarily unavailable.'},503); }
}
