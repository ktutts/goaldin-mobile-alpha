# V49F1 — Apple Watch native pilot (not installed in the current app)

Goal: a watch-started real HealthKit workout, mirrored to an explicitly enabled iPhone receiver. The shared packet is platform-independent; no network, user identifiers, goal metadata or public HR display. This is isolated source, not an Xcode target or an installable companion. The existing BLE and Apple Health history paths are unchanged.

## Next native build milestone
1. On a Mac with Xcode and Apple SDKs, generate the existing iOS project using the project's Expo configuration in a separate branch. Add a watchOS companion target associated with com.mygoaldin.app. Choose the watch bundle identifier and provisioning with the existing Apple developer team. Set minimum iOS 17/watchOS 10 for mirroring, subject to Expo SDK's own minimum.
2. Add HealthKit capability to watch and phone targets, appropriate HealthKit share/update usage text, and the watch workout processing background capability. Include Shared/WatchPacket.swift in both targets. The watch App entry must present WatchWorkoutPilotView. Do not add these sources to Android.
3. Compile the native files against Apple SDKs; resolve any API availability, delegate/concurrency and signing issues. Install PhoneWorkoutReceiver at iOS launch; expose opt-in receiver controls and event callbacks through a reusable Expo native module. Hook the shared TypeScript packet validator into LIVE, enforce freshness (clear BPM after 10 seconds), explicit disconnect and mutual exclusion with BLE. The sample receiver itself does not implement timed freshness, reconnection, iPhone workout control or bridge events yet.
4. Add reproducible native target/config-plugin or checked-in iOS project and ensure EAS recognizes all targets. Review health permission text, watch app icon and privacy declarations. Build a separate signed iOS test candidate and distribute through TestFlight. Do not replace the current working release until the pilot passes.
5. On Patrick's paired watch/iPhone: enable receiving in app, start explicitly on watch; verify real fresh BPM, permission refusal, no samples, disconnect/reconnect, leaving LIVE, paused/ended workout, lock screen, save/discard choice. Watch-start first; phone-start via HealthKit startWatchApp, mirrored controls, recovery and zones on watch are subsequent work. No private data shared to Circle or TV by default.

References:
- https://developer.apple.com/documentation/HealthKit/running-workout-sessions
- https://developer.apple.com/documentation/HealthKit/building-a-multidevice-workout-app
- https://docs.expo.dev/build-reference/app-extensions/

Validation in this package: Swift syntax parse and shared packet validation only. HealthKit imports and API signatures cannot be typechecked on Linux; native target, Expo bridge, Apple build and actual watch are still required. No live Apple Watch feature is enabled by installing V49F1.
