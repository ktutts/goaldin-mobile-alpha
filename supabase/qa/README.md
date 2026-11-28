# Goal'D In QA Supabase

Project name: Goal'D In QA  
Project ref: `cxposgdelibmiwouzggb`  
Region: us-east-2  
URL: `https://cxposgdelibmiwouzggb.supabase.co`

Use this project only. Do not link, push, or deploy to the live project `ciikqvdymzctdyjcxcgr`.

The app reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The QA URL is set on the EAS `qa` build profile. Put the QA publishable key in the EAS `qa` environment as `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Do not commit the key.

From `C:\Projects\goaldin-mobile-alpha`:

```bat
npx.cmd supabase login
npx.cmd supabase link --project-ref cxposgdelibmiwouzggb
npx.cmd supabase db push
```

`db push` applies `supabase/migrations` in this order:

1. `202611200002_v27_feedback_and_legal_acceptance.sql`
2. `202611220001_v28_legal_acceptance_version.sql`
3. `202611220002_v29_plus_resource_comparisons.sql`
4. `202611250001_v49h_coach_allowance.sql`
5. `202611280001_v55_circle_follow_through.sql`

The V55 file stops if `circle_requests`, `circle_members()`, or `network_members()` are missing. Those Circle objects are not in this repo. Apply the older Circle schema on the QA project before V55, or `db push` will stop at that file. Do not point the command at the live ref to copy that schema.

Deploy each function to the linked QA project:

```bat
npx.cmd supabase functions deploy goal-coach
npx.cmd supabase functions deploy plan-goal
npx.cmd supabase functions deploy suggested-schedule
npx.cmd supabase functions deploy circle-push
npx.cmd supabase functions deploy delete-account
npx.cmd supabase functions deploy plus-access
npx.cmd supabase functions deploy plus-resource-compare
npx.cmd supabase functions deploy resource-finder
```

Supabase injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` on deploy. Set these extra secret names on the QA project only (no values belong in git):

| Secret name | Used by |
| --- | --- |
| `OPENROUTER_API_KEY` or `OPENAI_API_KEY` | `goal-coach`, `plan-goal`, `suggested-schedule` (one of the two is required for Coach) |
| `TAVILY_API_KEY` | `goal-coach` public search, `resource-finder` (optional) |
| `REVENUECAT_REST_API_KEY` | `plus-access`, `plus-resource-compare`, coach allowance when quotas are on |
| `GOALDIN_COACH_QUOTAS` | set to `enabled` only if QA should enforce the V49H daily cap |
| `CIRCLE_PUSH_WEBHOOK_SECRET` | `circle-push` (requests without this name are rejected) |

Create two fake Auth users in the QA dashboard (Authentication, Add user) before seeding. Suggested emails: `qa.alex@example.test` and `qa.blair@example.test`. Set passwords only in the dashboard. Then run `supabase/qa/seed.sql` in the QA SQL editor. The seed writes display names only when `public.profiles` already exists. This repo's migrations do not create `profiles`.

EAS `qa` profile (Android APK, internal, autoIncrement) sets `APP_VARIANT=qa` and the QA Supabase URL. Create the publishable key in EAS, not in the repo:

```bat
npx.cmd eas-cli env:create --environment qa --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --visibility sensitive
```

Do not put the live RevenueCat Android key on this profile. The QA package is `com.mygoaldin.app.qa`, so the live Play package and its RevenueCat key stay on the production app. There is no `google-services.json` in the repo. Leave `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` unset for QA; the app skips Purchases when that key is empty.

Before a QA build, this must print nothing and exit 0:

```bat
set APP_VARIANT=qa
set EXPO_PUBLIC_SUPABASE_URL=https://cxposgdelibmiwouzggb.supabase.co
node scripts\guard-qa-supabase.cjs
```

A URL containing `ciikqvdymzctdyjcxcgr` makes that script exit 1. `app.config.js` runs the same check during the EAS build, and the app throws at startup if a QA build still has the live ref.
