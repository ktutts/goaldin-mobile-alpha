-- V55: private coordination, layered on existing Circle messages. Atomic migration.
-- Preflight: stop rather than guessing an incompatible live schema.
begin;
do $$ begin
  if to_regclass('public.circle_requests') is null or to_regprocedure('public.circle_members()') is null or to_regprocedure('public.network_members()') is null then
    raise exception 'V55 requires existing Circle Requests and connection RPCs';
  end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='circle_requests' and column_name='id' and udt_name='uuid') then
    raise exception 'V55 expected UUID circle_requests.id';
  end if;
  if (select count(*) from information_schema.columns where table_schema='public' and table_name='circle_requests' and column_name in ('sender_id','recipient_id') and udt_name='uuid')<>2 then raise exception 'V55 expected UUID Circle participants'; end if;
  perform r.sender_id::uuid,r.recipient_id::uuid,r.kind::text from public.circle_requests r where false;
  perform c.member_id::uuid,c.status::text from public.circle_members() c where false;
  perform c.member_id::uuid,c.status::text from public.network_members() c where false;
end $$;
create table if not exists public.goald_circle_follow_through (
  request_id uuid primary key references public.circle_requests(id) on delete cascade,
  status text not null check(status in ('proposed','agreed','reported','completed','cancelled')),
  plan text not null check(char_length(btrim(plan)) between 1 and 500),
  outcome text check(outcome is null or char_length(btrim(outcome)) between 1 and 500),
  actor_id uuid not null references auth.users(id) on delete cascade,
  version integer not null check(version>0),
  updated_at timestamptz not null default now()
);
alter table public.goald_circle_follow_through enable row level security;
revoke all on public.goald_circle_follow_through from public, anon, authenticated;
-- Only the signed-in participants of a current accepted connection may read/change.
-- Existing connection RPCs are the same authorization source used by the app.
create or replace function public.goald_circle_plan_assert(p_request uuid) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); peer uuid;
begin
  if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select case when r.sender_id=u then r.recipient_id else r.sender_id end into peer
  from public.circle_requests r where r.id=p_request and r.kind::text in ('help','advice') and (r.sender_id=u or r.recipient_id=u);
  if peer is null or peer=u then raise exception 'Plan unavailable' using errcode='42501'; end if;
  if not (exists(select 1 from public.circle_members() c where c.member_id::uuid=peer and c.status::text='accepted') or exists(select 1 from public.network_members() c where c.member_id::uuid=peer and c.status::text='accepted')) then
    raise exception 'Plan unavailable' using errcode='42501';
  end if;
end $$;
revoke all on function public.goald_circle_plan_assert(uuid) from public, anon, authenticated;
create or replace function public.goald_circle_plan_get(p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform public.goald_circle_plan_assert(p_request);
  select jsonb_build_object('status',p.status,'plan',p.plan,'outcome',p.outcome,'actor_id',p.actor_id,'version',p.version) into result from public.goald_circle_follow_through p where p.request_id=p_request;
  return result;
end $$;
revoke all on function public.goald_circle_plan_get(uuid) from public, anon, authenticated;
grant execute on function public.goald_circle_plan_get(uuid) to authenticated;
create or replace function public.goald_circle_plan_change(p_request uuid,p_action text,p_expected integer,p_text text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.goald_circle_follow_through%rowtype; txt text:=btrim(coalesce(p_text,'')); exists_plan boolean;
begin
  perform public.goald_circle_plan_assert(p_request);
  -- Serialize changes even before a plan row exists. Recheck authorization after lock.
  perform 1 from public.circle_requests r where r.id=p_request for update;
  perform public.goald_circle_plan_assert(p_request);
  select * into p from public.goald_circle_follow_through where request_id=p_request;
  exists_plan:=found;
  if p_expected is null or p_expected<>coalesce(p.version,0) then raise exception 'Plan changed; refresh first'; end if;
  if p_action in ('propose','report') and char_length(txt) not between 1 and 500 then raise exception 'Enter 1–500 characters'; end if;
  if p_action='propose' and (not exists_plan or p.status in ('proposed','agreed')) then
    insert into public.goald_circle_follow_through(request_id,status,plan,outcome,actor_id,version) values(p_request,'proposed',txt,null,u,1)
    on conflict(request_id) do update set status='proposed',plan=excluded.plan,outcome=null,actor_id=u,version=goald_circle_follow_through.version+1,updated_at=now();
  elsif exists_plan and p_action='agree' and p.status='proposed' and p.actor_id<>u then
    update public.goald_circle_follow_through set status='agreed',actor_id=u,version=version+1,updated_at=now() where request_id=p_request;
  elsif exists_plan and p_action='report' and p.status='agreed' then
    update public.goald_circle_follow_through set status='reported',outcome=txt,actor_id=u,version=version+1,updated_at=now() where request_id=p_request;
  elsif exists_plan and p_action='confirm' and p.status='reported' and p.actor_id<>u then
    update public.goald_circle_follow_through set status='completed',actor_id=u,version=version+1,updated_at=now() where request_id=p_request;
  elsif exists_plan and p_action='cancel' and p.status in ('proposed','agreed','reported') then
    update public.goald_circle_follow_through set status='cancelled',actor_id=u,version=version+1,updated_at=now() where request_id=p_request;
  else raise exception 'This action is not available; refresh first'; end if;
  return public.goald_circle_plan_get(p_request);
end $$;
revoke all on function public.goald_circle_plan_change(uuid,text,integer,text) from public, anon, authenticated;
grant execute on function public.goald_circle_plan_change(uuid,text,integer,text) to authenticated;
commit;
