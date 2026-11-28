-- Synthetic Goal'D In QA data. Do not paste live rows into this file or into the QA project.
-- Auth users must already exist. This script does not create passwords.
-- Create these two users in the QA dashboard (Authentication -> Users -> Add user)
-- before running this file:
--   qa.alex@example.test
--   qa.blair@example.test

do $seed$
declare
  alex uuid;
  blair uuid;
begin
  select id into alex from auth.users where email = 'qa.alex@example.test';
  select id into blair from auth.users where email = 'qa.blair@example.test';
  if alex is null or blair is null then
    raise exception 'Create synthetic Auth users qa.alex@example.test and qa.blair@example.test in the QA project first. Do not copy live users.';
  end if;

  if to_regclass('public.profiles') is null then
    raise notice 'public.profiles is not created by supabase/migrations. Profile rows were skipped.';
  else
    insert into public.profiles (id)
    values (alex), (blair)
    on conflict (id) do nothing;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'display_name'
    ) then
      update public.profiles set display_name = 'QA Alex' where id = alex;
      update public.profiles set display_name = 'QA Blair' where id = blair;
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'tagline'
    ) then
      update public.profiles
      set tagline = 'Synthetic QA profile. Not a real person.'
      where id in (alex, blair);
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'about'
    ) then
      update public.profiles
      set about = 'Created for the Goal''D In QA project. No live account data.'
      where id in (alex, blair);
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'
        and column_name = 'interests' and udt_name = '_text'
    ) then
      update public.profiles
      set interests = array['QA']::text[]
      where id in (alex, blair);
    end if;
  end if;
end
$seed$;
