GOAL'D IN V49G — FREE / PLUS VALUE
Source baseline: verified V49F2, reconstructed from your V49C2 current source and V49D/E/F1/F2 installers.

INSTALL (Windows CMD):
  cd /d C:\Projects\goaldin-mobile-alpha
  powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V49G_FREE_PLUS_VALUE.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
  node tools\install-v49g.cjs
  node tests\test-v49g.cjs
  node tests\test-v49f2.cjs
  node tests\test-v49e.cjs
  npx.cmd tsc --noEmit
  npx.cmd expo start --dev-client --clear

WHAT CHANGES
FREE: goals and paths, quick workouts, timers, basic Coach, Circle, device connections, saved/received program playback, sharing, raw history and recovery logging remain available. PLUS: new advanced stage authoring gate and private 7/30-day training summaries; existing resource comparison and foreground HR session summary remain. Gate uses the existing plus-access authenticated server result, not a client override. It expires after 15 minutes or entitlement expiration and clears when leaving screen, backgrounding or changing account. A running workout is never gated. Saved workouts/history are not deleted. Quick duration adjustment before launch remains free. Existing advanced stage authoring now requires PLUS, so complimentary tester access needs a verified RevenueCat grant. Test both access states using real accounts.

No billing activation, SQL, native dependencies or server changes. Proposed price $7.99, no checkout. AI quota enforcement, deeper adaptive Coach, cloud history, automatic recovery analysis and purchase flow still pending. This is a local UI entitlement boundary, not new server enforcement of AI usage. Apple Watch kit untouched; physical native pilot deferred.

TESTS: verify FREE can do quick workouts, run imported/saved programs, share, log history and recovery. Verify advanced editor requests PLUS; verify complimentary or subscribed account opens editor and insights; verify expired/no entitlement or unavailable verification leaves free paths usable; change accounts, background and return; confirm no workout interruption. Check 7/30-day summaries use actual saved activity and reported recovery. No health data is sent by the new summary.

QA: source-matched installer, repeated install, policy and summary unit tests, TS/TSX syntax and V48/V49 regressions locally. Full app TypeScript requires installed Expo deps, real RevenueCat membership and device UI verification required. Two older V38 tests expect the replaced text crown in the unchanged YOU page, and legacy V32 membership assertions were previously failing; not a new regression. V49C2 test requires the prior sync tool, omitted in current-source snapshot but recovered from earlier patch for local verification.
