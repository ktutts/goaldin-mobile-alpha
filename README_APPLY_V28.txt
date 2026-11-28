GOAL'D IN V28 — REVENUECAT FAMILY & FRIENDS PLUS PATCH

This ZIP contains only the files changed after inspecting your uploaded V28 source.
It does NOT contain your .env, any SDK/API keys, Google credentials, or Android builds.

1. Back up C:\Projects\goaldin-mobile-alpha.
2. Put this ZIP in C:\Projects (drag it there in File Explorer).
3. In the VS Code CMD terminal, run:

   powershell -NoProfile -Command "Expand-Archive -LiteralPath 'C:\Projects\GOALDIN_V28_REVENUECAT_PATCH.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"

4. In the same terminal, run:

   cd /d C:\Projects\goaldin-mobile-alpha
   node tests\test-v28-plus-access.cjs
   node tests\test-v27-legal-feedback.cjs
   npx.cmd tsc --noEmit

5. Read V28_REVENUECAT_SETUP.md in the extracted project. It includes the V28
   legal-version SQL fix, the RevenueCat server-only secret setup, Supabase
   deployment, Android emulator rebuild, and gifting directions.

Do NOT publish paid subscriptions or grant paid-feature server access until
membership verification is working. GOAL'D IN FREE remains accessible.
