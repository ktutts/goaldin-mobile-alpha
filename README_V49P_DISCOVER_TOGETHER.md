# GOAL'D IN V49P — Discover Together

Base: reconstructed V49O (V49C2 current source plus V49D through V49O patches). Source-matched install, no changes to TODAY, meals, Coach backend, existing Circle permissions, scoring, native dependencies, app identifiers, or database schema. Keep the existing daily sunrise reveal, motion guard and haptic. Existing Find a Real Way, Explore Further, Coach, Make it a Goal, and Record a Real Win remain.

## Included
- Discovery: Invite Someone opens an explicit preview then the device share sheet, optionally including the existing Circle connection code. Only the chosen title, generic invitation, GOAL'D IN website and optional code are sent; no private Coach context, goal history, nutrition or health readings. Recipient can reply through messaging even without the app. Circle request still needs existing approval. No new deep link, RSVP service, automatic enrollment, group plan, push invite or hosted invitation page.
- Save for Later and My Discoveries: account-keyed local storage, saved ideas and explicit experienced status, deduplication, remove, filters. Private on this device (not cross-device sync or server encrypted storage); no automatic points, no duplicate Win; existing record-a-Win remains separate. Clearing app storage removes collection. Confirm actual experience before marking it. No additional AI calls or engagement notifications.
- Discovery keyboard: existing V49O keyboard-safe wrapper and Done Typing control, plus bottom safe area. Test on both devices.
- Connected Devices: WHOOP membership link, explicitly not connected. No WHOOP API calls, OAuth tokens, credentials or automated data processing. WHOOP API terms restrict AI uses: https://developer.whoop.com/api-terms-of-use/. Request written authorization for intended AI use through https://developer-dashboard.whoop.com/ before enabling. No new data scopes until approved.

## Install and preflight (Windows PowerShell)
Stop Expo (Ctrl+C). Use your existing project root; do not overwrite an unrelated folder. If V49O not installed, install it first. Source mismatch stops before changes; do not force it.
```
cd C:\Projects\goaldin-mobile-alpha
Expand-Archive -Path "$env:USERPROFILE\Downloads\GOALDIN_V49P_DISCOVER_TOGETHER.zip" -DestinationPath . -Force
node tools\install-v49p.cjs
node tests\test-v49p.cjs
node tests\test-v49o.cjs
node tests\test-v49n.cjs
node tests\test-v49m.cjs
node tests\test-v49l.cjs
node tests\test-v49k.cjs
node tests\test-v49j.cjs
node tests\test_food_quantity.cjs
node tests\test_meal_amount.cjs
npx.cmd tsc --noEmit
```
If V49O Coach backend has not yet been deployed, verify linked Supabase project and deploy goal-coach using prior authentication settings, then verify live replies. V49P itself makes no server changes and requires no SQL. Prior pending migrations or deployments remain prerequisites if not applied.
```
npx.cmd supabase functions deploy goal-coach
npx.cmd expo start --clear
```
Stop on errors. Verify old TODAY layout, meals, timers, goals, check-in replies, keyboards, real place search and Circle. Reveal, save twice, reopen app, verify one saved idea, mark experienced after doing it, filter, remove, switch accounts and verify isolation. Invite via both share options, cancel share, send text to another phone and approve Circle through existing flow. Ensure invitation does not expose private content. Test iPhone physical device/TestFlight and Android physical device; emulator alone does not verify notifications or native keyboard behavior. Test WHOOP guide shows not connected. No new native modules.

## Android + iOS cloud store build
Existing saved config: `eas.json` has `production` and local version source; `app.json` defines Android package and iOS bundleIdentifier com.mygoaldin.app. Actual workstation/store versions may be higher than the snapshot, so no version numbers are changed by this patch. Inspect your real config and compare both numbers with the highest previously uploaded numbers in Play Console and App Store Connect, including builds not released. Set `expo.android.versionCode` and `expo.ios.buildNumber` strictly higher, preserving the current package/bundle ID and existing signing. If the local project uses remote EAS versioning instead, inspect and increment the remote versions instead. Do not downgrade or blindly replace the config. Expo reference: https://docs.expo.dev/build-reference/app-versions/.
```
npx.cmd eas-cli whoami
npx.cmd eas-cli build --platform all --profile production
```
Requires valid Expo account/project access, Apple Developer enrollment, credentials/signing, and store accounts. EAS can build iOS from Windows. The build command does not submit. Inspect successful artifacts and test via Play internal track and TestFlight; upload/submit only with owner approval. No signed binaries built here. Apple Watch native pilot may need additional prebuild/signing verification; do not claim the companion works until device-tested.

## Verification performed here
Reconstructed V49O installer chain successfully. V49P pure collection tests and four-file TS/TSX syntax checks, V49D/E/F1/F2/G/H/I/J/K/L/M/N/O, V42, food quantity and meal amount tests passed. No node_modules in the saved archive, so full app dependency-aware typecheck, runtime UI, live backend, physical devices, credentials and actual EAS build are not verified here. Previous known old marker-test failures are not addressed.
