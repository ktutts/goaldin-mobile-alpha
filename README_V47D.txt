GOAL'D IN V47D — Native lock-screen alert pilot
Requires V47C; finish/reset active workouts before installing. Stop Expo.
Extract this archive into the project, then run:
  node tools\install-v47d.cjs
  node tests\test-v47d.cjs
  node tests\test-v47c.cjs
  npx.cmd tsc --noEmit
Restart Expo with npx.cmd expo start --dev-client --clear. Relay unchanged.

TEST VOICE CUES previews the existing 5,4,3,2,1,GO recording in READY state.
LOCK ALERTS is a separate opt-in for countdowns and intervals. Allow notifications,
start a timed workout, wait until the screen confirms scheduled alerts, then lock.
Native notifications use the device's default alert sound and work/rest labels;
not spoken cues. Foreground automatic stage/finish audio is suppressed when
native alerts are armed, to avoid duplication. Use either mode according to need.
A stopwatch has no scheduled stage alerts. Pausing cancels pending alerts;
resuming schedules future boundaries again. Reset/manual finish clears alerts.
Natural completion permits the final scheduled alert to deliver. Alert delivery
can vary due to notification permission, sound settings, Focus/DND, system
scheduling, and existing app notification handlers. More than 48 remaining
stages, or insufficient pending notification capacity, is rejected with a notice.
Do not force-close the app during a workout. The next opening of LIVE clears
orphan standalone alerts. This is not a persistent background workout service.
HR voice, real-time BLE monitoring guarantees, and laptop relay in background
remain unverified/not implemented. No actual HR is sent to the local relay.

Verified: source hash installer, syntax, pure clock and alert scheduling logic,
mock cancellation/rearm and isolation of goal reminders; V47C relay/browser
regression tests. Not verified: full project TypeScript, OS notification delivery,
physical BLE, native voice/background playback or existing global handler.
No package additions, SQL or native config changes. Existing dev build must
already contain expo-notifications. Backups and payload use .txt extensions.
