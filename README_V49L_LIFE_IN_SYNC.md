# GOAL'D IN V49L — LIFE IN SYNC: first meal coordination candidate
Target: Thursday November 26, 2026, internal testing only after verification. Install after verified V49K (which includes V49J).

## Included
- Existing Meals TODAY: busy-day shortcut to existing Plan screen.
- Plan: collapsed LOOK AHEAD, manual time available versus user-estimated prep/cook/cleanup time, explicit swap review, backup meal ideas and next plan day's meals, add an explicit preparation task to existing prep checklist.
- Plan and Shop: preview and share a day menu or remaining grocery list as plain text through the OS share sheet. Grocery export retains all recipe quantity occurrences rather than deduplicating equal amounts; no unsupported unit conversion. Bought/on-hand flags are honored. Menu sharing excludes nutrition targets and logs. Export is a snapshot, not real-time syncing. Select/copy or print through a compatible external app if available.
- Keeps TODAY and Circle source from V49K unchanged; no new navigation destinations, AI requests, permissions, SQL, native dependencies or retailer integration.

## Install and verify (Windows PowerShell at C:\Projects\goaldin-mobile-alpha)
Stop Expo; extract ZIP into project root. Run:
```
node tools\install-v49l.cjs
node tests\test-v49l.cjs
node tests\test-v49j.cjs
node tests\test-v49k.cjs
node tests\test_food_quantity.cjs
node tests\test_meal_amount.cjs
npx.cmd tsc --noEmit
```
Installer checks V49K Today source and V49J nutrition hash; aborts without changes on mismatch, makes backups on changes. Restart Expo using your existing workflow. In emulator check Plan with a 15-minute window and 60-minute meal, swap review (cancel leaves meal unchanged), next plan day and prep task persistence, share preview and share sheet, purchased/on-hand exclusion, repeated quantities, actual food log, TODAY / Discovery / Circle / Earned Momentum. Do not submit a release with any failures. Use existing Play internal testing workflow only after full typecheck/device verification and any existing V49H server rollout requirements are satisfied.

## Not shipped / next milestones
- Live household meal/list syncing and invitation/acceptance; require Supabase membership permissions, RLS, per-household scopes and two-account security tests. No shared health/food logs.
- Calendar availability connection and automated schedule conflicts; optional permission and revocation, no event detail exposure.
- Actual quick meals, batch/leftover portions, proactive preparation notifications, guided cooking, direct print and retailer ordering. No claim that any are live.
- Family pilot: time saved, stressful evenings avoided, shared tasks completed; opt-in feedback, no engagement pressure.

## Verification limitations
Pure helper tests and TSX syntax checks executed in reconstructed source. Full app TypeScript, live save behavior, native Share, real device UI, prior regression suite, Play release and server rollout not verified in this environment. This is a limited first candidate, not a complete household collaboration upgrade.
