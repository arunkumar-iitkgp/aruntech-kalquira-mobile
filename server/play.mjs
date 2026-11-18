import crypto from 'node:crypto';
import { adminAuth } from './firebase.mjs';
import {
  applyNurseryAccess,
  clearNurseryAccess,
  grantPurchase,
  getEntitlement,
  getPurchaseLink,
  PLAN,
  setPurchaseStatus,
} from './entitlement.mjs';

/**
 * Google Play products this build sells — the same eight SKUs the app names in
 * `src/lib/billing/catalog.ts`, kept in step by hand because the server ships
 * separately.
 *
 *   kalquira_nursery_sub  subscription  Nursery Trace & Write only
 *   kalquira_tier_1 … 5   subscription  Class 1 … Class 5, one class each
 *   kalquira_tier_6       subscription  Family Pass: all 5 classes + Nursery
 *   kalquira_tier_7       one-time      Lifetime: everything, never expires
 *
 * `type` decides which Play API validates the token. Subscriptions are read
 * from purchases.subscriptionsv2, so every renewal, cancellation and refund is
 * re-checked against Play's expiry date; tier_7 is read from purchases.products
 * and grants the lifetime plan with no expiry at all.
 *
 * `kalquira_annual` (base plans single_annual/family_annual), the earlier
 * `lifetime` product and the deleted `kalquira_nursery` are still accepted so a
 * restore on a purchase from an older build keeps working.
 */
export const PLAY_NURSERY_ID = 'kalquira_nursery_sub';
export const CLASS_PRODUCT_IDS = {
  1: 'kalquira_tier_1',
  2: 'kalquira_tier_2',
  3: 'kalquira_tier_3',
  4: 'kalquira_tier_4',
  5: 'kalquira_tier_5',
};
export const PLAY_FAMILY_ID = 'kalquira_tier_6';
export const PLAY_LIFETIME_ID = 'kalquira_tier_7';

/** Product ID → the plan, the class it opens, and which Play API owns it. */
export const PLAY_PRODUCTS = {
  [PLAY_NURSERY_ID]: { plan: PLAN.SINGLE, grade: 'nursery', type: 'subscription' },
  [CLASS_PRODUCT_IDS[1]]: { plan: PLAN.SINGLE, grade: 1, type: 'subscription' },
  [CLASS_PRODUCT_IDS[2]]: { plan: PLAN.SINGLE, grade: 2, type: 'subscription' },
  [CLASS_PRODUCT_IDS[3]]: { plan: PLAN.SINGLE, grade: 3, type: 'subscription' },
  [CLASS_PRODUCT_IDS[4]]: { plan: PLAN.SINGLE, grade: 4, type: 'subscription' },
  [CLASS_PRODUCT_IDS[5]]: { plan: PLAN.SINGLE, grade: 5, type: 'subscription' },
  [PLAY_FAMILY_ID]: { plan: PLAN.FAMILY, grade: null, type: 'subscription' },
  [PLAY_LIFETIME_ID]: { plan: PLAN.LIFETIME, grade: null, type: 'one_time' },
};

/** The earlier subscription with two base plans, still live in Play Console. */
export const PLAY_BASE_PLAN_ID = 'kalquira_annual';
export const PLAY_BASE_PLANS = [PLAN.SINGLE, PLAN.FAMILY];
export const PLAY_SUBSCRIPTION_IDS = [
  PLAY_BASE_PLAN_ID,
  ...Object.entries(PLAY_PRODUCTS)
    .filter(([, spec]) => spec.type === 'subscription')
    .map(([productId]) => productId),
];

/** Retired one-time products, still accepted on restore. */
export const LEGACY_ONE_TIME_PRODUCTS = {
  lifetime: { plan: PLAN.LIFETIME },
  kalquira_nursery: { plan: 'nursery', days: 365 },
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** A verification failure that can be shown to the parent as-is. */
export class PlayError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'PlayError';
    this.status = status;
  }
}

