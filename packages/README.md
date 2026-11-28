# V49A shared engine foundation

Both GOAL’D IN and a future standalone ZONED IN shell should use the same engine source. These are source modules, not separately published npm packages yet. No app navigation, account, goal, Supabase, React Native or assets are required by the pure entry points.

- `zoned-in-engine/core/index.ts`: timer plan, state machine, stage timing, template validation and GD48 wire format, HR targets/classification, BLE payload decoding, cue queue and device contracts.
- `zoned-in-engine/native/index.ts`: React Native BLE discovery/connection and Expo notification integration. The legacy smartTools files re-export the same modules so they do not create duplicate managers or notification queues. Existing native dependencies and notification tags remain unchanged.
- `circle-engine/index.ts`: accepted connection projection, private-thread visibility and message contracts. Existing Supabase RPCs, server access policies, invitations, feed, and navigation remain in GOAL’D IN for now. Client filters are not authorization.

## Integration boundaries

The host owns account authentication, storage, screen routes, notification permissions, app-specific branding/assets, workout history and sharing consent. Preserve existing storage keys and GD48 import format. The shared pure engine must not import the host or native modules. GOAL’D IN should offer the same personal and group workout capabilities through its own shell; ZONED IN can operate independently, with trainer-only and commercial permissions enforced by its backend.

V49B: extend the shared clock/program model for arbitrary ordered stages and explicit trainer commands; preserve legacy import compatibility. Later extract reusable LIVE presentation, production broadcast/session transport, Circle service/identity adapters and server-side cross-app membership/permission contracts. The current relay stays local, development-only and simulated HR only. No cross-app access or new production broadcast is shipped by V49A.
