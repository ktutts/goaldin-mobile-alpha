GOAL'D IN V47E — CONNECT WHAT YOU OWN
Requires the exact V47D source snapshot supplied for this release. Stop Expo and finish workouts. Extract into the project root, then run:
node tools\install-v47e.cjs
node tests\test-v47e.cjs
npx.cmd tsc --noEmit
The installer refuses mismatched source and preserves .bak backups outside app routes.

Preview UI in existing emulator: npx.cmd expo start --dev-client --clear
YOU → MY CONNECTED DEVICES. LIVE and legacy HR also link to device help.

Native release required to test new READ_HEART_RATE Android permission and updated iOS purpose string. Existing config already declared HealthKit capability and plugin; signed entitlements and installed build are not included in supplied snapshot. Verify native project/prebuild/EAS configuration and use unique build numbers/version codes before a new store build. No new packages or SQL. Do not assume native iOS access is repaired until tester grants access and sees data. Apple Health cannot report read permission denial; an empty query may mean no records or unavailable access. Apple Watch live HR requires separate watchOS integration. Google/Garmin live HR depends on device broadcast support. Ring historical data depends on source app export. No background live HR sharing or change to laptop relay. Live sensor connections remain scoped to the active workspace; only last-used device ID remembered. Native testing required for both platforms. The installer and tests do not perform a full project type check.
