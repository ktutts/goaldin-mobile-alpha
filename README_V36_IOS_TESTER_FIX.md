# GOAL'D IN V36 — First Real-iPhone Tester Fixes

Small source-only patch to current GOAL'D IN V35/V31/V30 app; it does **not** replace whole screens or touch billing, Supabase, subscription permissions, or your private data. A backup is made before editing each file.

## Verified fixes from tester feedback
- **Say It:** shows listening state, handles microphone/speech permission failures, and reports recognition errors rather than silently appearing broken. Actual iPhone speech recognition still needs a live test.
- **Discovery:** safe top inset and reliable BACK: first return to Discovery choices, then TODAY instead of a history-dependent tab. Gold category words stay on one line, white explanatory text wraps.
- **Inner 5:** add-person modal takes the iPhone's top and bottom safe-area insets into account.
- **Send a Push:** keyboard-aware modal, explicit DONE TYPING, keyboard dismissal does not silently discard the draft, and CANCEL remains available.

**Not claimed fixed:** a one-off crash during goal creation (needs TestFlight crash log and steps to reproduce); any other back button elsewhere in the app; live device-level speech recognition; Apple push notification delivery; new PLUS entitlement gates. These remain separate checks.

## Install (VS Code CMD)

Download ZIP to Downloads. Make sure your current local source has V30/V31/V32/V35 installed. Then:

```bat
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V36_IOS_TESTER_FIX.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v36-ios-tester-ux.cjs
node tests\test-v36-ios-tester-ux.cjs
npx.cmd tsc --noEmit
```

The installer is fail-closed if a source anchor differs; it will not overwrite your existing app source wholesale. Backups end in `.before-v36-ios-qa.bak`. Do not re-run the installer if already applied.

## Real-device checks

After next TestFlight and Play internal-testing builds: Create a goal with typed entry; test Say It and iOS speech permissions; open Discovery from YOU and TODAY, choose CONNECT, use back; open Inner 5; type a supportive push note with keyboard open, dismiss keyboard, then send and verify receipt. Check TestFlight → Feedback → Crashes for previous goal-creation crash.

**Do not assume Metro refresh updates real TestFlight or Play-installed apps.** New signed builds and test-track distribution are required. Increment iOS build number above 3 and Android version code above 6 (or above the highest uploaded codes).
