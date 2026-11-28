# GOAL'D IN V32 — FREE vs PLUS comparison + old goal reminder cleanup

**Target:** Existing V31 project with V29 membership back fix and V30 iOS RevenueCat bridge.
**Scope:** Source-only change. NO SQL, no secrets, no native dependency, no checkout, no subscription activation.

## Install in your usual VS Code CMD terminal

1. Download `GOALDIN_V32_FREE_PLUS_AND_REMINDERS.zip` to Downloads.
2. Paste:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V32_FREE_PLUS_AND_REMINDERS.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v32-membership-reminders.cjs
node tests\test-v32-membership-reminders.cjs
npx.cmd tsc --noEmit
```

The installer refuses unexpected source; it saves `.before-v32-membership-reminders.bak` copies before changing the three existing files.

## Test with your emulator before making a new Play/TestFlight build

- Open FREE & PLUS: see two clearly labeled columns and separate "planned" vs "available now" benefits.
- Open YOU → notifications bell: under Circle notifications, see **GOAL REMINDERS ON THIS PHONE**. Press **STOP THIS REMINDER** only for outdated alarms (e.g., Cold Exposure). Confirm and refresh.
- Verify current-goal reminders, workouts, meals and Circle messages were not disabled.
- Close/reopen app. Completed/archived goal reminders are still reconciled automatically. For deleted goals or old formats, use the individual stop controls rather than assuming a missing database record means deletion.
- Repeat on each phone where old alarms appear; schedules are device-local.

This patch intentionally does **not** automatically delete title-only/untagged alarms; it offers them for specific user-confirmed removal if they match the old GOAL'D IN goal reminder format. It never cancels all notifications. If a stale notification is a remote push from Supabase rather than a device-local alarm, collect its exact text/time to diagnose separately.

**Important**: The patch changes local source only. Existing Play Store/TestFlight testers won't see this until the next builds are distributed.
