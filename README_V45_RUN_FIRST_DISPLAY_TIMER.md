# GOAL'D IN V45 — Run-first Path Stone and local display clock

**Why:** The 5K Current Move was dominated by checklist and Coach buttons while START ACTIVITY was buried. The TV local display did not reliably follow the phone timer, and the green DISPLAY LINKED label did not mean a timer had started.

## Changes
- If the **active Current Move** actually asks the user to run/jog/race a **5K**, the top DO THIS NOW card shows a practical launch flow: *optional Connect HR → START RUN → STOP & RECORD ELAPSED TIME*. All checklist, Coach, and resources actions remain underneath and secondary.
- A distance-based 5K now has an **elapsed-time stopwatch** instead of relying on an estimated countdown. Five-second starter precedes the real clock. A basic activity session is saved at START and STOP; app restarts can restore elapsed time from the stored device timestamp. The recorded time is prefilled, but saving a **5K finish result requires explicit confirmation** that the full distance was completed. Stopwatch stopping cannot automatically complete a Move, milestone, or goal.
- Standard guided interval countdowns are preserved for other workouts.
- On each 850-ms publish cycle, the app calculates the latest actual remaining seconds from its active end timestamp; previously it used a possibly stale render snapshot. The same local relay accepts 5K stopwatch (count-up) mode. Real BLE/health metrics are *never* transmitted to the local demo relay.
- Official GOAL'D IN crown and prior V44 branding remain unchanged.

**Limits:** No real multi-person HR broadcasting yet. The stopwatch reflects elapsed time, including time with the app in the background; it is not GPS distance proof, does not track paused exercise, and does not yet produce a verified HR-zone summary for Coach. Recorded session data uses the existing activity recording system; the 5K entry remains user-confirmed. One stopwatch per milestone is supported.

## Installation (VS Code CMD, after V44)
```
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V45_RUN_FIRST_DISPLAY_TIMER.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v45-run-first.cjs
node tests\test-v45-run-first.cjs
npx.cmd tsc --noEmit
```

The installer preflights files and creates `.before-v45.bak` backups. The test does not require the relay to be running and will not collide with the prior server on port 8787.

## Test
1. Keep local relay open (restart after patch), hard-refresh `http://localhost:8787`.
2. On 5K Current Move, optional connect HR monitor and start the new run stopwatch; verify count-up on **both** phone and laptop while the link is enabled.
3. Stop run; confirm the time is offered but not saved as a full 5K until **I actually ran the complete 5K distance** is checked.
4. Check a non-5K guided workout still offers normal countdown. Pause/resume; verify laptop follows it after using SEND TIMER TO DISPLAY.
5. Verify Coach, checklist, recording, other tools and normal goal flows remain accessible.

Tests only verify code, syntax, and safety conditions. A successful `tsc` and live-device test are still necessary.