export const packageName = () =>
  process.env.GOOGLE_PLAY_PACKAGE_NAME ?? 'com.yourname.kidsplay';

function serviceAccount() {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    throw new PlayError(
      'Google Play verification is not configured on the server yet (GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is empty).',
      503,
    );
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.client_email || !parsed.private_key) throw new Error('missing fields');
    return parsed;
  } catch {
    throw new PlayError(
      'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON must be the one-line service-account JSON with client_email and private_key.',
      503,
    );
  }
}

const base64url = (value) => Buffer.from(value).toString('base64url');

let tokenCache = { value: null, expiresAt: 0 };

/**
 * Mints an OAuth access token from the service account with a signed JWT —
 * the same flow `google-auth-library` performs, without adding a dependency.
 */
async function accessToken() {
  if (tokenCache.value && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.value;

  const account = serviceAccount();
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  );
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(`${header}.${claims}`), account.private_key)
    .toString('base64url');

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.access_token) {
    throw new PlayError(
      body?.error_description ?? 'Google Play credentials were rejected. Check the service account.',
      502,
    );
  }

  tokenCache = {
    value: body.access_token,
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  };
  return tokenCache.value;
}

async function playRequest(path, method = 'GET', payload = null) {
  const token = await accessToken();
  const response = await fetch(
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
      packageName(),
    )}${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new PlayError(
      body?.error?.message ?? `Google Play responded ${response.status}.`,
      response.status === 401 || response.status === 403 ? 502 : 400,
    );
  }
  return body;
}

/** The one-time purchase as Google Play recorded it. */
export const getProductPurchase = (productId, purchaseToken) =>
  playRequest(
    `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`,
  );

/** The subscription as Google Play recorded it. */
export const getSubscriptionPurchase = (purchaseToken) =>
  playRequest(`/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`);

export const acknowledgeProductPurchase = (productId, purchaseToken) =>
  playRequest(
    `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(
      purchaseToken,
    )}:acknowledge`,
    'POST',
    {},
  );

export const acknowledgeSubscriptionPurchase = (subscriptionId, purchaseToken) =>
  playRequest(
    `/purchases/subscriptions/${encodeURIComponent(subscriptionId)}/tokens/${encodeURIComponent(
      purchaseToken,
    )}:acknowledge`,
    'POST',
    {},
  );

const subscriptionState = (state, expiryMs) => {
  switch (String(state)) {
    case 'SUBSCRIPTION_STATE_ACTIVE':
      return 'active';
    case 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD':
      return 'grace';
    case 'SUBSCRIPTION_STATE_CANCELED':
      return expiryMs && expiryMs > Date.now() ? 'active' : 'expired';
    case 'SUBSCRIPTION_STATE_ON_HOLD':
    case 'SUBSCRIPTION_STATE_PAUSED':
    case 'SUBSCRIPTION_STATE_EXPIRED':
      return 'expired';
    case 'SUBSCRIPTION_STATE_REVOKED':
      return 'refunded';
    case 'SUBSCRIPTION_STATE_PENDING':
      return 'pending';
    default:
      return expiryMs && expiryMs > Date.now() ? 'active' : 'expired';
  }
};

const isAcknowledged = (value) =>
  value === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' || value === 1;

function lineItemFor(purchase) {
  const items = Array.isArray(purchase?.lineItems) ? purchase.lineItems : [];
  return (
    items.find((item) => PLAY_SUBSCRIPTION_IDS.includes(item.productId)) ??
    items[0] ??
    null
  );
}

/** True when the product is read from purchases.subscriptionsv2. */
export const isSubscriptionProduct = (productId) =>
  PLAY_PRODUCTS[productId]
    ? PLAY_PRODUCTS[productId].type === 'subscription'
    : PLAY_SUBSCRIPTION_IDS.includes(productId);

/** What the single base plan can open: class 1-5, or Nursery. */
const readSingleGrade = (value) => {
  if (value === 'nursery') return 'nursery';
  const grade = Number(value);
  return Number.isInteger(grade) && grade >= 1 && grade <= 5 ? grade : null;
};

