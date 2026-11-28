GOAL'D IN V47C - FOCUS WORKOUT & BROADCAST
Requires installed V47AB. Finish active workout, stop Expo and local relay.
Extract ZIP into the project root and run:
  node tools\install-v47c.cjs
  node tests\test-v47c.cjs
  npx.cmd tsc --noEmit
Stop at the first error. Installer checks source hashes (line endings normalized), refuses unexpected edits and stores backups with .txt extensions. Does not change milestone workspace, scan behavior, native dependencies, or SQL.
Restart Expo and local relay; reload laptop page with Ctrl+F5.
Changes: larger clock, separate BPM/zone readout, focus view on workout start, compact settings, individual timer/HR voice switches, spoken work/recover stage changes, optional foreground HR feedback (after sustained outside target, no more than once per 40 seconds), stage remaining clock and overall remaining time on laptop, TV countdown/stage speech calls, original crown/zone visuals preserved. Custom workout purpose stays private on phone. Choose one audio source if using both screens. TV is still development-only loopback and receives only timer/stage state and simulated HR. Real HR not shared.
Tests: source-matched fixture installation, syntax/transpile checks, interval state math, paused stage, HTTP relay and browser script with simulated speech calls, privacy and older goal sender compatibility. NOT verified: full project TypeScript, phone/emulator rendering, actual native/browser speech playback, lock-screen behavior, physical sensor connection. No native rebuild expected for this patch (expo-speech is already present in recovered package.json).
