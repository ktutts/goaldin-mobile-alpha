GOAL'D IN V48 — PURPOSE WORKOUTS & PATH CIRCLES
Requires V47E installed. Run from project root:
  node tools/install-v48.cjs
  node tests/test-v48.cjs
  npx.cmd tsc --noEmit
Then restart Expo. No new packages, SQL migrations or relay edits in V48.
Installer checks all before/after hashes before changing app files; source backups have .bak suffixes.

LIVE: choose Workouts, choose a starter or set purpose/timer manually, edit timing, name and save. Saved templates are local, scoped by signed-in account. Share to Circle opens an accepted-contact picker and existing private-message review; send explicitly. Share via phone uses the native share sheet. Receiver opens Circle > Workouts shared with you > Open in LIVE > Load for review. External codes may be pasted into Import. Never starts automatically. Only template name, purpose and timing are included; check the name for private details. No HR data, HR target, goal or activity history is automatically included. Templates can be forwarded by recipients. Existing live HR privacy restrictions are unchanged.

Circle: My Path Circles groups existing accepted/pending goal invitations by the owner's active Path. A goal's My Path Circle button preselects that Path. Existing invitation, permission, messaging and revocation flows are used. The recipient sees their own invitation only, not the other participants. This does not create new group chats, shared group memberships or new server privileges. Private workout messaging depends on the existing Circle Requests backend; test with two accounts.

Checks performed: installation on supplied V47D snapshot with V47E applied, idempotent reinstall, strict TypeScript of pure clock/template modules, TSX syntax of changed screens, template encoding/validation/privacy tests, timer transition tests, source integration guards. Not tested: full project TypeScript (dependencies absent), emulator/physical devices, actual server permissions/message delivery. No trainer multiuser broadcast, live Apple Watch integration, AI-generated workout templates or arbitrary custom stage builder in this release. Purpose examples are static and adjustable, not personalized prescriptions; personal HR targets remain user controlled. V47E native permission changes still require a native test build.
