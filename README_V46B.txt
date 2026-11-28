GOAL'D IN V46B - SOURCE-MATCHED ACTIVITY CLOCK
Based on GOALDIN_V45_SOURCE_CHECK.zip. Full replacements, not text-anchor patches.
Stop Expo and local relay before installation. Extract ZIP into project root, then run:
node tools\install-v46b.cjs
node tests\test-v46b-activity-clock.cjs
npx.cmd tsc --noEmit
Stop on any error. Existing crown asset is unchanged. No SQL, native dependency, or build config changes.
Backup: backups\v46b-original\ (three original source files). To roll back, copy those files to their original relative paths. Restart Expo and relay after changes.
Test: link laptop before starting run, check 5-4-3-2-1, cancel during preparation, restart, stop, reset, restart. Test a normal timed workout separately. Do not confirm a test run as a real 5K.
Only simulated BPM is shared, as before. No external fitness app integration or GPS included. Local relay is development-only loopback, not a public service. Full project typecheck and emulator behavior must be verified locally.
