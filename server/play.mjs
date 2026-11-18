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
 * Google Play products this build sells.
 *
 *   kalquira_annual       one auto-renewing subscription with two base plans:
 *                         single_annual  one class + 1 child profile
 *                         family_annual  all 5 classes + Nursery + 3 profiles
 *   kalquira_nursery_sub  its own auto-renewing subscription, Nursery only
 *   lifetime              one one-time product, every class forever
 *
 * `kalquira_nursery` was deleted from Play Console and its ID is reserved for
 * good, so the standalone Nursery product is sold as `kalquira_nursery_sub`.
 * The four `kalquira_tier_*` products from the previous release stay accepted
 * so a restore on an old purchase still works and is migrated once.
 */
export const PLAY_SUBSCRIPTION_ID = 'kalquira_annual';
export const PLAY_NURSERY_ID = 'kalquira_nursery_sub';
export const PLAY_LIFETIME_ID = 'lifetime';
export const PLAY_BASE_PLANS = [PLAN.SINGLE, PLAN.FAMILY];
/** Both subscription products; a token from either is verified the same way. */
const PLAY_SUBSCRIPTION_IDS = [PLAY_SUBSCRIPTION_ID, PLAY_NURSERY_ID];

export const LEGACY_PRODUCTS = {
  kalquira_tier_1: { plan: PLAN.SINGLE, days: 365 },
  kalquira_nursery: { plan: 'nursery', days: 365 },
  kalquira_tier_2: { plan: PLAN.FAMILY, days: 365 },
  kalquira_tier_3: { plan: PLAN.LIFETIME, days: null },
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

/** What the single base plan can open: class 1-5, or Nursery. */
const readSingleGrade = (value) => {
  if (value === 'nursery') return 'nursery';
  const grade = Number(value);
  return Number.isInteger(grade) && grade >= 1 && grade <= 5 ? grade : null;
};

function subscriptionEntry({ purchase, purchaseToken, uid, gradeHint, source = 'play' }) {
  const item = lineItemFor(purchase);
  if (!item) throw new PlayError('Google Play did not return a subscription item.');

  const productId = item.productId ?? PLAY_SUBSCRIPTION_ID;
  if (!PLAY_SUBSCRIPTION_IDS.includes(productId)) {
    throw new PlayError('That subscription plan is not one of ours.');
  }

  const basePlanId = item.offerDetails?.basePlanId ?? null;
  if (productId === PLAY_SUBSCRIPTION_ID && !PLAY_BASE_PLANS.includes(basePlanId)) {
    throw new PlayError('That subscription plan is not one of ours.');
  }

  const accountId = purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId;
  if (accountId && accountId !== uid) {
    throw new PlayError('This subscription belongs to a different kalquira account.');
  }

  const expiryMs = item.expiryTime ? Date.parse(item.expiryTime) : null;
  const status = subscriptionState(purchase.subscriptionState, expiryMs);

  // Nursery is sold as its own subscription and opens Nursery only. It is stored
  // as a single-class purchase with the `nursery` grade, which is exactly the
  // shape every reader (resolve(), the app mirror, the paywall) already expects.
  if (productId === PLAY_NURSERY_ID) {
    if (!expiryMs) {
      throw new PlayError('Google Play did not return an expiry date for this subscription.');
    }
    return {
      productId,
      plan: PLAN.SINGLE,
      grade: 'nursery',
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

  const gradeCandidate =
    gradeHint ??
    purchase.externalAccountIdentifiers?.obfuscatedExternalProfileId ??
    null;
  const grade = basePlanId === PLAN.SINGLE ? readSingleGrade(gradeCandidate) : null;

  if (basePlanId === PLAN.SINGLE && grade === null) {
    throw new PlayError('Choose the class or Nursery this plan should open, then try again.');
  }

  return {
    productId,
    plan: basePlanId,
    status,
    expiresAt: expiryMs,
    purchasedAt: purchase.startTime ? Date.parse(purchase.startTime) : Date.now(),
    orderId: purchase.latestOrderId ?? item.latestSuccessfulOrderId ?? null,
    grade: basePlanId === PLAN.SINGLE ? grade : null,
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

async function applyOneTime({ uid, productId, purchaseToken, grade = null, source = 'play' }) {
  const product = LEGACY_PRODUCTS[productId];
  if (productId !== PLAY_LIFETIME_ID && !product) {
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
  const gradeCandidate = grade ?? purchase.obfuscatedExternalProfileId;
  const gradeNumber =
    productId === PLAY_LIFETIME_ID ? null : readSingleGrade(gradeCandidate);

  if (productId === PLAY_LIFETIME_ID) {
    await grantPurchase({
      uid,
      plan: PLAN.LIFETIME,
      purchaseToken,
      productId,
      orderId: purchase.orderId ?? null,
      purchasedAt,
      expiresAt: null,
      status: 'active',
      source,
      kind: 'one_time',
    });
  } else if (product.plan === 'nursery') {
    await applyNurseryAccess({
      uid,
      until: purchasedAt + product.days * DAY_MS,
      source,
      token: purchaseToken,
    });
  } else {
    if (product.plan === PLAN.SINGLE && gradeNumber === null) {
      throw new PlayError('Choose the class or Nursery this plan should open, then try again.');
    }
    await grantPurchase({
      uid,
      plan: product.plan,
      grade: product.plan === PLAN.SINGLE ? gradeNumber : null,
      purchaseToken,
      productId,
      basePlanId: null,
      orderId: purchase.orderId ?? null,
      purchasedAt,
      expiresAt: product.days
        ? purchasedAt + product.days * DAY_MS
        : null,
      status: 'active',
      source,
      kind: 'legacy',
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

  const entitlement = PLAY_SUBSCRIPTION_IDS.includes(productId)
    ? await applySubscription({
        uid,
        purchaseToken,
        grade,
        source: 'play',
        expectedProductId: productId,
      })
    : await applyOneTime({ uid, productId, purchaseToken, grade, source: 'play' });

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
