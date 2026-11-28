# GOAL’D IN V38 — Clear Membership + Navigation

Small, display-only source patch. Does not change RevenueCat, subscriptions, Supabase migrations, entitlement checks or existing paid access.

## Changes

- **YOU** header button stays visible, inside the iPhone/Android safe area, returning to YOU. Supports known V29 or V37 membership headers.
- FREE/PLUS matrix comes near the top, with clear ✓ and ✕ for available functions. The advanced, unverified PLUS features are under a collapsed **COMING TO PLUS / NOT AVAILABLE YET** section.
- Shows compact **FREE**, **COMPLIMENTARY PLUS · VERIFIED**, or **MEMBERSHIP CHECK UNAVAILABLE** based on the *server-verified* account response. REFRESH remains tappable, and ID/expiry details are available with **ACCOUNT DETAILS**.
- Hides the optional feedback questionnaire until tapped, to reduce clutter. Existing saved answers remain intact.
- Changes the YOU screen's always-visible **♛ PLUS** navigation pill to **♛ PLANS**. This is not a verified access indicator and never was. A tester is NOT granted PLUS just by installing an iOS or Android test build.

### Install (VS Code CMD)

Save the ZIP in Downloads, then:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V38_CLEAR_MEMBERSHIP_NAV.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v38-membership-nav.cjs
node tests\test-v38-membership-nav.cjs
npx.cmd tsc --noEmit
```

Requires one of the known V32–V35 comparison versions and current PLUS verification component. Stops BEFORE changing source files when an unexpected version or custom change is detected. Files are backed up to `.before-v38-membership-nav.bak`. Does not overwrite the backups on rerun.

### Device verification

Open YOU > ♛ PLANS. The back control must work even when the screen opens directly. The comparison must appear near the top. Toggle planned features, account details, feedback survey. As an account with no grant, verify GOAL'D IN FREE. As a gifted account, verify COMPLIMENTARY PLUS · VERIFIED. Both must retain existing functionality. The user-visible status may show an error on network failure rather than falsely claiming no PLUS.

The iPhone/Google Play test builds need a new EAS build and submission; Metro updates only the local development app. The patch does not support paid checkout; the $7.99/mo price is still proposed.
