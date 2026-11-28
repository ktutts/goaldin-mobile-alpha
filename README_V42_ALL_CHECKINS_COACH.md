# GOAL'D IN V42 — All Three Check-ins Coach

V41 already introduced FREE Daily Report for morning and midday; V41.1 added it to evening. V42 makes **all three check-ins capable of responding with Coach even when there is no typed note or manually entered recovery value**. The user must explicitly tap **SAVE & ASK MY COACH** / **SAVE & HEAR FROM MY COACH**. Nothing sends automatically.

- Morning: one practical recovery suggestion and a goal-aligned way to approach today.
- Midday: respect actual recorded Moves and schedules, suggest one recovery/energy step and one meaningful Current Move for the remaining day. Never infer that no logged Moves means no activity.
- Evening: a recovery step for tonight and an optional way to approach tomorrow.
- A tiny collapsed **OTHER CHECK-INS** link on TODAY allows testing/opening morning, midday or evening at any time, while only one main check-in card remains visible.
- All three show actual Coach responses and can continue conversation; no written note, recovery answer or wearable is required. If user enters sleep/recovery/wearable score, those data are sent only when ASK COACH is tapped.
- Existing selected energy (`HIGH / OKAY / LOW`) and relevant saved goals/moves are supplied to Coach with explicit request, with no automatic goal changes or Circle sharing. No new API connections.
- If V41.1 has not been installed, this bundle includes its source-matched installer and applies it first. Requires V41.

## Install on Windows VS Code CMD

Download `GOALDIN_V42_ALL_CHECKINS_COACH.zip` to Downloads, then:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V42_ALL_CHECKINS_COACH.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v42-all-checkins-coach.cjs
node tests\test-v42-all-checkins-coach.cjs
npx.cmd tsc --noEmit
```

## Test

On TODAY tap **OTHER CHECK-INS → MIDDAY** (works even in evening). With no typed note, tap **SAVE & ASK MY COACH**. Coach should reference only real recorded progress and goals, suggest recovery and something possible later today. Repeat on MORNING and EVENING. Make sure the existing SAVE ONLY option works, energy labels remain HIGH / OKAY / LOW, and no Move or schedule changes automatically.

## Safety and scope

Targeted source replacements only in `app/today.tsx` and `lib/freeDailyReport.ts`; backups are made before modifications (`*.before-v42-checkins.bak`). Installer refuses unknown file variations. It never changes SQL, native dependencies, billing, or Supabase function code. The generated report text and goal info are sent only upon explicit ASK COACH; notes and reports saved locally use existing unencrypted device storage. The evening's existing written-reflection sync still follows its earlier behavior. Live device and AI quality testing required; passing TypeScript does not prove those behaviors.
