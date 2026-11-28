GOAL'D IN V46C - run pause/resume
Requires exact installed V46B. Stop any running activity and Expo/relay before installation.
Extract into project. Run node tools/install-v46c.cjs, node tests/test-v46c-run-pause.cjs, npx.cmd tsc --noEmit.
Restart Expo and relay; hard refresh browser. Start: 5-4-3-2-1-GO only. Pause freezes elapsed active time. Resume immediately, finish separately. No changes to regular guided workout stage cues, SQL or native dependencies. Paused run clock stored locally; legacy timestamp supported. Only finish writes the completed elapsed result; full 5K remains user-confirmed. Payload and backups use non-source extensions to avoid TypeScript scanning.
Tests cover clock calculations, storage decoding, source syntax, actual sender/relay/browser states. Full app type checking, audio and emulator integration must be verified locally. No GPS or external fitness integrations in this change.