export function subscriptionEntry({ purchase, purchaseToken, uid, gradeHint, source = 'play' }) {
  const item = lineItemFor(purchase);
  if (!item) throw new PlayError('Google Play did not return a subscription item.');

  const productId = item.productId ?? PLAY_BASE_PLAN_ID;
  const spec = PLAY_PRODUCTS[productId] ?? null;
  const basePlan = productId === PLAY_BASE_PLAN_ID;
  if (!spec && !basePlan) {
    throw new PlayError('That subscription plan is not one of ours.');
  }

  const basePlanId = item.offerDetails?.basePlanId ?? null;
  if (basePlan && !PLAY_BASE_PLANS.includes(basePlanId)) {
    throw new PlayError('That subscription plan is not one of ours.');
  }

  const accountId = purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId;
  if (accountId && accountId !== uid) {
    throw new PlayError('This subscription belongs to a different kalquira account.');
  }

  const expiryMs = item.expiryTime ? Date.parse(item.expiryTime) : null;
  const status = subscriptionState(purchase.subscriptionState, expiryMs);

  // Every class has its own SKU, so the SKU — not the client hint — decides which
  // class opens. Only the older base plan needs the hint (or Play's profile id).
  // A single-class purchase is stored with its grade, which is exactly the shape
  // every reader (resolve(), the app mirror, the paywall) already expects.
  const plan = basePlan ? basePlanId : spec.plan;
  const gradeCandidate =
    gradeHint ?? purchase.externalAccountIdentifiers?.obfuscatedExternalProfileId ?? null;
  const grade =
    plan === PLAN.SINGLE ? (spec?.grade ?? readSingleGrade(gradeCandidate)) : null;

  if (plan === PLAN.SINGLE && grade === null) {
    throw new PlayError('Choose the class or Nursery this plan should open, then try again.');
  }

  return {
    productId,
    plan,
    grade,
    status,
    expiresAt: expiryMs,
    purchasedAt: purchase.startTime ? Date.parse(purchase.startTime) : Date.now(),
    orderId: purchase.latestOrderId ?? item.latestSuccessfulOrderId ?? null,
    basePlanId,
    autoRenewing: item.autoRenewingPlan?.autoRenewEnabled ?? null,
    acknowledged: isAcknowledged(purchase.acknowledgementState),
    raw: purchase,
  };
}

async function applySubscription({
  uid,
  purchaseToken,
  grade = null,
  source = 'play',
  expectedProductId = null,
}) {
  const purchase = await getSubscriptionPurchase(purchaseToken);
  const entry = subscriptionEntry({ purchase, purchaseToken, uid, gradeHint: grade, source });

  if (expectedProductId && entry.productId !== expectedProductId) {
    throw new PlayError('That purchase is for a different plan.');
  }

  if (entry.status === 'pending') {
    throw new PlayError('Google Play is still processing this payment. Try again in a moment.');
  }
  if (entry.status === 'refunded') {
    throw new PlayError('Google Play revoked this subscription.');
  }

  await grantPurchase({
    uid,
    plan: entry.plan,
    grade: entry.grade,
    purchaseToken,
    productId: entry.productId,
    basePlanId: entry.basePlanId,
    orderId: entry.orderId,
    purchasedAt: entry.purchasedAt,
    expiresAt: entry.expiresAt,
    status: entry.status,
    source,
    kind: 'subscription',
    autoRenewing: entry.autoRenewing,
  });

  if (!entry.acknowledged && (entry.status === 'active' || entry.status === 'grace')) {
    await acknowledgeSubscriptionPurchase(entry.productId, purchaseToken).catch((error) => {
      // The client acknowledges too; a failed server ack must not undo a
      // purchase that was already recorded.
      console.warn('play subscription acknowledge failed', error.message);
    });
  }

  return getEntitlement(uid);
}

