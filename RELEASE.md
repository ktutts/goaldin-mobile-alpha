# Releasing GOAL'D IN

This is the path a fix takes from a pull request to someone using the app. The phone app is Expo SDK 54. The Expo account is `ktutts-team`, the project slug is `ktutts`, and the EAS project id is `c83115ce-eee9-4a35-a849-9d9b6b9d3f8c`. Android and iOS both use `com.mygoaldin.app`.

Nothing in this setup runs by itself until the one-time steps at the bottom are done and this change is merged to `main`.

## The short version

1. Open a pull request and merge it to `main`.
2. Expo looks at the native code. If it changed, it builds a new Android preview APK. If only the JavaScript changed, it sends an over-the-air update to the preview channel.
3. A tester downloads that preview APK and runs Maestro on an Android emulator.
4. When the fix is good, you start a store build yourself, or you push a version tag such as `v0.1.1`. That builds Android and iOS. It does not submit them unless you opt in.
5. A JavaScript fix for people already on the new store build is a separate, approved step. It starts with 10 percent of people, then waits for you to send it to everyone.

## Two ways to ship a fix

**Over-the-air update.** JavaScript, styles, and images that are already inside the app. People get it by opening the app. No store review. This is the fast path.

**Store build.** A new installable app. Required when native code changes: a new library, a permission, an Expo SDK upgrade, an edit under `android/`, or the first build after updates were turned on. Google Play and the App Store review these.

The app uses the **fingerprint** runtime version. Expo hashes the native project. An update installs only on a build with the same hash. A native change produces a new hash, so phones on the old build ignore the update instead of crashing. The other common policy, `appVersion`, would keep the same runtime version for every build of version `0.1.0`, including a build that added native code. Fingerprint is the safer match for a small team.

`APP_VARIANT` is set to `preview` or `production` on those build profiles. It labels the build. It does not change the package name. The store listing stays `com.mygoaldin.app`.

## What a merge to main does

The workflow file is `.eas/workflows/preview-android.yml`.

- A merge that only changes Markdown, Supabase files, tests, scripts, or the workflow files themselves does not start this workflow.
- Put `[eas skip]` in the commit message when you want a merge to skip every workflow.
- Expo fingerprints the project. The Android directory is committed, so the fingerprint job sets `unstable_skip_cng_check`. That flag is what lets the check run for this repo.
- If a finished preview APK already has that fingerprint, Expo publishes an update on the `preview` channel for Android. That does not use a build from the monthly allowance.
- If no matching preview APK exists, Expo builds one. The profile is `preview` in `eas.json`: an APK you can download, with `APP_VARIANT=preview`.

