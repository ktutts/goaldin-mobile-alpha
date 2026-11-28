-- GOAL'D IN V28 legal acceptance compatibility fix.
-- V27 migration accepted version 2026-11-20.1, but the shipped RevenueCat/legal
-- copy is 2026-11-20.2. Do not modify or re-run previous migration history.
-- Run once AFTER 202611200002_v27_feedback_and_legal_acceptance.sql.
-- Existing acceptance rows remain unchanged. A user must affirm the new version.
create or replace function public.accept_goaldin_legal(
  p_terms_version text, p_privacy_version text, p_adult_confirmed boolean
) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_accepted timestamptz;
begin
  if v_user is null then raise exception 'Sign in required' using errcode='28000'; end if;
  if p_terms_version <> '2026-11-20.2' or p_privacy_version <> '2026-11-20.2' then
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
