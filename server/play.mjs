import crypto from 'node:crypto';
import { adminAuth } from './firebase.mjs';
import { grantClassAccess, grantFullAccess, grantTraceAccess, parseGrade } from './premium.mjs';

/**
 * Google Play one-time products this server accepts. The IDs must match the
 * app's `src/lib/billing/catalog.ts` exactly.
 *
 *   kalquira_tier_1  one class for a year
 *   kalquira_nursery Nursery Trace & Write for a year
 *   kalquira_tier_2  every class + Nursery Trace & Write for a year
 *   kalquira_tier_3  every class + Nursery Trace & Write, lifetime
 *
 * Prices are set in the Play Console; nothing here depends on an amount.
 */
export const PLAY_PRODUCTS = {
  kalquira_tier_1: { kind: 'single', days: 365 },
  kalquira_nursery: { kind: 'nursery', days: 365 },
  kalquira_tier_2: { kind: 'family', days: 365 },
  kalquira_tier_3: { kind: 'lifetime' },
};

const CLASS_GRADES = [1, 2, 3, 4, 5];

/** A verification failure that can be shown to the parent as-is. */
export class PlayError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'PlayError';
    this.status = status;
  }
}

const packageName = () => process.env.GOOGLE_PLAY_PACKAGE_NAME ?? 'com.yourname.kidsplay';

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

async function playRequest(path, method = 'GET') {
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

/** The purchase as Google Play recorded it for this product and token. */
export const getProductPurchase = (productId, purchaseToken) =>
  playRequest(
    `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`,
  );

/**
 * Acknowledges a one-time purchase. Google auto-refunds anything left
 * unacknowledged after three days, so the server does this itself as soon as
 * the entitlement is written — the device may be closed before its callback.
 */
export const acknowledgeProductPurchase = (productId, purchaseToken) =>
  playRequest(
    `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(
      purchaseToken,
    )}/acknowledge`,
    'POST',
  );

/** What the account already owns, read from its signed claims. */
function entitlementSnapshot(claims) {
  const now = Date.now();
  const lifetime =
    claims.premium === true &&
    (typeof claims.premiumUntil !== 'number' || claims.premiumUntil > now);
  const classes = CLASS_GRADES.filter((grade) => {
    if (lifetime) return true;
    const until = claims.classAccess?.[String(grade)];
    return typeof until === 'number' && until > now;
  });
  const trace =
    lifetime ||
    (typeof claims.traceAccess === 'number' && claims.traceAccess > now) ||
    false;
  return { classes, trace };
}

/**
 * Verifies a purchase token with Google Play and grants what it bought.
 *
 * Safe to call twice: the same token is recorded in the account's paid
 * purchases, and a repeat (app retry, restore, second device) returns the
 * existing entitlement instead of adding another year.
 */
export async function verifyPlayPurchase({ uid, productId, purchaseToken, grade }) {
  const product = PLAY_PRODUCTS[productId];
  if (!product) throw new PlayError('Unknown product.');
  if (!purchaseToken || typeof purchaseToken !== 'string') {
    throw new PlayError('Missing purchase token.');
  }

  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const claims = user.customClaims ?? {};
  const paid = Array.isArray(claims.paidPayments) ? claims.paidPayments.map(String) : [];

  if (paid.includes(purchaseToken)) {
    return { ok: true, duplicate: true, plan: product.kind, ...entitlementSnapshot(claims) };
  }

  const purchase = await getProductPurchase(productId, purchaseToken);

  // 0 = purchased, 1 = cancelled, 2 = pending. Only a finished payment grants.
  if (purchase.purchaseState === 1) {
    throw new PlayError('Google Play cancelled this purchase.');
  }
  if (purchase.purchaseState !== 0) {
    throw new PlayError('Google Play is still processing this payment. Try again in a moment.');
  }
  if (
    purchase.obfuscatedExternalAccountId &&
    purchase.obfuscatedExternalAccountId !== uid
  ) {
    throw new PlayError('This purchase belongs to a different kalquira account.');
  }

  const payment = {
    orderId: purchase.orderId ?? purchaseToken,
    paymentId: purchaseToken,
  };

  if (product.kind === 'single') {
    // The app sends the class it is unlocking; a restore falls back to the
    // class Play stored with the receipt.
    const chosen = grade ?? purchase.obfuscatedExternalProfileId;
    let gradeNumber;
    try {
      gradeNumber = parseGrade(chosen);
    } catch {
      throw new PlayError('Choose the class this plan should open, then try again.');
    }
    await grantClassAccess(uid, {
      grade: gradeNumber,
      days: product.days,
      via: 'google-play',
      payment,
    });
  } else if (product.kind === 'nursery') {
    // Nursery is its own product and writes the same `traceAccess` claim the
    // Family Pass covers, so one reader serves both.
    await grantTraceAccess(uid, { days: product.days, via: 'google-play', payment });
  } else if (product.kind === 'family') {
    await grantFullAccess(uid, { days: product.days, via: 'google-play', payment });
  } else {
    await grantFullAccess(uid, { lifetime: true, via: 'google-play', payment });
  }

  if (purchase.acknowledgementState === 0) {
    await acknowledgeProductPurchase(productId, purchaseToken).catch((error) => {
      // The client acknowledges as well; a failed server ack must not undo a
      // purchase that was already recorded.
      console.warn('play acknowledge failed', error.message);
    });
  }

  const updated = await auth.getUser(uid);
  return {
    ok: true,
    plan: product.kind,
    grade: product.kind === 'single' ? parseGrade(grade ?? purchase.obfuscatedExternalProfileId) : null,
    ...entitlementSnapshot(updated.customClaims ?? {}),
  };
}
