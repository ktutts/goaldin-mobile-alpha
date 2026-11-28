# GOAL'D IN V37 — Circle Invitation Links + PLUS Live HR Session Beta

**Small, additive source patch** for a GOAL'D IN project already running V31–V36. Does not make paid checkout live, add a database migration, replace the Inner 5, or require an additional native library. Work on the main development project, not a misplaced copy of `app` under `C:\Projects`.

## What V37 really changes

1. **Network invite with one-tap app link.** SHARE MY INVITE creates a mobile deep link to the installed GOAL'D IN Circle with a *12-character invite code prefilled*. The recipient still taps **CONNECT**. The other person then explicitly **ACCEPTS** in MY NETWORK. Text also includes the manual code when deep links fail (such as an older TestFlight build). Incoming Inner 5 requests retain their own separate approval. No goal, WHY, health metric or other private data travels in the link. New deep-link routing still needs testing on a Play/TestFlight build.
2. **PLUS live heart-rate zone session summary, limited test.** The existing FREE Bluetooth connection, BPM, manually selected range and visual zones remain FREE. In the heart-rate zones tool, a **verified** `plus-access` account can start a *foreground-only* observation of time spent in the user's chosen bands. It samples no more than once a second and only with fresh (≤3 seconds) real BLE readings. It shows optional simple pace guidance and a zone-time summary. **Not** workout programming, recovery analytics, verified physiological zones, automatic AI coaching, lock-screen alerts, or medical advice. No upload, saving or background data collection. A complimentary PLUS entitlement is valid.
3. **Membership clarity.** Available-now matrix shows limited PLUS HR session summary under **TESTING**; background voice prompts, deeper insights and other unimplemented items remain **PLANNED**.

## Install — VS Code CMD terminal

Download `GOALDIN_V37_CIRCLE_PLUS_FIELD_TEST.zip` into Downloads, then paste:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V37_CIRCLE_PLUS_FIELD_TEST.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v37-circle-plus.cjs
node tests\test-v37-circle-plus.cjs
npx.cmd tsc --noEmit
```

The installer creates `.before-v37.bak` copies of each edited source file, does exact-match safety checks, and is idempotent. It refuses to overwrite an unexpected or partially modified source. No secrets in this ZIP. Stop if the installer reports `STOP` and preserve your existing source.

## Real phone test sequence

**A. Circle link:** On Android/iPhone running *the newly built V37 app*, open Circle → MY NETWORK → INVITE PEOPLE → SHARE MY INVITE. Text the generated link. Open it on the second phone where GOAL'D IN is installed. Confirm it opens Circle and pre-fills the code, but does not auto-add anyone. Tap CONNECT; sender returns to Circle (or reopens) and accepts. Verify neither person is automatically added to Inner 5 or given goal access. Try manual-code fallback.

**B. HR:** On a phone with a BLE monitor, sign in as a complimentary PLUS tester. Open HEART-RATE ZONES, connect, set personally chosen zone bounds, start a zone session, move through bands if safe/appropriate, stop and verify observed time. Background/lock the app briefly: it must not count that interval as active. Disconnect: session stops. Repeat on FREE test account: live BPM still works; PLUS session button is unavailable. Refresh membership after RevenueCat grant.

**C. Reliability (no unverified promises):** Repeat first-goal creation 3 times with typed text and voice. Confirm iOS 'Say it', safe back navigation and 'Send a Push' keyboard handling from V36. For any crash, collect **App Store Connect → GOAL'D IN → TestFlight → Feedback → Crashes**, device/iOS and reproduction steps. This V37 patch does *not* claim the earlier crash has been identified or fixed.

### Before publishing

Run tests, TypeScript, and real-device QA. The current testers on TestFlight **0.1.0 (3)** and Play internal testing **version code 6** do **not** receive these JS changes from Metro. For new signed builds, check the highest codes first; use a higher unique build number on each store. Distribute only to testing tracks, not production. No SQL migration is included.

### Known limits

An app-scheme link only works if the app is installed and the OS routes it. It is not a universal HTTPS invitation link; those require app-link hosting, domain verification, and testing. Recipient must press CONNECT, sender must accept. Unfinished smart-coaching, streaming audio with screen off, paid checkout and crash diagnosis remain further work, not finished features.
