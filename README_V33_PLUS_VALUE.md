# GOAL'D IN V33 — FREE Is Useful, PLUS Goes Further

This is an **honest messaging/UI refinement** on top of V32. It changes only the small two-column comparison component and does not turn on billing or block any existing HR features. The FREE experience stays meaningful. The PLUS direction emphasizes adaptive coaching, advanced HR-zone guidance and genuinely helpful tools, with currently unshipped capabilities visibly labeled **PLANNED**. The verified public-link comparison is labeled **TESTING NOW**.

## Install in the VS Code CMD terminal

Download `GOALDIN_V33_PLUS_VALUE_COMPARISON.zip` into Downloads.

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V33_PLUS_VALUE_COMPARISON.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v33-plus-value.cjs
node tests\test-v33-plus-value.cjs
npx.cmd tsc --noEmit
```

The installer checks the existing V32 comparison, makes a `.before-v33-plus-value.bak` backup and replaces ONLY `components/plus/FreePlusComparison.tsx`. Re-running after success is safe. If the user has customized the comparison after V32, it refuses to overwrite it.

## Visual check

Open **YOU → FREE & PLUS**. Confirm each FREE/PLUS column is readable on the smallest test phone; each PLUS row is labeled either TESTING NOW or PLANNED. Under SMART TOOLS / HEART RATE, confirm this screen does not pretend the advanced HR features are complete or paywall the existing monitor code.

## Important

- V33 is a copy/positioning update, **not** a new feature release. Advanced HR workout guidance, adaptive Coach insights, and enhanced collaboration must be developed and tested before being labeled available.
- $7.99/month is **proposed**, not actively sold.
- Paid feature authorization stays with the existing RevenueCat/server code. Do not treat this comparison as an entitlement gate.
- Testers on Play Store/TestFlight won't see this until new builds are distributed.
