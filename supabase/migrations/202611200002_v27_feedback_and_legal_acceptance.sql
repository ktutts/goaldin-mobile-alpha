-- GOAL'D IN V27. REVIEW IN THE CORRECT SUPABASE PROJECT FIRST.
-- Does not modify existing goals, Circle records, subscriptions or health data.

create table if not exists public.goaldin_legal_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  privacy_version text not null,
  adult_confirmed boolean not null check (adult_confirmed),
  accepted_at timestamptz not null default now(),
  primary key (user_id, terms_version, privacy_version)
);
alter table public.goaldin_legal_acceptances enable row level security;
revoke all on public.goaldin_legal_acceptances from anon, authenticated;
grant select on public.goaldin_legal_acceptances to authenticated;
drop policy if exists "legal_read_own" on public.goaldin_legal_acceptances;
create policy "legal_read_own" on public.goaldin_legal_acceptances
  for select to authenticated using ((select auth.uid()) = user_id);

-- The client cannot insert or edit its own audit timestamps directly.
create or replace function public.accept_goaldin_legal(
  p_terms_version text, p_privacy_version text, p_adult_confirmed boolean
) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_accepted timestamptz;
begin
  if v_user is null then raise exception 'Sign in required' using errcode='28000'; end if;
  if p_terms_version <> '2026-11-20.1' or p_privacy_version <> '2026-11-20.1' then
    raise exception 'Agreement has changed. Reload and review the current text.' using errcode='22023';
  end if;
  if p_adult_confirmed is distinct from true then
    raise exception 'This version is for adults age 18 or older.' using errcode='22023';
  end if;
  insert into public.goaldin_legal_acceptances (user_id,terms_version,privacy_version,adult_confirmed)
  values (v_user,p_terms_version,p_privacy_version,true)
  on conflict (user_id,terms_version,privacy_version) do nothing;
  select accepted_at into v_accepted from public.goaldin_legal_acceptances
    where user_id=v_user and terms_version=p_terms_version and privacy_version=p_privacy_version;
  return v_accepted;
end $$;
revoke all on function public.accept_goaldin_legal(text,text,boolean) from public, anon;
grant execute on function public.accept_goaldin_legal(text,text,boolean) to authenticated;

create table if not exists public.goaldin_plus_interest (
  user_id uuid primary key references auth.users(id) on delete cascade,
  benefit_ids text[] not null,
  price_interest text not null default 'skip',
  updated_at timestamptz not null default now(),
  constraint benefit_count check (cardinality(benefit_ids) between 1 and 2),
  constraint benefit_values check (
    benefit_ids <@ array['research','health','time','people','learning']::text[]
    and benefit_ids[1] is distinct from benefit_ids[2]
  ),
  constraint price_values check (price_interest in ('yes','maybe','no','skip'))
);
alter table public.goaldin_plus_interest enable row level security;
revoke all on public.goaldin_plus_interest from anon, authenticated;
grant select, insert, update, delete on public.goaldin_plus_interest to authenticated;
drop policy if exists "interest_read_own" on public.goaldin_plus_interest;
drop policy if exists "interest_insert_own" on public.goaldin_plus_interest;
drop policy if exists "interest_update_own" on public.goaldin_plus_interest;
drop policy if exists "interest_delete_own" on public.goaldin_plus_interest;
create policy "interest_read_own" on public.goaldin_plus_interest
  for select to authenticated using ((select auth.uid())=user_id);
create policy "interest_insert_own" on public.goaldin_plus_interest
  for insert to authenticated with check ((select auth.uid())=user_id);
create policy "interest_update_own" on public.goaldin_plus_interest
  for update to authenticated using ((select auth.uid())=user_id)
  with check ((select auth.uid())=user_id);
create policy "interest_delete_own" on public.goaldin_plus_interest
  for delete to authenticated using ((select auth.uid())=user_id);

create or replace function public.stamp_goaldin_plus_interest() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_goaldin_plus_interest_stamp on public.goaldin_plus_interest;
create trigger trg_goaldin_plus_interest_stamp before insert or update on public.goaldin_plus_interest
for each row execute function public.stamp_goaldin_plus_interest();
revoke all on function public.stamp_goaldin_plus_interest() from public, anon, authenticated;

-- Validation after migration (in SQL Editor):
-- select to_regclass('public.goaldin_plus_interest'), to_regclass('public.goaldin_legal_acceptances');
-- select proname from pg_proc where proname='accept_goaldin_legal';
-- Do not paste private account data into support conversations.
-- IMPORTANT: This is an acceptance UI/audit gate, not automatic backend enforcement
-- across every existing Edge Function and RLS policy. Add server-side checks
-- before public release if acceptance must be a strict data-access prerequisite.
