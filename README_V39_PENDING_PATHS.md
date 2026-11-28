# GOAL'D IN V39 — Pending Path Invitation Visibility

A minimal repair for the Circle status row that previously sounded clickable but only switched a section far below the fold.

- The row now opens a focused, safe-area-aware status dialog.
- Each pending **Path invitation** names the recipient and goal, the requested type of help, and allowed visibility after acceptance.
- Includes a **Cancel this invitation** option with confirmation. This uses the app's existing `remove_goal_teammate` RPC; it does not remove a Circle friendship or Inner 5 membership.
- Incoming Path invitations, Inner 5, Network, posts, RevenueCat, and goal data remain unchanged.
- This is **not** a replacement for the goal-first Invite People design discussed separately. Inviting a brand-new person directly to a Path may require a deliberate server-side permission update.

## Install (VS Code CMD)

1. Save ZIP to Downloads.
2. Run:

```bat
cd /d C:\Projects\goaldin-mobile-alpha
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%USERPROFILE%\Downloads\GOALDIN_V39_PENDING_PATH_INVITES.zip' -DestinationPath 'C:\Projects\goaldin-mobile-alpha' -Force"
node tools\patch-v39-circle-pending.cjs
node tests\test-v39-circle-pending.cjs
npx.cmd tsc --noEmit
```

The patch fails closed if the Circle source does not match its known V37 structure, and makes a backup before changing the source.

## Test

In Android emulator, open Circle and tap **N sent Path invites · VIEW**. The pop-up should list the pending goal-specific invitations and show a working Close button. The real iOS and Play testing builds will need a new signed release to pick up this change.
