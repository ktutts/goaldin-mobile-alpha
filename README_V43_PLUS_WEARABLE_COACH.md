# V43 — PLUS: User-controlled wearable-informed Coach (first working phase)

**FREE stays unchanged:** all three daily reports, self-reported energy (HIGH / OKAY / LOW), recovery and Coach suggestions still work without a wearable.

**Wearable-agnostic approach:** Data can originate from compatible brands and apps via Apple Health or Health Connect, not just one manufacturer's watch. Existing GOAL'D IN Bluetooth heart-rate support uses standard BLE Heart Rate service 180D / measurement 2A37, including compatible Polar chest straps. The live-BLE workout feed is **not** newly sent to Coach by V43; a separately consented workout-summary handoff will follow. Not all devices export their data or proprietary metrics, and no universal 'connect any wearable' claim is made.

**Wearable-agnostic approach:** Data can originate from compatible brands and apps via Apple Health or Health Connect, not just one manufacturer's watch. Existing GOAL'D IN Bluetooth heart-rate support uses standard BLE Heart Rate service 180D / measurement 2A37, including compatible Polar chest straps. The live-BLE workout feed is **not** newly sent to Coach by V43; a separately consented workout-summary handoff will follow. Not all devices export their data or proprietary metrics, and no universal 'connect any wearable' claim is made.

**PLUS first phase:** After the user separately grants read access and taps the read button in Apple Health / Health Connect, they can select individual available measurements (no default selected). Press **REVIEW WITH COACH**. The app checks their actual, server-verified PLUS entitlement, puts only those readings in temporary in-memory state (15-minute expiry), and opens TODAY's time-appropriate check-in. There the user sees exactly what was selected and can remove it, or press **SAVE & ASK COACH** to send it with the real goals and Current Moves already supported by V42. Entitlement is verified again immediately before sending. No silent syncing or automatic goal changes. Raw readings are not saved in the check-in's local note/history cache; the AI reply can discuss them and the reply itself is cached by existing app behavior.

Coach is prompted to consider reported energy, goals, readings, and training history, and make a suitable optional challenge or recovery-supporting suggestion. A low HRV or recovery number alone does not diagnose disease or prove unfitness, nor is a high score automatic clearance for intense exercise. Optional research links in the Coach response UI: CDC sleep, ACSM sports nutrition, and NATA hydration. These are general evidence resources, not individual prescriptions. No invented references.

**IMPORTANT LIMITATIONS:** The first version is user-initiated, not live coaching, and does not integrate previous strap workout-zone summaries into the AI Coach. A strap measures heart rate, not direct metabolic rate, VO2max or lactate thresholds. The first version is user-initiated, not live coaching, and does not integrate previous strap workout-zone summaries into the AI Coach. A strap measures heart rate, not direct metabolic rate, VO2max or lactate thresholds. This is NOT direct WHOOP integration, WHOOP Recovery score import, continuous wearable sync, server-enforced wearable-only tier or personalized trend analysis. Direct WHOOP requires its OAuth developer credentials, secure token storage, production integration, review, and real device tests. Apple Health sleep currently reports *records/stages count*, NOT verified hours slept; Android Health Connect sleep session duration is not total sleep time. Always show source/time and avoid HRV cross-device comparisons (RMSSD vs SDNN).

## Install in VS Code CMD

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V43_PLUS_WEARABLE_COACH.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v43-plus-wearable.cjs
node tests\test-v43-plus-wearable.cjs
npx.cmd tsc --noEmit
```

**Prerequisites:** V42 all check-ins + V40 corrected HIGH/OKAY/LOW ENERGY on both health screens. The installer preflights all four existing sources, creates `*.before-v43-plus-wearable.bak` backups, and refuses unknown source or duplicate file collisions. It creates just two support files. No SQL, secret keys, new dependencies or billing changes.

**Test on physical devices:** On the existing wearable screen, read data first; select one available metric; verify FREE is prompted to see PLANS; verify true PLUS (including complimentary) opens TODAY. On TODAY confirm the chosen data is displayed, tap **DON'T SHARE** and verify Coach receives nothing; then repeat and Ask Coach, verify a contextual response and research links. Retry on missing data, stale records and disconnected permissions. Apple Health may not work in iOS simulator; Health Connect may show empty data in emulator. Install affects local source, *not* already distributed Android/iOS builds. Full EAS builds are required for testers.

**Privacy:** Selected readings temporarily reside in JS memory and are sent to the existing Supabase Coach endpoint only after ASK COACH. That endpoint processes them with the configured AI provider. Existing Coach responses may be cached locally. The V43 patch does not persist the raw wearable values locally, upload them elsewhere, or share with Circle. As always, audit production logs and privacy policy before release, especially Apple Health/Health Connect data use and PLUS gating. The app currently has a client-side PLUS check; true server-side enforcement for wearable-specific requests requires a separate Supabase verification change before commercial launch.
