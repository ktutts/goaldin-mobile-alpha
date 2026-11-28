# GOAL’D IN V49N — TODAY refined

Requires installed V49M REAL LIFE (exact source hashes). Two-file patch, with automatic backups of replaced source. Restores V49K TODAY visual baseline, keeps image cover and larger meal button, places compact expanding Quick Errand just below MY GOALS and GOAL IT. Original order: What Can Help, Next Meal, Look How Far You've Come. Earned Momentum retained below lookback; Quick Activities and recovery retained. No food library, meal plan, storage, notification logic, SQL, or native dependency changes. No geofencing yet.

Install from project root: `node tools/install-v49n.cjs`. Run `node tests/test-v49n.cjs`, `node tests/test-v49m.cjs`, `node tests/test-v49l.cjs`, `node tests/test-v49j.cjs`, `node tests/test-v49k.cjs`, `npx.cmd tsc --noEmit`. Restart Expo with `npx.cmd expo start --clear`. Verify closed and expanded Quick Errand and saved lists, TODAY scrolling, portrait on signed-in account and all meal actions. Stop if source mismatch; do not force.

Source-level tests only; native visual results and full project typecheck require actual project/device.
