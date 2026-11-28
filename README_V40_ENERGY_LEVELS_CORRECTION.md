# GOAL'D IN V40 — Energy wording correction

The V40 health patch inadvertently returned to PUSH / STEADY / LIGHT. This correction restores the prior user-facing **HIGH ENERGY / OKAY ENERGY / LOW ENERGY** choices on Android and iOS. It preserves internal `high`/`medium`/`low` data values so saved TODAY settings and Coach capacity references remain compatible.

Includes V40 Discovery search / permissions improvements unchanged. Can be run whether V40 has already been installed, or has not yet been installed. Requires the expected source layouts and stops on mismatches.

## Install using VS Code CMD

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V40_ENERGY_LEVELS_CORRECTION.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v40-energy-aligned.cjs
node tests\test-v40-energy-aligned.cjs
npx.cmd tsc --noEmit
```

Backups made (`.before-v40.bak` by original V40 and `.before-v40-energy.bak` by correction). No SQL, new dependencies, server changes, or new health-data transmissions. This does not complete Coach's live use of wearable readings.
