GOAL'D IN V46F — unified workout display and countdown audio
Install over V46E plus V46C relay/browser. Exact source checks, backups as .bak.
Stop Expo and relay. Extract this ZIP into C:\Projects\goaldin-mobile-alpha.
node tools\install-v46f.cjs
node tests\test-v46f-display.cjs
npx.cmd tsc --noEmit
Restart Expo with npx.cmd expo start --dev-client --clear; restart node tv-preview\local-relay.mjs. Open http://127.0.0.1:8787 in laptop browser, Ctrl+F5.
The installer builds a single 6-second PCM audio asset from the existing five/four/three/two/one/go WAV clips, with GO at second 5. No new packages or native build. If a local clip is missing, silent, or incompatible, it stops before changing app files. Audio playback needs emulator verification.
Heart rate target fields are located just after Coach's workout guidance for recommended workout tools, before starting. The browser shows a single timer and simulated BPM panel with matching active zone rail, tint, and indicator. Real BPM, actual target boundaries and identity are not transmitted. Demo zone matches the phone's classification; no authenticated or real HR sharing yet.
Tests: source hash install on fixture, TypeScript syntax/transpile, timer/relay/browser regression, simulated zone and privacy, sample WAV assembly. Full project typecheck and device audio/sensor/rendering require local verification. No SQL changes. Existing training plans are unchanged.
