# GOAL'D IN V29 — PLUS Public Resource Comparison (Internal Test)

This is a **small, additive source patch**, based on the V28 source supplied on Nov. 22, 2026 plus the installed V28 RevenueCat patch. It preserves FREE GOAL IT, Paths, Current Moves, current Coach, curated/live resource search, bookmarks, Circle, nutrition and other existing features. It does not add checkout, paid products, new Android libraries or private keys.

## What actually works after deployment

- A verified `plus` account can open **WHAT CAN HELP?**, use **SPECIFIC RESOURCES**, and explicitly select 2–3 public reference or search-result links for a **side-by-side Coach comparison**.
- Coach uses only chosen link titles, website domains, brief public summaries and the broad category. It suggests where each may help, drawbacks, facts to check on the real website, and one optional first step. Results are **not** independently verified, auto-saved or auto-applied.
- Basic curated resources, ordinary live lookup, SAVE, and individual **ASK COACH** remain **FREE**.
- The comparison request requires server-side verification of the user's RevenueCat `plus` entitlement. No local purchase flag can authorize an AI request. All accounts get private user IDs; complimentary PLUS works the same as paid PLUS for this feature.
- Server-side **3 requests/account per UTC day, 30 across the entire app per UTC day** are reserved atomically before any AI call. The limit counts comparison requests even if a provider error occurs; keep usage small while testing. No auto-searching and no extra paid web lookups.
- The feature is intentionally hidden for the `personal`/bereavement theme in this initial test to avoid disclosing sensitive contexts. It passes no private goal text, WHY, notes, health readings or Circle content to the AI provider.
- The existing membership preview still does not offer checkout or billing. Other PLUS benefits remain in development.

## 1) Install ZIP in the existing source folder

Download `GOALDIN_V29_PLUS_RESEARCH_PATCH.zip` into `C:\Projects` (move it from Downloads if needed). In VS Code's **CMD terminal**:

```bat
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath 'C:\Projects\GOALDIN_V29_PLUS_RESEARCH_PATCH.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tests\test-v29-plus-resource-compare.cjs
node tests\test-v28-plus-access.cjs
npx.cmd tsc --noEmit
```

If your file has a `(1)` suffix, rename it to `GOALDIN_V29_PLUS_RESEARCH_PATCH.zip` before running the command. The archive does **not** include `.env` or any secret, nor change native build files.

## 2) Apply Supabase SQL migration (required)

In the **existing GOAL'D IN Supabase project** → SQL Editor → New query, paste the entire file:

`supabase/migrations/202611220002_v29_plus_resource_comparisons.sql`

Run once and confirm `Success`. The migration creates only `goaldin_plus_compare_usage` and the server-only quota function `claim_goaldin_plus_compare`. It does not delete or alter goals, existing legal tables, or subscriptions. The SQL file is also supplied separately for easier access.

## 3) Deploy the new Edge Function

From the same VS Code CMD terminal:

```bat
cd /d C:\Projects\goaldin-mobile-alpha
npx.cmd supabase functions deploy plus-resource-compare
```

Use your **already linked, existing GOAL'D IN Supabase project**. The function uses the existing server secrets `REVENUECAT_REST_API_KEY` and, for the AI router, `OPENROUTER_API_KEY` or `OPENAI_API_KEY`. It also needs Supabase's pre-existing `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY`. Do **not** send or put secrets in Expo `.env` or chats. The V28 `plus-access` function remains untouched.

## 4) Reload the working Android development app

No native packages or Android manifest changed in this patch. Keep the working emulator/dev build. Refresh Metro or run:

```bat
cd /d C:\Projects\goaldin-mobile-alpha
npx.cmd expo start --dev-client --clear
```

Reload the app in the emulator. If Metro is already serving the app, stop that server before starting a second one. A **new `expo run:android` native rebuild is not normally needed** for this JS-only patch.

Go to TODAY → WHAT CAN HELP? → choose a general topic with at least two available links (e.g., *color theory* with curated resources), open **PLUS · COMPARE REAL RESOURCES**, select 2–3 link cards, then tap **COMPARE SELECTED OPTIONS**. This makes one paid AI request only when pressed. Confirm that the comparison includes sourced URLs and practical checks. Verify a FREE account still has normal resource functionality but cannot request the premium comparison.

## Notes and troubleshooting

- If the PLUS check fails: verify the V28 membership status still reads COMPLIMENTARY PLUS, and confirm `plus-access` still works. Avoid creating a second entitlement ID.
- If the comparison says **budget unavailable**: verify the V29 migration ran, and your Edge Function has the Supabase service role secret.
- If the comparison says **temporarily unavailable**: check Edge Function logs (function `plus-resource-compare`) and your existing AI provider credentials/credits. V29 does not silently downgrade to fake content.
- If no comparison button is enabled, load at least 2 public links. Private/bereavement themes intentionally have no comparison panel.
- The recurrent RevenueCat purchase-offerings warning in the emulator is separate from this feature; there is no paid subscription offering configured yet.
- V29 tests and existing V28/V27/V25/V24/V22 targeted tests ran locally. Actual Android/remote Supabase integration still requires the Windows/emulator test above. This package is **not** a release build.
