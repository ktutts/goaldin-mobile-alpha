# GOAL'D IN — legal and privacy launch checklist (not legal advice)

As of November 20, 2026. These are DRAFTS for a qualified U.S. attorney to review.

GOAL'D IN LLC is named in the existing public Privacy Policy at https://mygoaldin.com/privacy/ (effective Nov 5, 2026). The existing policy **does not yet contain all V27 feedback and resource-search details**, and currently says the app is not designed for children under 13, while the V27 draft proposes an adults-only (18+) release. **Align and publish the final position before public release.**

1. Confirm legal entity's precise registered spelling, formation/jurisdiction, real business legal-service/contact mailing address, and support contact Kevin@mygoaldin.com. If the LLC is formed elsewhere than Missouri, update governing-law clause to match legal advice.
2. Have counsel review warranty, liability caps, refund language, user conduct, peer/organization liability, minors, accessibility, privacy rights, indemnification (not included), tax and consumer protections. A signed agreement cannot eliminate negligence, product liability or other nonwaivable claims, and cannot by itself prevent someone suing the LLC or its owner.
3. Publish the **same effective version** of Terms on https://mygoaldin.com/terms/ and updated Privacy at https://mygoaldin.com/privacy/. Keep policy versions, accepted text, and effective date archived; don't change copy without bumping versions in both TypeScript and SQL.
4. Ensure Google Play listing Privacy Policy URL and in-app Privacy Policy match. Review Google Play Data Safety answers based on actual Supabase, AI providers, health data, photos, Circle messaging, external lookups, referrals and feedback. Provide prominent just-in-time permissions for optional health data. No health- or sensitive data to advertising/affiliate networks by default.
5. Validate user reporting/blocking and moderation flows for Circle/community, private Circle consent, takedowns, and notices. Confirm account deletion route and contact flow work, with privacy-preserving deletion of interest feedback and appropriate lawful retention of legal acceptance evidence.
6. Review consent proof and contract formation with counsel: V27 app checks Terms and Privacy explicitly and logs a server timestamp; account owners can sign out rather than accept. A new material version must trigger reacceptance. The UI overlay is NOT full back-end access-control enforcement: existing API/database RLS should also check status where required by counsel.
7. Before real subscriptions: implement Google Play Billing, verified server entitlements, exact renewal price/interval, cancellation instructions and refund policy. V27 is a no-charge preview; there is no active PLUS purchase flow.
8. Before affiliate revenue: partner agreements and written app/mobile permissions, clear conspicuous disclosures adjacent to offers, no undisclosed sponsored ranking, no transfer of private goal details.
9. Test race conditions: signed out, sign-in, different account, existing user with no acceptance, network offline, missing migration, policy version bump, document viewer, duplicate click, and agreement after reinstallation. Verify support/admin workflows can audit legal acceptance without broad public read permissions.
10. Keep LLC/business finances and contracts separate and carry appropriate insurance for health/fitness/peer coordination risks. Legal drafting alone does not provide comprehensive liability protection.

Primary guidance reviewed:
- Google Play User Data Policy: https://support.google.com/googleplay/android-developer/answer/10144311
- FTC health-app best practices: https://www.ftc.gov/business-guidance/resources/mobile-health-app-developers-ftc-best-practices
- FTC endorsement disclosures: https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking
- Missouri business entity basics: https://www.sos.mo.gov/business/sbac/startup_guide.asp
- Google Play subscriptions: https://support.google.com/googleplay/android-developer/answer/9900533
