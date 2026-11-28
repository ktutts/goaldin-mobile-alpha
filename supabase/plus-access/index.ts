import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { parsePlusEntitlement } from './policy.ts';

const headers = {'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'};
const reply = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers});

Deno.serve(async req => {
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply({error:'POST required'},405);
  const auth=req.headers.get('authorization')||'';
  const supabaseUrl=Deno.env.get('SUPABASE_URL')||'';
  const anon=Deno.env.get('SUPABASE_ANON_KEY')||'';
  if(!auth.startsWith('Bearer ')||!supabaseUrl||!anon)return reply({error:'Sign in required'},401);
  try {
    const client=createClient(supabaseUrl,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
    const {data:{user},error:userError}=await client.auth.getUser(auth.slice(7));
    if(userError||!user)return reply({error:'Invalid session'},401);
    // All access is scoped to the verified Supabase identity. Never take an arbitrary App User ID.
    const key=Deno.env.get('REVENUECAT_REST_API_KEY')||'';
    if(!key)return reply({configured:false,active:false,source:'none',expiresAt:null,error:'RevenueCat not configured'},503);
    const response=await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(user.id)}`,{
      method:'GET',headers:{Authorization:`Bearer ${key}`,Accept:'application/json'},signal:AbortSignal.timeout(8000),
    });
    if(response.status===404)return reply({configured:true,active:false,source:'none',expiresAt:null,checkedAt:new Date().toISOString()});
    if(!response.ok)return reply({error:'Could not verify RevenueCat entitlement'},503);
    const payload:unknown=await response.json();
    const access=parsePlusEntitlement(payload);
    return reply({...access,configured:true,checkedAt:new Date().toISOString()});
  } catch {
    return reply({error:'PLUS verification temporarily unavailable'},503);
  }
});
