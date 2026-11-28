# GOAL'D IN V49M — REAL LIFE (source candidate)

Base: verified V49L nutrition screen and V49K TODAY, with smartPlan.ts from the archived V49C2 source. Installer checks the exact original hashes and refuses to change anything if a file differs; do not force a mismatch. Existing project and package dependencies remain unchanged. No SQL or Supabase deployment.

## Install (PowerShell, from C:\Projects\goaldin-mobile-alpha)
Stop Expo with Ctrl+C. Download ZIP to Downloads.

    Expand-Archive -Path "$env:USERPROFILE\Downloads\GOALDIN_V49M_REAL_LIFE.zip" -DestinationPath . -Force
    node tools\install-v49m.cjs
    node tests\test-v49m.cjs
    node tests\test-v49l.cjs
    node tests\test-v49j.cjs
    node tests\test-v49k.cjs
    node tests\test_food_quantity.cjs
    node tests\test_meal_amount.cjs
    npx.cmd tsc --noEmit
    npx.cmd expo start --clear

Press a to open Android. Backups of replaced source files are saved by the installer. To roll back, restore those files from its printed backup path and remove the two newly added files lib/quickErrands.ts and components/QuickErrands.tsx. Do not submit until full app typecheck and device smoke tests pass.

## Changes
- TODAY: brighter sunrise, stronger static reveal treatment, larger Circle portrait and subtitle, more inviting check-in visuals and larger text, next meal immediately after goals, compact errands underneath. Existing check-in, discovery motion guards, goal buttons, resources, earned progress, lookback, Circle and navigation retained.
- Meals: 20 additional familiar recipes with rough nutrition/cost estimates; optional protein preferences guide future menus; lower default turkey ranking without removing turkey or diet styles. Existing saved meals and actual intake are not overwritten. In Plan > What do you enjoy, choose preferences, then explicitly select Make My 7-Day Menu or swap a meal. New estimates not brand-specific. All dietary filters are name-based, not an allergy or certification guarantee. Quick swap filter includes only new recipes with estimated time <=15 minutes, assuming ingredients already available/ready. Does not detect pantry quantities or calendar events.
- Meal header uses safe-area insets. Existing PLAN/SHOP/PREP, sharing, substitutions, nutrition log and tomorrow checklist kept.
- Quick Errand: enter optional store and comma/newline-separated items, save, choose time reminder, check off, remove, share a snapshot. Device-local list scoped to signed-in account. Reminder permission requested only on scheduling; reminders generic on lock screen; completing list cancels pending reminder. No formal Path required, no fake goal progress. No native background location/geofencing yet, no retailer cart, no live household synchronization. Native keyboard dictation may be used if available; no new voice interpreter.

## Native geofence follow-up (not implemented)
Use explicit place selection, scoped optional foreground/background location permission, OS geofence entry, one-shot deduplication, expiry, cancellation on completion/sign-out, no location history or sharing, safe driving notification, time fallback, and test real device screen-off/permission denial/arrival. SDK 54 needs compatible native modules, development build and Google Play background-location review. Avoid triggering on mere arbitrary proximity to stores without user confirmation.

## Evidence and limits
USDA ERS food availability (2025/2026 projections): https://www.ers.usda.gov/data-products/charts-of-note/113119. National availability is not individual preference. Meal ranking and additions are design hypotheses to validate with families.
Implementation intentions and prospective memory meta-analysis: https://pubmed.ncbi.nlm.nih.gov/25639373/. Use cues for desired actions; do not maximize screen time.
Expo location documentation: https://docs.expo.dev/versions/latest/sdk/location/. Background location requires native support and permissions.

## Testing
New V49M helper and source-syntax test plus V49J/K/L and food quantity/meal amount regression tests passed on the reconstructed source. Pure TypeScript helper checks passed. Full project typecheck, native reminder delivery, layout/accessibility on phone, live services and Play release not tested here. Confirm these on your local project. A source mismatch requires the current file, not a forced overwrite.
