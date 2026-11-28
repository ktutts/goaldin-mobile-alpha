-- V49H beta request admission. Apply before enabling GOALDIN_COACH_QUOTAS.
-- Fixed provisional ceilings: FREE 12, verified PLUS 40, shared beta 250 requests per UTC day.
-- A request can use multiple model calls; this is not a dollar or token cap.
create table if not exists public.goaldin_coach_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  quota_day date not null,
  uses integer not null default 0 check (uses between 0 and 40),
  primary key(user_id,quota_day)
);
create table if not exists public.goaldin_coach_app_daily_usage (
  quota_day date primary key,
  uses integer not null default 0 check (uses between 0 and 250)
);
alter table public.goaldin_coach_daily_usage enable row level security;
alter table public.goaldin_coach_app_daily_usage enable row level security;
revoke all on public.goaldin_coach_daily_usage, public.goaldin_coach_app_daily_usage from public, anon, authenticated;
create or replace function public.goaldin_coach_allowance_v49h(p_user_id uuid,p_plus boolean,p_claim boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  d date := (now() at time zone 'UTC')::date;
  cap integer := case when p_plus is true then 40 else 12 end;
  u integer;
  a integer;
  ok boolean;
begin
  if auth.role() is distinct from 'service_role' or p_user_id is null or p_claim is null then
    raise exception 'Coach allowance requires service role';
  end if;
  perform pg_advisory_xact_lock(hashtext('goaldin_coach_allowance_v49h'));
  select coalesce((select uses from public.goaldin_coach_daily_usage where user_id=p_user_id and quota_day=d),0) into u;
  select coalesce((select uses from public.goaldin_coach_app_daily_usage where quota_day=d),0) into a;
  ok := u<cap and a<250;
  if ok and p_claim then
    insert into public.goaldin_coach_daily_usage(user_id,quota_day,uses) values(p_user_id,d,1)
      on conflict(user_id,quota_day) do update set uses=goaldin_coach_daily_usage.uses+1;
    insert into public.goaldin_coach_app_daily_usage(quota_day,uses) values(d,1)
      on conflict(quota_day) do update set uses=goaldin_coach_app_daily_usage.uses+1;
    u:=u+1; a:=a+1;
  end if;
  return jsonb_build_object('allowed',ok,'remaining',greatest(0,cap-u),'limit',cap,'appLimited',a>=250,'resetAt',to_char(d+1,'YYYY-MM-DD')||'T00:00:00Z');
end; $$;
revoke all on function public.goaldin_coach_allowance_v49h(uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.goaldin_coach_allowance_v49h(uuid,boolean,boolean) to service_role;
