# GOAL'D IN V34 — FREE vs PLUS at a glance

Replaces only `components/plus/FreePlusComparison.tsx`, after V33. It displays one list of features with FREE and PLUS columns and checkmarks/X marks. Available features and planned PLUS extras are separate sections. **In the planned section, a check shows intent for that tier, not a working feature.** No subscriptions are turned on, no existing basic heart-rate tools are paywalled, no additional libraries or SQL changes.

## Install in VS Code CMD terminal

Download `GOALDIN_V34_FEATURE_MATRIX.zip` to Downloads. Then:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V34_FEATURE_MATRIX.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v34-feature-matrix.cjs
node tests\test-v34-feature-matrix.cjs
npx.cmd tsc --noEmit
```

The installer verifies the tested V33 comparison SHA and makes a backup named `components/plus/FreePlusComparison.tsx.before-v34-feature-matrix.bak`. Existing changes to the comparison are not overwritten. Re-running the patch after success is safe.

## Check on the emulator

Open YOU → FREE & PLUS. Verify the feature names, ✓ and ✕ under each tier, PLANNED section and the $7.99 proposed price. On small screens, feature names should wrap without pushing the marks offscreen. Current testing builds already installed on friends' devices won't update until the next Google Play/TestFlight release.