Open the run at [the project's workflows](https://expo.dev/accounts/ktutts-team/projects/ktutts/workflows). The build page for a new APK is linked from that run. You can also start this workflow by hand from that page.

### What the tester does

The preview APK uses the same Android package name as the Play Store app. Install it on an emulator or a spare phone. On a phone that already has the Play Store version, Android will refuse the install when the signatures differ.

1. Download the APK from the Expo build page.
2. Install it on an Android emulator: `adb install -r path/to/app.apk`.
3. Run Maestro on that emulator from your own computer. This repo does not ship Maestro flow files yet. When they are added, run them with Maestro against the installed app.

Hosted Maestro inside Expo workflows is a paid-plan feature, so these workflows do not run it.

If the merge published an update instead of a new APK, keep the preview APK that is already installed. Force-stop the app, open it, wait a moment, force-stop it, and open it again. The first open downloads the update. The second open runs it. That two-open behavior is intentional: the app starts quickly and applies the download on the next launch.

## Store builds

The workflow file is `.eas/workflows/production-store.yml`. It does not run on a normal merge.

Start it from the Expo website, or from your computer:

```bash
npx eas-cli@latest workflow:run .eas/workflows/production-store.yml
```

Choose Android, iOS, or both. Leave **submit** off to build only.

You can also push a version tag. That builds both stores and does not submit:

```bash
git tag v0.1.1
git push origin v0.1.1
```

Push the tag on its own. Pushing new commits and a tag together starts the preview workflow and the store workflow, and can use two Android builds.

A tag or a manual run with submit left off gives you install files and stops. Submitting is a separate choice.

To submit from the same run, start the workflow by hand and turn **submit** on. After the builds finish, the Expo website asks you to approve the Play internal track and TestFlight separately. A tag does not submit.

Android submission uses the `production` submit profile: the Play **internal** track, with the release marked completed so invited internal testers can install it. It does not publish the public Play listing. iOS submission uploads the build to App Store Connect so it can appear in TestFlight. You still pick testers there. It does not release the app on the public App Store.

To submit a build that already finished, without starting another build:

```bash
npx eas-cli@latest submit --platform android --profile production --latest
npx eas-cli@latest submit --platform ios --profile production --latest
```

Before a Play upload, raise the Android version code above the one already on Play. Today it is `4` in both `app.json` (`android.versionCode`) and `android/app/build.gradle` (`versionCode`). Update both. For a second iOS upload, set `ios.buildNumber` in `app.json` to a higher whole number. The user-facing version is `expo.version` (`0.1.0` today).

## Production updates

The workflow file is `.eas/workflows/production-update.yml`. It runs only when you start it.

1. You write a short description of the fix.
2. You approve "send this to 10 percent of people."
3. Expo publishes the update on the `production` channel for Android and iOS.
4. You approve "send this to everyone else."
5. Expo moves that same update to 100 percent.

People outside the 10 percent stay on the previous update until you approve the second step. To leave it at 10 percent, cancel the waiting run in the Expo website. The 10 percent update stays published. To change the percentage later:

```bash
npx eas-cli@latest update:edit --branch production --rollout-percentage 50
```

The 10 in `.eas/workflows/production-update.yml` is the starting slice. Change that number if you want a different first group. It has to be a whole number from 1 to 100.

A production update reaches only installs that were built after updates were turned on, and only when the native fingerprint matches. Phones still on an older store build stay on the copy that was baked into that build.

Same two-open rule as preview: the first launch downloads, the next launch runs the new copy.

## When something bad ships

Automatic recovery: if a new update crashes while launching, `expo-updates` falls back to the last copy that did launch. You should still roll it back so the bad copy is not offered again.

Roll back with the guided command. It asks whether to republish the previous update or to return people to the copy embedded in the build:

```bash
npx eas-cli@latest update:rollback
```

Return everyone on the production channel to the copy embedded in their installed build:

```bash
npx eas-cli@latest update:roll-back-to-embedded --channel production --message "Return to the built-in copy"
```

If a 10 percent rollout is the problem, end it and restore the previous update:

```bash
npx eas-cli@latest update:revert-update-rollout --channel production --message "Stop the partial rollout"
```

Republish a known-good update group (the id is on the update page in the Expo website):

```bash
npx eas-cli@latest update:republish --group UPDATE_GROUP_ID --destination-channel production --message "Restore the previous fix"
```

Use `--channel preview` when the bad update is on preview. Add `--force-end-active-rollout` when a rollout is still in progress and the command tells you it stopped for that reason.

After a rollback, people still need the two-open cycle before the restored copy is what they see.

## One-time setup

Do these once, in the Expo dashboard and on your computer. Do them before you merge this change. The merge to `main` starts the preview workflow, and a build that fails after it has started can still use one of the monthly Android builds. Do not put secret values in git. This repository is public.

1. **Log in.** `npx eas-cli@latest login`. The account that owns the project is `ktutts-team`.

2. **Connect GitHub.** In the Expo project, connect `ktutts/goaldin-mobile-alpha`. Workflows on a merge start only after that link exists. The guide is [Automate workflows with GitHub](https://docs.expo.dev/eas/workflows/get-started/). This pipeline does not use GitHub Actions, so you do not need a GitHub secret for it.

3. **EXPO_TOKEN, only for other CI.** If you later run `eas` from GitHub Actions or another server, create an access token under your Expo account settings and store it as a secret named `EXPO_TOKEN`. Refer to it by that name. Do not commit the token.

4. **Public app config in two Expo environments.** The Free plan already includes environments named `preview` and `production`. In each one, add:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

   Use the same values the app uses today, unless you intentionally point preview at a different Supabase project. Create them as plain text or sensitive variables. The workflows stop before publishing or packaging when either value is missing, because a missing value would make the app crash on launch. Do not add the Supabase service role key. `.env.example` shows the variable names. The real key stays out of git.

5. **Android signing.** Run `npx eas-cli@latest credentials:configure-build -p android -e preview` and the same command with `-e production`. Let Expo create a keystore for the preview APK and keep it on Expo's servers. For production, keep the upload keystore already registered with Play. Generating a second upload key will block Play updates. The keystore file does not belong in the repo.

6. **iOS signing.** Run `npx eas-cli@latest credentials:configure-build -p ios -e production`. Expo will ask for your Apple team and will store the distribution certificate and provisioning profile. Those files do not belong in the repo.

7. **Play submit credentials.** In Play Console, create a service account that can release to the internal track. Download its JSON key. Upload that key with `npx eas-cli@latest credentials` for Android, or in the Expo dashboard. Do not commit the JSON file. `eas.json` does not contain a path to it.

8. **TestFlight submit credentials.** In App Store Connect, create an API key. Upload the key id, issuer id, and `.p8` file with `npx eas-cli@latest credentials` for iOS. Do not commit the `.p8` file. When you know the numeric Apple app id, add it to `eas.json` under `submit.production.ios.ascAppId`. That number is not a secret. The submit step needs it for a hands-off upload.

9. **Install a new store build before you trust updates.** Builds already on phones were created with updates turned off. They will never download an over-the-air fix. After this change is merged, ship one new Android build and one new iOS build, and install those, before you use a production update.

## Free plan limits

Prices and quotas are on [expo.dev/pricing](https://expo.dev/pricing). As of this writing, the Free plan includes:

- 15 Android builds and 15 iOS builds each month. A build started from a workflow uses one of those. The Free plan stops at the limit. It does not charge overage.
- 60 minutes of workflow time for jobs that are not builds. Fingerprints and updates use this. Builds use the build allowance instead.
- Updates for up to 1,000 monthly active users, 100 GiB of bandwidth, and 20 GiB of storage.
- Low-priority build machines, with a 45-minute build timeout. Larger machines are on paid plans.
- Fingerprints, updates, and store submit from workflows.

Paid features this repo does not use:

- Hosted Maestro tests, and cloud Android emulators or iOS simulators.
- End-to-end code signing for updates (Production plan). The rollback commands still work without it.
- Large build workers.

A busy month of native merges can use the 15 Android builds. JavaScript-only merges stay on the update path so they do not. Check usage in the Expo billing page before a store release week.

## Commands you will actually type

```bash
npx eas-cli@latest login
npx eas-cli@latest workflow:run .eas/workflows/preview-android.yml
npx eas-cli@latest workflow:run .eas/workflows/production-store.yml
npx eas-cli@latest workflow:run .eas/workflows/production-update.yml
npx eas-cli@latest update:rollback
npx eas-cli@latest update:roll-back-to-embedded --channel production --message "Return to the built-in copy"
```

## If the preview workflow always builds

The fingerprint of the workflow and the fingerprint stored on the APK should match. If every merge builds a new APK even though you only changed JavaScript, open the workflow log and compare the fingerprint hash with the hash on the last preview build. A mismatch spends a build each time. The usual cause is an environment variable that changes native config on one side only. `preview` builds and the fingerprint job both use the `preview` environment and `APP_VARIANT=preview`. Edits to `eas.json`, `.gitignore`, or `android/` also change the fingerprint and call for a new APK.

## What this change does inside the app

`expo-updates` is installed. `app.json` points updates at `https://u.expo.dev/c83115ce-eee9-4a35-a849-9d9b6b9d3f8c` and sets the runtime version policy to `fingerprint`. The Android manifest now has updates enabled, that URL, and a runtime version of `file:fingerprint`. The real hash is written when the app is built. iOS has no committed `ios/` directory, so the next iOS build generates that native project from `app.json`.

Channels in `eas.json` are `development`, `preview`, and `production`, one per build profile. Preview and production builds read the Expo environment of the same name.

People who install a build from before this change see no difference until they install a new build. After that, opening the app can download a later JavaScript update for the channel baked into that build.
