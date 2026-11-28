# GOAL'D IN V46 candidate — starter and reset
Install over V45, not V44. This is a narrowly scoped source-matched candidate built from the V45 installer and earlier workspace source. Full installed V45 project was not available here. Installer requires exact anchors and parses TSX/browser JS before modifying anything; if an anchor differs, stop and send the current project/source. Do not force replacements.

In VS Code Command Prompt:
```
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V46_ACTIVITY_CLOCK.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v46-activity-clock.cjs
node tests\test-v46-activity-clock.cjs
npx.cmd tsc --noEmit
```
If any command fails, stop. The installer backs up the three modified app/relay/browser files as `.before-v46.bak`. No SQL or native dependency changes. Do not wipe app data. Restart the existing Expo server with `npx.cmd expo start --dev-client --clear` and the relay with `node tv-preview\local-relay.mjs` in a second terminal. Hard refresh localhost:8787. Enable display link.

## Live checks
1. 5K: Start Run. Phone and laptop should both show preparation 5,4,3,2,1 then elapsed stopwatch. Laptop waits for actual phone start rather than starting an activity itself. Verify cancel during preparation starts no recording. Local network/browser polling latency can cause a small offset; check in actual emulator.
2. Stop after 7–10 seconds. No distance is inferred. Use Review & Save 5K Result to reach existing result entry (scrolls to tools area); do not confirm the full distance during test. The old inline confirmation is removed. Reset Run Timer clears the unsaved finish form and display, not saved history. Start again without leaving the workspace. Starting another run after stop also asks before replacing an unsaved form.
3. Confirm the secondary Workout Live metrics and unrelated suggested timer/editor/mismatch are hidden on 5K Moves. HR sensor scanner, audio, and local relay link remain accessible. Other exercise types keep their timers. On an active/paused/completed guided workout, use Reset Workout Timer and start again; reset ends the existing timer through the existing dismiss flow and preserves elapsed activity.
4. Verify an ordinary countdown, pause/resume, background behavior, and stop. Verify all changes survive full TypeScript and emulator tests. Local share stays demo-only, loopback-only and does not transmit real HR or health details.

## Not part of this patch
GPS, paused-run accounting, rower sensor data, distance capture, workout import, provider authentication, generalized activity Path Stones and Coach adaptation are separate development work. No integration is enabled by this ZIP. No false GPS distances or 5K finishes. Future provider integration must honor current permissions, vendor data use and AI restrictions, and deduplicate imported activities.
