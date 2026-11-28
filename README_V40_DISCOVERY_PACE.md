# GOAL’D IN V40 — Discovery & Wearable Pace Parity

## Why
The historical trail Discovery is evocative, but the current app largely sends people to generic search results. V40 gives them an opt-in route to find **real places, classes, and guides** using an optional city/area, without pretending an AI suggestion is a verified listing.

Health Connect can already save the manual TODAY pace (PUSH / STEADY / LIGHT), but Apple Health only displayed readings. V40 makes both mobile platforms use the same `getCapacityForDate` / `upsertCapacity` workflow for **user-chosen** pace, and clarifies the Android read-permissions UI.

## What is and isn't included
- Discovery now offers **FIND A REAL WAY TO DO THIS** next to the idea, with manual Google Maps or web search. Searches launch only on tap; public results must be verified by the user. The user's device location is not obtained by this feature.
- iOS Apple Health shows the same optional PUSH / STEADY / LIGHT TODAY pace choice as Android; it saves only that choice to the existing capacity service.
- Shared capacity lookups now use the local calendar date (matching manual TODAY saves), instead of silently switching at UTC midnight.
- Android labels a previously-granted permission correctly and explains the difference between a chosen pace and health readings.
- Both explain that supported TODAY Coach check-ins may use the manually selected pace. **Raw Health Connect / Apple Health measurements still stay on device and are not transmitted to Coach.** A future opt-in health-data handoff requires separate backend, privacy, and end-to-end work.
- No native libraries, Supabase schema, RevenueCat, purchase state, or Circle sharing changed.

## Install from Downloads (VS Code CMD terminal)
```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V40_DISCOVERY_HEALTH_PACE.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v40-discovery-pace.cjs
node tests\test-v40-discovery-pace.cjs
npx.cmd tsc --noEmit
```
The installer stages all four replacements before writing. It refuses to overwrite unexpected source differences and creates `.before-v40.bak` backups for each modified file. It does not include any `.env` or credentials. On success, reload your emulator with Metro and test Discovery, Apple Health on a *real iPhone* in a future TestFlight build, and Android Health Connect on a supported device.

## Next engineering work
- A single TODAY Coach context card for sleep, resting heart rate, HRV, and selected pace, with source, reading age, missing-data behavior and a **one-time, explicit health-data sharing decision**.
- Implement and review the server handoff, retention policy and entitlement handling before claiming Coach has access to readings.
- Let Discovery select actual, independently verifiable places/opportunities in the app (not just links to public web search), with user approval before creating a Path or invitation.
