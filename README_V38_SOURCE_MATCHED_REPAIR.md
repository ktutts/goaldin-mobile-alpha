# GOAL'D IN V38 — source-matched repair

## What went wrong
The original V38 installer was deliberately conservative: it expected one of the original V32–V35 comparison snapshots. Your actual `FreePlusComparison.tsx` had a later/custom **Live HR zone session summary** row, so the installer stopped before editing source. Your local `npx.cmd tsc --noEmit` still passed because the earlier working source remained unchanged.

## What this repair does
This package is matched to the four exact source files you supplied in `GOALDIN_V38_SOURCE_CHECK.zip`. It will:
- Keep the `Live HR zone session summary` row and its **PLUS TESTING, foreground/compatible BLE monitor** limitation, rather than silently deleting it.
- Put a persistent, safe-area-aware `‹ YOU` back button above the scrolling Memberships page.
- Bring the short FREE vs PLUS checklist up near the top, with planned benefits hidden until expanded.
- Compress verified membership status; preserve verification from `getVerifiedPlusStatus()`, refresh, expandable account/expiry details, and account identity.
- Collapse optional feedback while preserving save, update, and delete operations and existing saved choices.
- Rename the ALWAYS-SHOWN `♛ PLUS` page shortcut to `♛ PLANS` without changing entitlement logic.

**No changes** to billing, RevenueCat SDK keys, actual access gates, Supabase tables, goal data, BLE code, or user permissions. The matrix describes current capabilities, not an access enforcement mechanism. The user-supplied HR testing row is kept as a limited-testing description, not independently verified by this patch.

## Install — VS Code CMD terminal

Save `GOALDIN_V38_SOURCE_MATCHED_REPAIR.zip` to Downloads, then run these lines from the live project:

```cmd
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V38_SOURCE_MATCHED_REPAIR.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v38-source-matched.cjs
node tests\test-v38-source-matched.cjs
npx.cmd tsc --noEmit
```

The patch first compares all four source files to your uploaded snapshot. **If any differ, it stops without changing them.** When it proceeds, it creates `.before-v38-source-fix.bak` files for all four changed source files. Never delete those backups until after device testing. Do not run the old `patch-v38-membership-nav.cjs` again.

## Device checks

1. Open YOU → `♛ PLANS`; the membership page should show a safe `‹ YOU` control and short verified status near the top.
2. Check FREE vs PLUS matrix; confirm the limited `Live HR zone session summary` row remains and planned features expand separately.
3. Expand Account details; test REFRESH on an actual free and complimentary Plus account. TestFlight/Play testing alone does not unlock Plus.
4. Expand the feedback survey, save/modify/delete feedback as appropriate; no automatic submission.
5. Return to YOU via the back control; it should work even when the page was opened directly.

The updated page appears in a local dev session after a Metro reload; existing installed iPhone/Android testing builds require new EAS builds to receive the changes.