async function applyOneTime({ uid, productId, purchaseToken, source = 'play' }) {
  const spec = PLAY_PRODUCTS[productId] ?? null;
  const legacy = LEGACY_ONE_TIME_PRODUCTS[productId] ?? null;
  if (spec?.type === 'subscription') {
    throw new PlayError('That product is a subscription, not a one-time purchase.');
  }
  if (!spec && !legacy) {
    throw new PlayError('Unknown product.');
  }

  const purchase = await getProductPurchase(productId, purchaseToken);
  if (purchase.purchaseState === 1) throw new PlayError('Google Play cancelled this purchase.');
  if (purchase.purchaseState !== 0) {
    throw new PlayError('Google Play is still processing this payment. Try again in a moment.');
  }
  if (
    purchase.obfuscatedExternalAccountId &&
    purchase.obfuscatedExternalAccountId !== uid
  ) {
    throw new PlayError('This purchase belongs to a different kalquira account.');
  }

  const purchasedAt = Number(purchase.purchaseTime) || Date.now();

  if (legacy?.plan === 'nursery') {
    // The deleted `kalquira_nursery` product opened Nursery for a year only.
    await applyNurseryAccess({
      uid,
      until: purchasedAt + legacy.days * DAY_MS,
      source,
      token: purchaseToken,
    });
  } else {
    // tier_7, and the earlier `lifetime` product: one payment, no expiry ever.
    const plan = spec?.plan ?? legacy.plan;
    await grantPurchase({
      uid,
      plan,
      purchaseToken,
      productId,
      orderId: purchase.orderId ?? null,
      purchasedAt,
      expiresAt: null,
      status: 'active',
      source,
      kind: spec ? 'one_time' : 'legacy',
    });
  }

  if (purchase.acknowledgementState === 0) {
    await acknowledgeProductPurchase(productId, purchaseToken).catch((error) => {
      console.warn('play acknowledge failed', error.message);
    });
  }

  return getEntitlement(uid);
}

/**
 * Verifies a purchase token with Google Play and writes the entitlement.
 * Safe to call twice: the token is the idempotency key.
 */
export async function verifyPlayPurchase({
  uid,
  productId,
  purchaseToken,
  grade = null,
  basePlanId = null,
}) {
  if (!purchaseToken || typeof purchaseToken !== 'string') {
    throw new PlayError('Missing purchase token.');
  }
  if (!productId || typeof productId !== 'string') {
    throw new PlayError('Missing product ID.');
  }

  const entitlement = isSubscriptionProduct(productId)
    ? await applySubscription({
        uid,
        purchaseToken,
        grade,
        source: 'play',
        expectedProductId: productId,
      })
    : await applyOneTime({ uid, productId, purchaseToken, source: 'play' });

  return {
    ok: true,
    plan: entitlement?.plan ?? null,
    status: entitlement?.status ?? null,
    classes: entitlement?.classes ?? [],
    nursery: Boolean(entitlement?.nursery),
    expiresAt: entitlement?.expiresAt ?? null,
    basePlanId: basePlanId ?? null,
    entitlement: entitlement ?? null,
  };
}

/** Re-reads a subscription for RTDN. Unknown tokens are ignored by the caller. */
export async function refreshSubscription(uid, purchaseToken, { source = 'play' } = {}) {
  return applySubscription({ uid, purchaseToken, source });
}

/** Re-reads a one-time purchase for RTDN. */
export async function refreshOneTimePurchase(uid, productId, purchaseToken) {
  return applyOneTime({ uid, productId, purchaseToken, source: 'play' });
}

/**
 * A voided purchase (refund, chargeback or revocation). The entitlement is
 * recalculated rather than blindly downgraded, so another active plan still
 * counts.
 */
export async function refundPurchase(purchaseToken) {
  const link = await getPurchaseLink(purchaseToken);
  if (!link?.uid) return null;

  if (link.plan === 'nursery') {
    return clearNurseryAccess(link.uid);
  }
  await setPurchaseStatus(link.uid, purchaseToken, 'refunded');
  return getEntitlement(link.uid);
}
