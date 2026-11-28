# GOAL’D IN V44 — Local display countdown + branded crowns

The emulator already connects to the laptop development relay, but the countdown
can appear frozen or mismatched when the viewer calculates its time using an
absolute `endAt` timestamp from an Android emulator. V44 uses the **phone's
published remaining whole-workout seconds** and the **laptop relay's receive
clock** for countdown interpolation. The browser refreshes continuously,
indicates pause/finish, and displays OFFLINE if the app stops publishing.

V44 also replaces generic Unicode crown glyphs and the generic Circle SVG
fallback with the existing official GOAL’D IN metallic crown. This covers
Workout Live, the group layout demo, Circle's level/share indicators, the YOU
PLANS link, the membership comparison, legal agreement header and local TV
viewer. Existing branded crowns elsewhere remain untouched. Text-only shared
Circle posts use "GOAL’D IN Level" instead of a non-branded crown emoji.

No new native packages, SQL, billing or public connections. Local relay stays
**127.0.0.1 only**; it transmits the workout timer and optional simulated BPM,
not real BLE data. Multi-person joining and casting remain future work.

## Install (VS Code CMD)

Download `GOALDIN_V44_TV_TIMER_BRAND_CROWNS.zip` into Downloads, then:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V44_TV_TIMER_BRAND_CROWNS.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v44-timer-crowns.cjs
node tests\test-v44-timer-crowns.cjs
npx.cmd tsc --noEmit
```

The installer stops without changing the source if unexpected code is found. It
makes a `.before-v44.bak` backup for each affected file. It requires the **V38
PLANS button** to be installed already. Do not re-run it after success.

### Display test

1. **Stop the old relay** (`Ctrl+C` in the terminal running it).
2. Start the updated relay: `node tv-preview\local-relay.mjs`
3. Reload `http://localhost:8787` in the laptop browser using `Ctrl+Shift+R`.
4. In the emulator, open the milestone's **Workout Live** and tap **SEND TIMER TO DISPLAY**.
5. Start a session. During the five-second preparation countdown the workout
   has not started; after GO, the laptop and the phone's **WORKOUT TIMER** should
   show the same remaining workout time (typically within 1 second).
6. Pause and resume. Verify the TV state follows and the official gold crown
   appears in its header.

This is a development-only test. The `node tests...` check uses local 127.0.0.1:8787;
stop any already running relay first. Device testing is still required.
