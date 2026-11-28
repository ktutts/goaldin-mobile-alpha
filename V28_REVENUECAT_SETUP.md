# GOAL'D IN V28 — RevenueCat PLUS activation (Android)

**Source integration package** — Existing goals, Paths, Coach, Circle, timers, and reminders have not been rewritten. There is no payment or checkout button in this release. The existing $7.99/month PLUS preview is still informational.

## Changes from the supplied project

1. Uses the Android public SDK key **already saved** in `.env` as `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY`. Also recognizes the former `...GOOGLE_API_KEY` spelling.
2. The optional RevenueCat SDK identity bridge now mounts only **after** the current legal acceptance is verified. It identifies customers with their existing Supabase Auth UUID, rather than email or a new random ID.
3. Fixes the server PLUS entitlement parser to read **real RevenueCat REST v1 responses**, including complimentary promotional grants. The `store` normally lives on `subscriber.subscriptions[product_identifier]`, not on the entitlement.
4. Separates paid PLUS from complimentary PLUS in the membership status label; does not imply paid access is a gift.
5. Updates V28 tests with real-shaped gift, paid, expired and malformed responses.

## On your Windows computer

Make a backup of `C:\Projects\goaldin-mobile-alpha`. Extract the **V28_PATCH.zip** over the project root (preserve folder names). Select Replace/Overwrite for the patch files. Don't delete your existing `.env`, `node_modules`, or Android local build configuration.

Check `.env` at the project root contains:

```dotenv
EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY=YOUR_PLAY_STORE_PUBLIC_SDK_KEY
```

Use RevenueCat **API keys → SDK API keys → Goal'D In (Play Store)**. Do **not** put a Secret API key or the Google Cloud service-account JSON into `.env`.

Run in the VS Code **CMD** terminal:

```bat
cd /d C:\Projects\goaldin-mobile-alpha
node tests\test-v28-plus-access.cjs
npx.cmd tsc --noEmit
```

The new native RevenueCat packages were already installed in your source package. Since native modules were added, run a fresh Android development build with the emulator open:

```bat
npx.cmd expo run:android
```

Then you can start the dev server for an already built dev client with `npx.cmd expo start --dev-client -c`. Fully restart Metro after editing `.env`.

## Supabase: legal gate version fix (required before the app can finish sign-in)

Your uploaded project had a mismatch: `lib/legal/legalCopy.ts` asks for `2026-11-20.2`, while the existing V27 SQL acceptance RPC validates `2026-11-20.1`. The bundled **new** migration `supabase/migrations/202611220001_v28_legal_acceptance_version.sql` updates only that RPC to accept `.2`; it does **not** change existing acceptance rows, goals or user content.

Open the correct project's Supabase **SQL Editor**, paste/run the full new SQL script once (success may say **Success. No rows returned**). Do not edit or re-run your previously applied V27 migration just to change the version. If you manage migrations using CLI later, reconcile any SQL-Editor-applied history before `supabase db push`.

## Supabase: verified PLUS status

The status screen calls the pre-existing **`plus-access` Supabase Edge Function**. The backend needs a **RevenueCat SECRET REST v1 API key**, separate from the Android public SDK key.

1. In RevenueCat → **API keys → Secret API keys**, create a **server-only REST v1 secret key** with the least permissions that allow `GET /v1/subscribers/{app_user_id}`. Do not paste this secret in chat, put it in app source, or use an SDK/public key as the server secret.
2. Supabase Dashboard → your GOAL'D IN project → Edge Functions → **Secrets**. Add `REVENUECAT_REST_API_KEY` with that value. Leave Supabase-provided `SUPABASE_URL` and `SUPABASE_ANON_KEY` unchanged.
3. Deploy the bundled function from the linked project: `npx.cmd supabase functions deploy plus-access` (run after confirming you are linked to your correct GOAL'D IN Supabase project). The function never accepts a user ID from the client; it derives it from the authenticated JWT.
4. The function uses the RevenueCat entitlement identifier **`plus`**. Do not create another entitlement.

**Do not restrict paid benefits based on the preview screen alone.** Use the verified backend response for privileged server APIs. Optional paid features should be connected to a verified entitlement before paid subscriptions are sold.

## Gift a family member or friend PLUS

1. Ask the person to sign in to their own GOAL'D IN account, accept the updated Terms/Privacy if prompted, and open **FREE & PLUS** on the app's TODAY → What Can Help? area (or the existing PLUS preview link). The status card shows **their own Supabase account ID**. It is selectable so they can copy it privately.
2. Open RevenueCat → **Customers**, search that exact account ID. Once the app's SDK has initialized in the newly rebuilt Android app, the profile should exist. Make sure it is the **correct user ID**, not their email and not your own ID.
3. On that customer's profile → **Entitlements** → **Grant** → choose `plus` → select your intended complimentary duration → confirm. No Google Play checkout is involved.
4. Ask the user to tap **REFRESH MY MEMBERSHIP**. The app shows **COMPLIMENTARY PLUS** if the server confirms the grant. Testing a normal non-gift account should show FREE. Granting access in RevenueCat does not itself deploy paid features; those still need implementation.

The app currently has **no billing/paywall checkout enabled**. Google Play products and pricing can be added later, with separate purchase disclosures and testing.

## Before public launch

- Confirm RevenueCat account email; earlier dashboard screens said confirmation email was undeliverable.
- Verify third-party membership-data retention and account-deletion behavior, and publish counsel-reviewed Terms/Privacy on mygoaldin.com; the bundled legal drafts are not a substitute for legal advice.
- Test account switching, signout, expired promo, an ungranted FREE account, the same user on a second device, and production Android builds.
- Review the temporary Pub/Sub Admin role; if the topic continues to work with the narrower Pub/Sub Editor role, keep least privilege.
- Keep the `.env` file and all sensitive credentials out of source archives and public repositories.
