-- GOAL'D IN V29: atomically limited PLUS research comparisons.
-- Apply once in the existing GOAL'D IN Supabase project. No existing goals/data modified.
create table if not exists public.goaldin_plus_compare_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  quota_day date not null,
  uses integer not null default 0 check (uses >= 0 and uses <= 3),
  primary key (user_id,quota_day)
);
alter table public.goaldin_plus_compare_usage enable row level security;
revoke all on table public.goaldin_plus_compare_usage from public, anon, authenticated;

create or replace function public.claim_goaldin_plus_compare(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  day_utc date := (now() at time zone 'UTC')::date;
  user_total integer := 0;
  app_total integer := 0;
begin
  -- Only server-side Edge Function using service role may consume AI budget.
  if auth.role() is distinct from 'service_role' or p_user_id is null then
    return false;
  end if;
  -- Serialize quota reservations across all Edge Function instances.
  perform pg_advisory_xact_lock(hashtext('goaldin_v29_plus_compare_quota'));
  select coalesce((select uses from public.goaldin_plus_compare_usage
    where user_id = p_user_id and quota_day = day_utc),0) into user_total;
  select coalesce(sum(uses),0)::integer into app_total
    from public.goaldin_plus_compare_usage where quota_day = day_utc;
  if user_total >= 3 or app_total >= 30 then return false; end if;
  insert into public.goaldin_plus_compare_usage(user_id,quota_day,uses)
    values(p_user_id,day_utc,1)
    on conflict(user_id,quota_day) do update set uses = goaldin_plus_compare_usage.uses + 1;
  return true;
end;
$$;
revoke all on function public.claim_goaldin_plus_compare(uuid) from public, anon, authenticated;
grant execute on function public.claim_goaldin_plus_compare(uuid) to service_role;
