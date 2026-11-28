GOAL'D IN V47AB — Standalone LIVE + filtered HR discovery
Source candidate for existing V47 Purpose Workouts installation.

INSTALL (Windows CMD, project root):
1. Finish/reset any active workout, stop Expo and the local relay.
2. Extract ZIP into C:\Projects\goaldin-mobile-alpha.
3. node tools\install-v47ab.cjs
4. node tests\test-v47ab.cjs
5. npx.cmd tsc --noEmit
Stop on any error. Backups of edited sources are stored as .txt under backups/v47ab-<timestamp>.
No SQL changes. No new native packages. Native permissions and physical-device behavior are not validated.

TEST:
- TODAY > Smart Tools > LIVE: no goal needed. Choose stopwatch, countdown (seconds), or intervals (work/rest seconds and rounds). Set optional purpose. Countdown, pause, resume, finish, reset. No background voice guarantees or session persistence in this prototype.
- Optional HR target: reuses existing target storage. Connect a sensor advertising Bluetooth standard Heart Rate Service. Last-used compatible device appears first. A connected device must produce actual measurements before its color changes; stale values are cleared after ten seconds. Demo is development-only and never recorded.
- In goal workspace: scan uses the same strict filter, without altering goal timers or their workout logic. Legacy HR screen scanner is updated if its import matches; installer warns otherwise. Devices not advertising the service can be omitted even if otherwise compatible.
- Apple Watch, Pixel Watch, Garmin and Oura guidance and link to existing Health Data screen. No new watchOS/Wear OS integration or fix to native HealthKit/Health Connect permissions in this release. Existing Health Data screen remains unchanged.
- Android emulator only: node tv-preview\local-relay.mjs, browser http://127.0.0.1:8787. Link from standalone LIVE. Sends timer and optional simulated HR/zone only. Interval display shows total workout time; phone shows stage. No real HR sharing or trainer multi-user broadcasting. Existing relay remains loopback-only.
- Standalone results are not saved; goal-linked recording is unchanged. Do not rely on prototype for critical workout monitoring. Audio, BLE, foreground/background and actual rendering need real device testing.

Tests: isolated installation using recovered V47 milestone source, representative TODAY screen, placeholder dependencies, TypeScript syntax/transpilation, deterministic clock math and static privacy guards. This is not a complete project type check, hardware test, or native build. The exact current TODAY/legacy screen and native config were unavailable.

Next: verify iOS entitlements and permission request in app/health-data.ios.tsx, Android Health Connect path, add shared production workout controller, saved templates, trainer authenticated sessions and display joining with explicit real HR consent.
