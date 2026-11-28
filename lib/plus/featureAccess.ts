import type { PlusAccess } from './entitlementPolicy';

// A short-lived UI permission for local tools only. Never use this as a server authorization token.
export type LocalPlusGrant = { owner: string; until: number };
export function localPlusGrant(owner: string, status: (PlusAccess & {configured:boolean;error?:string}) | null, now = Date.now()): LocalPlusGrant | null {
  if (!owner || !status || status.configured !== true || status.active !== true || status.error || !['complimentary','subscription'].includes(status.source) || !Number.isFinite(now)) return null;
  const expiry = status.expiresAt === null ? Infinity : Date.parse(status.expiresAt);
  if (!(expiry > now)) return null;
  return {owner, until: Math.min(now + 15 * 60_000, expiry)};
}
export function hasLocalPlusGrant(grant: LocalPlusGrant | null, owner: string, now = Date.now()): boolean {
  return !!grant && !!owner && grant.owner === owner && grant.until > now;
}
