# GOAL'D IN V30 — Circle YOU navigation touch fix

This is an intentionally narrow JS-only patch. It changes only the Circle screen's `← YOU` control, leaving the rest of Circle, Supabase, RevenueCat, Android, and iOS unchanged.

Symptoms: The back button is small/too high in the status-bar area and `router.back()` can do nothing when Circle has no history.

Fix: Use a top safe-area inset, give the control a >=48pt touch target and hitSlop, and navigate explicitly to `/you`. The app already has `react-native-safe-area-context` installed; no new native module.

### Install (VS Code CMD terminal)

Save this ZIP in Downloads, then run:

```
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V30_CIRCLE_YOU_BACK_FIX.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-circle-you.cjs
npx.cmd tsc --noEmit
```

The Node script checks all six original source fragments **before** changing anything. If they differ, it stops, rather than overwriting your current work. It creates `app/circle.tsx.before-you-fix.bak` automatically.

### Test

Android dev emulator: Reload Metro to test immediately.

TestFlight and Google Play installs: **They do not update from Metro.** This JS change needs a new EAS iOS and Android build/submission for your testers. The previous TestFlight build 3 and Play version code 6 will continue showing the old behavior until their next builds.

### Verification

Try tapping `← YOU` on a device where Circle was opened directly from a link as well as from YOU; it should consistently return to YOU.
