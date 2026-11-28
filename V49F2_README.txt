V49F2 — ZONE’D IN Apple Watch live receiver / isolated native pilot

Install from the V49F1 verified baseline (normal project, stop Expo):
  node tools\install-v49f2.cjs
  node tests\test-v49f2.cjs
  node tests\test-v49f1.cjs
  node tests\test-v49e.cjs
  npx.cmd tsc --noEmit
  npx.cmd expo start --dev-client --clear
No normal app.json/eas.json/package.json changes. No SQL or server deploy. The standard Android build and existing iOS client do not contain the watch native module. The iOS button explains this rather than claiming a connection.

Native pilot (separate working copy, NOT the current Android/release folder):
1. Confirm the local app tests pass. Make a separate copy of the project with all source, assets, native-watch-pilot, packages, tools, app.json, package.json, package-lock.json (if present), eas.json, and necessary local config; exclude node_modules, backups, build caches and any old ios folder. Do not upload credentials or env files to chat. Preserve your original project. This pilot intentionally uses the existing iOS app ID and EAS project to be a TestFlight candidate, not a second installed app.
2. In the pilot folder only, run:
   npm.cmd install --save-exact @bacons/apple-targets@4.0.7
   node tools\enable-v49f2-watch-pilot.cjs --separate-pilot --build=6
   npx.cmd expo config --type prebuild
   node tests\test-v49f2.cjs
   npx.cmd tsc --noEmit
   Build 6 is an example: use an unused iOS build number above the current local and uploaded version. Source snapshot had build 5. The script refuses a non-increasing local build number or existing ios/target. It creates the local Expo module and watch target and adds the plugin. The plugin version is a candidate for Expo SDK54, not a verified dependency in this environment.
3. Before building, inspect resolved config and EAS credential prompts for ZonedInWatch / com.mygoaldin.app.watchkitapp and HealthKit entitlement. If target declaration is absent, plugin fails, or Apple credentials/capabilities are missing, stop and send the redacted error or target section; do not strip HealthKit or change the main bundle ID. Additional provisioning may be required. On macOS, Xcode prebuild/target inspection and a signed archive can be used instead. No Apple SDK available here.
4. After target/credentials review, in the pilot copy only:
   npx.cmd eas-cli build --platform ios --profile production
   Verify successful build and watch app embedding, matching build/version numbers, icon, watchOS deployment target, HealthKit and workout-processing capability, and signing. Do not auto-submit or use --latest against the shared project. Submit the specific successful iOS pilot build ID when verified, to TestFlight for a small external group; review may be required. Keep the previous release available.

Patrick's first physical-device test (iOS 17+ / watchOS 10+ intended):
- Install GOAL'D IN on iPhone and the associated watch companion via Watch app; confirm Watch permissions.
- On iPhone open LIVE > Connect Your Device > CONNECT APPLE WATCH · PILOT. Pairing/installed companion is not inferred; wait for real readings.
- On Apple Watch open GOAL'D IN, pick activity, tap Start workout. Allow HealthKit workout access. Watch starts its own HealthKit session. When actual measurements arrive, phone shows live BPM and uses existing personal HR zone classification. No simulated BPM.
- Pause/resume on watch; confirm phone reading clears when paused and recovers with fresh samples. Test turning off connection; confirm missing/stale reading clears within 10 seconds. Reconnect by ending watch workout, rearming phone and starting again. Check health permission denial and another monitor selection. End or discard explicitly on watch; phone's workout timer remains separate. Watch app can continue working after phone disconnects; end it on the watch. Test lock screen/background and watch app interruption before wider distribution.
- No HR readings sent to TV, Circle, Coach or cloud by this adapter; data is local to the live connection. Apple Health workout records are saved only on explicit End & save; OS may retain sensor samples independently. No phone-start/pause synchronization, watch zone display, automatic recovery or session broadcast yet.

Validation: actual installer and repeat install against reconstructed exact V49F1 snapshot; test-v48, 48a, 48b, 49a, 49b, 49c1, 49c2 (original catalog sync tool restored for test only), 49d, 49e, 49f1, 49f2; mocked bridge/snapshot/privacy/freshness, mocked pilot activation (no dependency actually installed), Swift syntax parse and podspec Ruby syntax. Full app TypeScript on your machine remains necessary. No Apple SDK typecheck, plugin prebuild, EAS compile, signing or physical Watch validation done here.

References: Apple HealthKit workout mirroring, Expo app extensions and Expo app delegate subscribers, @bacons/apple-targets documentation.
https://developer.apple.com/documentation/healthkit/building-a-multidevice-workout-app
https://docs.expo.dev/build-reference/app-extensions/
https://docs.expo.dev/modules/appdelegate-subscribers/
https://github.com/EvanBacon/expo-apple-targets
