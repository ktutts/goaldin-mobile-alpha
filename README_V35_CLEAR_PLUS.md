# GOAL'D IN V35 — FREE & PLUS that makes sense

## Goal
A person should understand in seconds:
- **FREE ($0):** Goals, Paths, Current Moves, everyday Coach, Discovery, Inner 5/Network, timers, and the existing basic HR tools.
- **PLUS (proposed $7.99/month):** FREE plus one currently available *limited-testing* feature: comparing 2–3 selected public resource links. The distinctive paid experience is still being built.
- **COMING:** Adaptive coaching, advanced HR zone guidance, workout cues/insights, expanded Smart Tools, and guided Circle coordination. Planned items say `PLANNED`, **not** ✓.

This is an honest, easy-to-scan table: `FEATURE | FREE | PLUS`. It replaces **only** `components/plus/FreePlusComparison.tsx` and retains the existing PLUS tester access, account flow, V31 Circle, and V32 reminder changes. The code does not enable checkout, raise a paywall, change entitlements, update Supabase, add native libraries, or change HR access. Every feature name/status can be updated in one place as actual tools launch.

## Install from VS Code **CMD** terminal

Save `GOALDIN_V35_CLEAR_PLUS.zip` to Downloads and run:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V35_CLEAR_PLUS.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v35-clear-plus.cjs
node tests\test-v35-clear-plus.cjs
npx.cmd tsc --noEmit
```

The patch checks the expected V34 code, creates a one-time backup at `components/plus/FreePlusComparison.tsx.before-v35-clear-plus.bak`, and refuses to overwrite local changes. Running it again after success prints `ALREADY INSTALLED`.

## Verify
Open FREE & PLUS in the Android development emulator. Check the two tier cards and the 3-column feature list, scroll to **COMING TO PLUS**, and ensure all future rows read `PLANNED` rather than ✓. Confirm the PLUS-only live feature has `PLUS TESTING` next to it. A Metro reload tests the UI immediately; existing TestFlight and Google Play testers need a new release build.

**No $7.99 subscription is active** and no PLUS purchase is offered by this change. The upcoming paid value proposition must still be built and tested before launch.
