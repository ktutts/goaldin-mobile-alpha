# GOAL'D IN V41: Free Daily Report → Recovery / Energy Coaching

This source patch adds a voluntary daily self-report to **morning and midday TODAY check-ins**. It does not gate FREE coaching, read wearables automatically, grant PLUS access, send reports to Circle, or change goals/schedules automatically.

**Data:** user-selected qualitative sleep, recovery, and optional manually reported wearable score (0–100). Kept in AsyncStorage (device-local, not encrypted) with user ID and local date. The original note remains separate. When a person taps **SAVE & ASK MY COACH**, the combined note and report are sent to the already deployed `goal-coach` check-in endpoint as explicitly requested context. The existing Coach prompt already asks for useful, optional, recovery-conscious suggestions; V41's note also explicitly requests a practical recovery step and an energy-appropriate way to tackle today's goals. This is not a diagnosis or wearable validation. No new server deployment is required.

The health-data link opens the existing health screen. It does **not** automatically share wearable data. Any automatic health read-to-Coach bridge requires a separate opt-in integration.

## Install (VS Code CMD)

Download `GOALDIN_V41_FREE_DAILY_REPORT.zip` to Downloads.

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V41_FREE_DAILY_REPORT.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v41-free-report.cjs
node tests\test-v41-free-report.cjs
npx.cmd tsc --noEmit
```

The patch checks expected TODAY source anchors and makes `app/today.tsx.before-v41-free-report.bak`. It will refuse unexpected source shapes rather than overwrite changes.

**Test:** (1) choose energy HIGH/OKAY/LOW, (2) check sleep/recovery but leave note blank, (3) SAVE & ASK MY COACH and confirm helpful optional recovery and Current Move guidance, (4) reopen report and verify values, (5) save without asking and confirm nothing was transmitted, (6) confirm no goal was silently modified. Validate on emulator and real devices prior to release.

If the installer says `V41 STOP`, do not rerun until the source mismatch is reviewed.
