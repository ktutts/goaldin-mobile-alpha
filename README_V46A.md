V46A replaces the V46 installer, not the installed app. Requires clean V45.
The previous V46 stopped at its exact-text suggested timer anchor. This revision locates the button by JSX element, style and visible label and preserves its original condition. It refuses absent/ambiguous matches. The installer still preflights all app/relay/browser edits before writing and makes backups.
Run from project root:
node tests\test-v46a-anchor.cjs
node tools\patch-v46-activity-clock.cjs
node tests\test-v46-activity-clock.cjs
npx.cmd tsc --noEmit
Stop if any command fails. V46A structural tests and installer syntax checked; complete installed V45 source and emulator not available here, so full installation and runtime behavior are unverified.
