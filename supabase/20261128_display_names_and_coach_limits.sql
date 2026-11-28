-- Display names and a per-user daily Coach allowance.
-- Apply this in the Supabase SQL editor for the project you intend to change.
-- Do not run it from the app, and do not apply it to a project you have not reviewed.
--
-- After it is applied, set the edge-function secret COACH_DAILY_LIMIT
-- (default 20 when unset; 0 turns the cap off). The functions that call
-- consume_coach_allowance are goal-coach, plan-goal, and suggested-schedule.

-- Email prefixes were stored as public names. Clear those for the matching account
-- so other people stop seeing part of an email address. A real chosen name is kept.
do $$
begin
  if to_regclass('public.profiles') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'profiles' and column_name = 'display_name'
     ) then
    update public.profiles as profile
    set display_name = ''
    from auth.users as account
    where account.id = profile.id
      and profile.display_name is not null
      and btrim(profile.display_name) <> ''
      and lower(btrim(profile.display_name)) = lower(split_part(coalesce(account.email, ''), '@', 1));
  end if;
end $$;

create table if not exists public.coach_daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, usage_date)
);

alter table public.coach_daily_usage enable row level security;

drop policy if exists "read own coach usage" on public.coach_daily_usage;
create policy "read own coach usage"
  on public.coach_daily_usage
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- No insert, update, or delete policy. Only the function below writes the count,
-- so a signed-in person cannot reset their own allowance.

create or replace function public.consume_coach_allowance(p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (timezone('utc', now()))::date;
  used integer;
  cap integer := greatest(coalesce(p_limit, 20), 1);
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.coach_daily_usage (user_id, usage_date, request_count)
  values (uid, today, 1)
  on conflict (user_id, usage_date)
  do update
    set request_count = public.coach_daily_usage.request_count + 1
    where public.coach_daily_usage.request_count < cap
  returning request_count into used;

  if used is null then
    select request_count into used
    from public.coach_daily_usage
    where user_id = uid and usage_date = today;
    return jsonb_build_object('allowed', false, 'limit', cap, 'used', coalesce(used, cap));
  end if;

  return jsonb_build_object('allowed', true, 'limit', cap, 'used', used, 'remaining', cap - used);
end;
$$;

revoke all on function public.consume_coach_allowance(integer) from public;
revoke all on function public.consume_coach_allowance(integer) from anon;
grant execute on function public.consume_coach_allowance(integer) to authenticated;
