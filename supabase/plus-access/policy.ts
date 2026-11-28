/** RevenueCat REST v1 GET /subscribers/:id response (NOT SDK CustomerInfo).
 * A REST entitlement normally contains product_identifier / expires_date and NO store field;
 * the source store lives in subscriber.subscriptions[product_identifier].
 * Keep this pure parser identical on client/tests and Supabase Edge.
 */
export type PlusAccess = {
  active: boolean;
  source: 'complimentary' | 'subscription' | 'none';
  expiresAt: string | null;
};
export const NO_PLUS: PlusAccess = { active: false, source: 'none', expiresAt: null };

const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;

export function parsePlusEntitlement(payload: unknown, at = Date.now()): PlusAccess {
  const subscriber = object(object(payload)?.subscriber);
  const entitlement = object(object(subscriber?.entitlements)?.plus);
  if (!entitlement || !Object.prototype.hasOwnProperty.call(entitlement, 'expires_date')) return NO_PLUS;

  // The entitlement must identify an actual product. The legacy store-only shape is supported
  // for defensive compatibility with older RevenueCat test fixtures, not as a user-side override.
  const product = typeof entitlement.product_identifier === 'string'
    ? entitlement.product_identifier.trim() : '';
  const directStore = typeof entitlement.store === 'string' ? entitlement.store.toLowerCase() : '';
  if (!product && !directStore) return NO_PLUS;

  const expiry = entitlement.expires_date;
  let expiresAt: string | null = null;
  if (expiry !== null) {
    if (typeof expiry !== 'string' || !expiry.trim()) return NO_PLUS;
    const expiresMs = Date.parse(expiry);
    if (!Number.isFinite(expiresMs) || expiresMs <= at) return NO_PLUS;
    expiresAt = new Date(expiresMs).toISOString();
  }

  const purchase = product ? object(object(subscriber?.subscriptions)?.[product]) : null;
  const subscriptionStore = typeof purchase?.store === 'string' ? purchase.store.toLowerCase() : '';
  const gifted = product.startsWith('rc_promo_')
    || subscriptionStore === 'promotional'
    || directStore === 'promotional';
  return { active: true, source: gifted ? 'complimentary' : 'subscription', expiresAt };
}
