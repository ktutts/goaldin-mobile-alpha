GOAL'D IN V49C2 — Coach knowledge and release readiness
Source: GOALDIN_V49C1_SOURCE.zip. Six source-matched files. No database migrations or native configuration changes.

INSTALL in Windows Command Prompt from project root:
node tools\install-v49c2.cjs
node tests\test-v49c2.cjs
node tests\test-v49c1.cjs
node tests\test-v49b.cjs
node tests\test-v49a.cjs
node tests\test-v48.cjs
node tests\test-v48a.cjs
node tests\test-v48b.cjs
npx.cmd tsc --noEmit

SERVER: Verify the intended Supabase linked project and existing JWT settings before deploying. Do not disable JWT verification to troubleshoot. Deploy BOTH functions using your existing authenticated CLI configuration:
npx.cmd supabase functions deploy goal-coach
npx.cmd supabase functions deploy plan-goal
No migrations or new secrets. The shared catalog module is bundled with each function. Test signed-in requests after deployment. Restore backed-up sources and redeploy both if rollback is needed. Previous clients remain compatible with the existing request/response schemas. Deployment affects existing testers; test in staging first if available.

CATALOG MAINTENANCE: Source of truth is packages/zoned-in-engine/core/workoutCatalog.ts. After catalog changes, regenerate and commit the server snapshot: node tools\sync-v49c2-workout-catalog.cjs. Verify via --check or the V49C2 test. Redeploy both functions. The generated catalog contains public app capabilities only.

SCOPE: Relevant Coach requests use a server-owned public catalog with nine examples and four training purposes. Heuristic relevance selection is conservative, not an AI intent classifier. Existing user response schemas, auth paths and privacy logic are preserved. Incoming client trainingCatalog is discarded. This patch adds knowledge, not automatic workout creation, sync, sharing, production casting or a standalone ZONED IN app.

LOCAL TESTS PASSED: V49C2 (mock handlers, prompt routing, catalog sync, check-in auth, client-catalog rejection), V49C1, V49B, V49A, V48, V48A, V48B, V42 check-ins, V17 move truth. Pure guidance strict TypeScript passed. Full Deno check requires remote Supabase module/runtime; full Expo check needs installed project dependencies. No live AI requests, database writes or deployment performed.
OLDER TEST DEBT: These tests failed on the untouched V49C1 source as well as patched source: test-program-quality.cjs (missing test helper), test-coach-journey-v16.cjs (old feedback copy), test-contextual-move-assist-v20.cjs (mock missing catalog import), test-contextual-timer-policy-v21.cjs (old UI source assertion), test-contextual-checklist-v22.cjs (old CTA assertion). Do not treat these as resolved; review behavior and update fixtures before release signoff.
