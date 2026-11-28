# GOAL'D IN V41.1 — Evening Daily Report

V41 correctly installed on TODAY, but showed its FREE report only in morning and midday check-ins. At night, TODAY shows the existing evening reflection. This small follow-up attaches the **same** FREE daily report to the evening reflection and preserves the special evening accomplishments and note.

- Users may report sleep, recovery and a manual wearable score in the evening without writing a note.
- Explicit **Save & Hear From My Coach** sends the report, alongside the person's energy choice and relevant goal context, to the existing Coach endpoint.
- Evening Coach context asks for practical recovery suggestions for **tonight** and an optional goal-specific approach for **tomorrow**, not a daytime workout at bedtime.
- Saving without asking does **not** send the daily report to Coach. The separate written evening reflection continues its established optional account sync; its future-coaching permission remains separate.
- Daily report remains private in device-local AsyncStorage (not encrypted), not an automatic device API transfer.
- No SQL, billing changes, native dependencies, or silent goal/schedule updates.

Run in VS Code CMD after downloading ZIP to Downloads:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V41_EVENING_REPORT_FIX.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v41-evening-report.cjs
node tests\test-v41-evening-report.cjs
npx.cmd tsc --noEmit
```

Installer stops if V41 is missing or the recognized TODAY layout changed; backup files `app/today.tsx.before-v41-evening-report.bak` and `lib/freeDailyReport.ts.before-v41-evening-report.bak`. Re-running after success says already installed.

**Verify in emulator:** Open TODAY > Evening; select sleep/recovery only; tap SAVE & HEAR FROM MY COACH; check tonight/tomorrow advice; confirm existing evening accomplishment/reflection UI and Save Without Coach still work. The TypeScript checker remains the final local verification.

**Note:** Tests cover syntax and expected connections, not live device or Supabase behavior.
