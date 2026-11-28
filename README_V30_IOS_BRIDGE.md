# GOAL'D IN — iOS RevenueCat Identity Bridge (V30 candidate)

Additive, **one source-file** patch for the existing V29 install. Built against the installed V28 RevenueCat bridge, preserving Android behavior. It does not add subscriptions, checkout, app permissions, native dependencies, migrations, or functions. No secrets or `.env` files are included.

## Before installing

- Ensure `C:\Projects\goaldin-mobile-alpha\.env` contains `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY=` with the **App Store PUBLIC SDK key** (typically prefixed `appl_`). Keep Android's existing public key and all other environment variables unchanged.
- The Apple `.p8` key and RevenueCat secret REST API key must **never** go in Expo `.env` or in this patch.

## Install (VS Code terminal — CMD)

Save the ZIP into Downloads. Then run from your live project:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
copy lib\plus\revenuecatClient.tsx lib\plus\revenuecatClient.tsx.before-ios-revenuecat.bak
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V30_IOS_REVENUECAT_BRIDGE.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tests\test-v30-ios-revenuecat.cjs
node tests\test-v28-plus-access.cjs
npx.cmd tsc --noEmit
```

A `.bak` file outside app code is an easy rollback. If V28 tests or TypeScript check show errors, stop and send the errors before building.

## How it works

- iOS: `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` initializes Purchases only **after** the existing legal gate and user sign-in. Uses the actual Supabase UUID as the RevenueCat App User ID.
- Android: unchanged `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` (or existing `EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY`) and login path. No changes to Android billing.
- Web and platforms with no SDK key: skip RevenueCat SDK calls.
- PLUS availability continues to be checked by the existing authenticated Supabase `plus-access` function. A client-side flag is **not** used to grant PLUS.

## IMPORTANT for TestFlight cloud builds

Local `.env` saves are **not a guarantee** that the key will reach EAS cloud build. Verify that the **production** environment in your existing Expo EAS project has `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` configured as **Plain text**, alongside the Supabase URL and public anon key and any other existing production env vars. Configure via the Expo dashboard under your existing project → Environment variables, or via EAS CLI. This is a **public SDK key**; never enter secret API keys there.

Do not change the `eas.json` production environment or regenerate your project without checking the currently working settings. Before submitting another TestFlight build, increase `expo.ios.buildNumber` above the already approved `2` (confirm latest build number first). No Expo build was run by this patch, and no TestFlight deployment was performed.

## Testing on a real iPhone

With a new TestFlight build installed, use a personal GOAL'D IN account, accept the legal terms, visit Memberships, and check that RevenueCat shows that same Supabase account ID as a customer. Give that exact ID a promotional `plus` grant in the existing RevenueCat project. Tap `REFRESH MY MEMBERSHIP` and confirm `COMPLIMENTARY PLUS`. Then test logout/login and FREE account behavior. A purchase is not needed for a gift grant.

If a TestFlight build reports FREE when it should be PLUS, inspect the RevenueCat customer ID / account ID match, the EAS iOS key, and Supabase `plus-access` logs; do not override the server check.

## Scope and status

Source syntax and a local simulated identity regression test were checked in the patch environment. Full project typecheck / actual iPhone behavior must be verified in your own installed project. Android emulator BILLING_UNAVAILABLE is a separate Google Play billing configuration issue and is not fixed by this patch.
