# QA database

Apply `supabase/migrations` and the synthetic seed `supabase/qa/seed.sql` only to QA ref `cxposgdelibmiwouzggb` (`https://cxposgdelibmiwouzggb.supabase.co`). Never link, push, or seed live ref `ciikqvdymzctdyjcxcgr`.

```
npx supabase link --project-ref cxposgdelibmiwouzggb
npx supabase db push
```

Then run `supabase/qa/seed.sql` in the QA SQL editor. The anon key is not committed; set EAS environment variable `EXPO_PUBLIC_SUPABASE_ANON_KEY` on the `qa` environment.
