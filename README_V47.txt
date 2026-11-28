GOAL'D IN V47 — PURPOSE-DIRECTED WORKOUTS (internal test candidate)

Install only over the exact V46F screen/display source. Stop Expo and the local relay and finish any active/paused workout before installation. Extract this ZIP into C:\Projects\goaldin-mobile-alpha. Run:
  node tools\install-v47.cjs
  node tests\test-v47-purpose-workouts.cjs
  npx.cmd tsc --noEmit
Stop at first failure. Original files are saved as .bak in backups/v47-original. The installer verifies source and payload hashes before changing app files; no SQL or new native dependencies.

Restart Expo with npx.cmd expo start --dev-client --clear, press a. Restart relay with node tv-preview\local-relay.mjs in a second terminal. Refresh http://127.0.0.1:8787 with Ctrl+F5.

Changes:
- Choose clock from explicit Current Move title, not parent goal: running/rowing/walking/cycling/swimming distance actions use elapsed clock, explicit duration actions use countdown, intervals use existing guided timing when available and valid. Ambiguous instructions still need review; structured server workout schemas are not implemented.
- For explicit workout titles, request Coach guidance about purpose, equipment, effort and success. Ask Coach for a different session before starting, with optional preferences. Uses the existing Coach endpoint and existing approval/history mechanism; no automatic goal, schedule, or progress changes. Preserves original instructions and checked work on approved adjustment.
- Existing HR target picker, color feedback, official crown and demo-only Local Share are preserved. Generic activity display labels for distance stopwatch; real HR is not cast.
- Record actual distance/notes through the existing progress form, prefilled with measured elapsed time (distance remains user-entered, not assumed). Only explicit confirmed 5K running results use the specialized 5K form. Existing completion flow awards Path Stones; no automatic distance or completion claims.
- Regular connected workout clock includes reset and direct duration start; duplicate bottom active timer panel suppressed for connected workouts.

Live testing: in 5K goal ask Coach for a steady one-mile session, approve only if suitable, verify title and stopwatch; choose a rowing 2000 m Move and check row controls; choose a 20-minute row and check countdown; choose intervals and verify each work/rest stage; test pause/resume/reset, HR demo and laptop; record actual result; confirm Move separately. Test a non-workout checklist too. Coach output may vary. Existing approved sessions are not silently rewritten.

Automated validation: TSX parse/transpile, explicit-action classifier cases, V46F clock/sender/relay/browser regressions, HR rail and privacy, installer against exact recovered source. Audio structural tests in fixture use synthetic WAV, not actual voice playback. Full application TypeScript, real network Coach, actual sensors and emulator still need validation on user's PC. No GPS, Garmin, Strava, Concept2 or multi-member gym integration in this release. No new server deployment.
