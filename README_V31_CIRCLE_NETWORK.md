# GOAL'D IN V31 — Circle people-first Network (field-test patch)

This is an additive UI patch intended for the existing V30 project, not a full source replacement.

## What changes

- Keeps the gold **Circle of Strength / Inner 5** visually first and unchanged.
- Adds a bigger **MY NETWORK** area just below it, before the activity feed: real member avatars, horizontal discovery, expandable full people list, and one-tap person actions.
- Surfaces incoming **Inner 5** and **Network** connection requests in that area with ACCEPT and NOT NOW controls (using the already-existing secure Supabase functions).
- Shows pending outgoing connection requests explicitly.
- Adds a prominent **INVITE PEOPLE** entry: share your code, enter another person's 12-character code and request a connection.
- An accepted Network contact may be separately invited into the Inner 5; an additional approval is still required.
- Does not change existing goal/Path permissions, make connections automatic, create new database tables, or use any native dependencies.

This patch **does not** yet add universal/deep invite links, background push notifications, or automatic friend discovery. Receiving the shared code still requires pasting it into the app. It does not solve a server-side synchronization bug if one is present.

## Apply — VS Code CMD from your working project

1. Back up your whole working project or commit its changes first.
2. Download `GOALDIN_V31_CIRCLE_NETWORK_PATCH.zip` into Downloads.
3. Extract into the working project (adds `components/CircleNetworkHub.tsx`, `tools/patch-circle-network-v31.cjs`, and `tests/test-v31-circle-network.cjs`):

```bat
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V31_CIRCLE_NETWORK_PATCH.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-circle-network-v31.cjs
node tests\test-v31-circle-network.cjs
npx.cmd tsc --noEmit
```

The patch script verifies source anchors, fails closed if files differ, and makes `app\circle.tsx.before-v31-network.bak` before editing. It will not overwrite the Circle source if the backup already exists. Don't apply a full older `circle.tsx` over V30.

If the V30 safe-area YOU fix was not already installed, you can still apply that separately using its script; this patch deliberately preserves whichever current back-button implementation you have.

## Manual tests on both phones

1. Two signed-in accounts open Circle; one shares a code, the other enters it using **MY NETWORK → INVITE PEOPLE → CONNECT**.
2. Recipient sees the request without navigating to the bottom; ACCEPT makes both appear connected after refresh/reopen. NOT NOW should not create a connection.
3. From expanded Network, invite a connection into Inner 5. It must remain pending until accepted. Inner 5 is capped at five.
4. Attempt inviting an already-pending person twice; server should reject duplicates without crashing.
5. Tap a person. Existing advice, encouragement and share-a-Path controls should still work and preserve per-goal consent.
6. Verify Circle photos on Android and TestFlight iOS, privacy and error UI, and that FREE users can use basic connections.

No native rebuild is necessary in a V30 development build just for this patch. To deliver the patch to TestFlight/Google Play testers, **new signed iOS and Android builds are required**. Use a new iOS build number and a new Android version code, not 3/6 again.
