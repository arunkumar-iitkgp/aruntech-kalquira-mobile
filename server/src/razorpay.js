import crypto from 'node:crypto';
import { optionalBinding, requireBinding } from './lib/config.js';
import { HttpError } from './lib/errors.js';
import { firestore } from './lib/firestore.js';
import { logSecurityEvent } from './lib/security.js';
import { getEntitlement, grantPurchase, PLAN, setPurchaseStatus } from './entitlement.js';

/**
 * Razorpay Standard Checkout next to Google Play Billing.
 *
 * Google Play purchases stay exactly as they were: `play.js` verifies the
 * receipt with the Play Developer API and records it as `source: 'play'`.
 * Razorpay payments are a separate source (`source: 'razorpay'`) on the same
 * `entitlements/{uid}` document, so `resolve()` keeps deciding the plan the way
 * it always has. Nothing here writes a plan directly; every grant goes through
 * `grantPurchase()`, keyed by the Razorpay payment id, which makes a retried
 * client verification or webhook safe to replay.
 *
 * Secrets (Worker bindings, never in source or the app):
 *   RAZORPAY_KEY_ID         rzp_test_… / rzp_live_… public key id
 *   RAZORPAY_KEY_SECRET     API secret; signs order/payment calls, verifies
 *                           the client checkout signature
 *   RAZORPAY_WEBHOOK_SECRET the secret typed into the Razorpay dashboard
 *                           webhook; verifies the x-razorpay-signature header
 */

const API_BASE = 'https://api.razorpay.com/v1';
const REQUEST_TIMEOUT_MS = 15_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const RAZORPAY_ORDERS = 'razorpayOrders';
export const RAZORPAY_PAYMENTS = 'razorpayPayments';
export const RAZORPAY_CURRENCY = 'INR';
export const RAZORPAY_MERCHANT_NAME = 'kalquira';

/**
 * The Razorpay price list, in paise (₹1 = 100 paise). This is the only place an
 * amount is decided, so the app can never ask to pay ₹1 for a full-price plan.
 * Edit these amounts when a Play Console price changes; the app shows them from
 * `GET /api/payments/razorpay/catalog`, never from a hardcoded client value.
 */
export const RAZORPAY_PLANS = [
  {
    plan: PLAN.FAMILY,
    grade: null,
    amount: 80_000,
    days: 365,
    description: 'Family Pass — all 5 classes + Nursery, one year',
  },
  ...[1, 2, 3, 4, 5].map((grade) => ({
    plan: PLAN.SINGLE,
    grade,
    amount: 50_000,
    days: 365,
    description: `Class ${grade} — one year`,
  })),
  {
    plan: PLAN.SINGLE,
    grade: 'nursery',
    amount: 50_000,
    days: 365,
    description: 'Nursery Trace & Write — one year',
  },
  {
    plan: PLAN.LIFETIME,
    grade: null,
    amount: 149_900,
    days: null,
    description: 'Lifetime — every class + Nursery, pay once',
  },
];

/** True when both API keys are present, so the app knows it can offer Razorpay. */
export const razorpayConfigured = () =>
  Boolean(optionalBinding('RAZORPAY_KEY_ID').trim() && optionalBinding('RAZORPAY_KEY_SECRET').trim());

/** Public price list for the checkout screen. Amounts are in paise. */
export function razorpayCatalog() {
  return {
    currency: RAZORPAY_CURRENCY,
    enabled: razorpayConfigured(),
    plans: RAZORPAY_PLANS.map(({ plan, grade, amount, days, description }) => ({
      plan,
      grade,
      amount,
      days,
      description,
    })),
  };
}

/** A single-class plan needs a class; 'nursery' or 1–5. */
const readGrade = (value) => {
  if (value === 'nursery') return 'nursery';
  if (value === null || value === undefined || value === '') return null;
  const grade = Number(value);
  return Number.isInteger(grade) && grade >= 1 && grade <= 5 ? grade : null;
};

/**
 * The catalogue row for a plan (and class, for the single-class plan). Returns
 * null for anything this build does not sell, which is what both order creation
 * and verification check before touching money.
 */
export function findPlan(plan, grade = null) {
  if (plan !== PLAN.SINGLE && plan !== PLAN.FAMILY && plan !== PLAN.LIFETIME) return null;
  const wanted = plan === PLAN.SINGLE ? readGrade(grade) : null;
  if (plan === PLAN.SINGLE && wanted === null) return null;
  return (
    RAZORPAY_PLANS.find(
      (entry) => entry.plan === plan && String(entry.grade) === String(wanted),
    ) ?? null
  );
}

const iso = (at) => new Date(at).toISOString();
const db = () => firestore();
const orderRef = (orderId) => db().collection(RAZORPAY_ORDERS).doc(String(orderId));
const paymentRef = (paymentId) => db().collection(RAZORPAY_PAYMENTS).doc(String(paymentId));

/** Constant-time comparison for hex digests, so a signature cannot be guessed by timing. */
export function signaturesMatch(expected, provided) {
  const a = Buffer.from(String(expected ?? ''));
  const b = Buffer.from(String(provided ?? ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

/** Razorpay's checkout signature: HMAC-SHA256 of `order_id|payment_id`. */
export const paymentSignature = (orderId, paymentId, secret) =>
  crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

export function validPaymentSignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  return signaturesMatch(paymentSignature(orderId, paymentId, secret), signature);
}

/** Webhook signature: HMAC-SHA256 over the exact raw request body. */
export const webhookSignature = (rawBody, secret) =>
  crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

export function validWebhookSignature({ rawBody, signature, secret }) {
  if (typeof rawBody !== 'string' || !rawBody || !signature || !secret) return false;
  return signaturesMatch(webhookSignature(rawBody, secret), signature);
}

/**
 * Pulls the payment, order and notes out of a Razorpay webhook body. Pure, so
 * the router can log what it saw and the tests can cover the mapping without
 * Firestore. Returns null when there is no payment to act on.
 */
export function paymentFromEvent(event) {
  const payment = event?.payload?.payment?.entity ?? null;
  if (!payment?.id) return null;

  const order = event?.payload?.order?.entity ?? null;
  // Order notes were written by us at order creation; payment notes carry the
  // checkout's own notes. Order notes win, because only the server set them.
  const notes = { ...(payment.notes ?? {}), ...(order?.notes ?? {}) };
  const createdAt = Number(payment.created_at) * 1000;

  return {
    paymentId: String(payment.id),
    orderId: payment.order_id
      ? String(payment.order_id)
      : order?.id
        ? String(order.id)
        : null,
    uid: notes.uid ? String(notes.uid) : null,
    plan: notes.plan ? String(notes.plan) : null,
    grade: readGrade(notes.grade),
    amount: Number(payment.amount),
    currency: payment.currency ?? RAZORPAY_CURRENCY,
    purchasedAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
    method: payment.method ?? null,
    status: payment.status ?? null,
    email: notes.email ? String(notes.email) : null,
  };
}

/**
 * A refund event. Only a full refund revokes access; a partial refund is
 * recorded but leaves the plan alone. When the webhook does not include the
 * original payment amount, the refund is treated as full (the safe choice).
 */
export function refundFromEvent(event) {
  const refund = event?.payload?.refund?.entity;
  if (!refund?.payment_id) return null;
  const paid = Number(event?.payload?.payment?.entity?.amount);
  const refunded = Number(refund.amount);
  return {
    paymentId: String(refund.payment_id),
    refundId: refund.id ? String(refund.id) : null,
    amount: Number.isFinite(refunded) ? refunded : null,
    full: !Number.isFinite(paid) || !Number.isFinite(refunded) || refunded >= paid,
  };
}

async function razorpayFetch(path, { method = 'GET', body = null } = {}) {
  const keyId = requireBinding(
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_ID is not configured, so Razorpay payments are unavailable.',
  );
  const keySecret = requireBinding(
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_KEY_SECRET is not configured, so Razorpay payments are unavailable.',
  );
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: body === null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    console.error('razorpay request failed', path, error?.message ?? error);
    throw new HttpError('Razorpay could not be reached. Please try again.', 502);
  }

  const parsed = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(
      'razorpay api error',
      path,
      response.status,
      parsed?.error?.description ?? parsed?.error?.reason ?? '',
    );
    // Razorpay's own 4xx messages are safe to show ("amount too small"); an
    // upstream 5xx is not, so it becomes a generic 502.
    throw new HttpError(
      parsed?.error?.description ?? `Razorpay responded ${response.status}.`,
      response.status >= 500 ? 502 : 400,
    );
  }
  return parsed;
}

export async function getRazorpayOrder(orderId) {
  if (!orderId) return null;
  const snapshot = await orderRef(orderId).get();
  return snapshot.exists ? snapshot.data() : null;
}

async function getRazorpayPayment(paymentId) {
  if (!paymentId) return null;
  const snapshot = await paymentRef(paymentId).get();
  return snapshot.exists ? snapshot.data() : null;
}

/**
 * Creates a Razorpay order for the signed-in account. The amount, currency and
 * plan are decided here from the server price list and copied into the order
 * notes, so both the client verification and the webhook can map the payment
 * back to this uid without trusting anything the phone sends.
 */
export async function createRazorpayOrder({ uid, email = null, plan, grade = null }) {
  const spec = findPlan(plan, grade);
  if (!spec) throw new HttpError('That plan is not available with Razorpay.', 400);

  const receipt = `kalq_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const notes = {
    uid,
    plan: spec.plan,
    // An empty grade keeps the note present and string-shaped for Family/Lifetime.
    grade: spec.grade === null ? '' : String(spec.grade),
  };
  if (email) notes.email = email;

  const order = await razorpayFetch('/orders', {
    method: 'POST',
    body: { amount: spec.amount, currency: RAZORPAY_CURRENCY, receipt, notes },
  });

  const at = Date.now();
  await orderRef(order.id).set({
    orderId: String(order.id),
    uid,
    email: email ?? null,
    plan: spec.plan,
    grade: spec.grade,
    amount: spec.amount,
    currency: RAZORPAY_CURRENCY,
    receipt,
    status: 'created',
    createdAt: iso(at),
    updatedAt: iso(at),
  });

  return {
    ok: true,
    orderId: String(order.id),
    amount: spec.amount,
    currency: RAZORPAY_CURRENCY,
    plan: spec.plan,
    grade: spec.grade,
    description: spec.description,
    name: RAZORPAY_MERCHANT_NAME,
  };
}

/**
 * Captures an authorised payment. Most Razorpay accounts capture
 * automatically; an account set to manual capture leaves the payment
 * `authorized`, and without this step the parent's money would be held but the
 * plan never granted. A captured payment is returned unchanged.
 */
async function captureIfNeeded(payment) {
  if (payment?.status === 'captured') return payment;
  if (payment?.status !== 'authorized') return payment;

  try {
    const captured = await razorpayFetch(`/payments/${encodeURIComponent(payment.id)}/capture`, {
      method: 'POST',
      body: { amount: Number(payment.amount), currency: payment.currency ?? RAZORPAY_CURRENCY },
    });
    return captured ?? payment;
  } catch (error) {
    // Someone else (dashboard, auto-capture) may have captured it meanwhile.
    console.error('razorpay capture failed', payment.id, error?.message ?? error);
    return razorpayFetch(`/payments/${encodeURIComponent(payment.id)}`);
  }
}

/**
 * Records one settled Razorpay payment and grants the plan. Idempotent:
 *
 *  - the Firestore document is keyed by payment id, so a replay is recognised;
 *  - the entitlement entry is keyed by the same payment id, and its expiry is
 *    derived from the payment's own timestamp, so replaying can never extend a
 *    plan or overwrite a newer one;
 *  - a payment already marked refunded is never re-granted by a late webhook.
 */
async function settlePayment({
  uid,
  orderId,
  paymentId,
  plan,
  grade,
  amount,
  purchasedAt,
  eventId = null,
  method = null,
}) {
  const spec = findPlan(plan, grade);
  if (!spec) throw new HttpError('That payment is for an unknown plan.', 400);
  if (Number(amount) !== spec.amount) {
    throw new HttpError('The paid amount does not match the plan price.', 400, 'amount_mismatch');
  }

  const existing = await getRazorpayPayment(paymentId);
  if (existing?.status === 'refunded') {
    return { granted: false, duplicate: true, refunded: true, plan: spec.plan };
  }
  const duplicate = existing?.status === 'processed';

  // The grant is written before the dedupe marker: if the Worker dies between
  // the two, a retry repeats a harmless idempotent grant instead of leaving a
  // paid parent locked out.
  const entitlement = await grantPurchase({
    uid,
    plan: spec.plan,
    grade: spec.grade,
    purchaseToken: paymentId,
    productId: `razorpay_${spec.plan}${spec.grade === null ? '' : `_${spec.grade}`}`,
    orderId,
    purchasedAt,
    expiresAt: spec.days === null ? null : purchasedAt + spec.days * DAY_MS,
    status: 'active',
    source: 'razorpay',
    kind: 'one_time',
  });

  const at = Date.now();
  await paymentRef(paymentId).set(
    {
      paymentId,
      orderId,
      uid,
      plan: spec.plan,
      grade: spec.grade,
      amount: spec.amount,
      currency: RAZORPAY_CURRENCY,
      status: 'processed',
      source: 'razorpay',
      eventId,
      method,
      purchasedAt: iso(purchasedAt),
      processedAt: iso(at),
    },
    { merge: true },
  );

  if (orderId) {
    await orderRef(orderId)
      .set({ status: 'paid', paymentId, paidAt: iso(at), updatedAt: iso(at) }, { merge: true })
      .catch((error) => console.warn('razorpay order update failed', orderId, error.message));
  }

  return { granted: true, duplicate, refunded: false, plan: spec.plan, entitlement };
}

/**
 * Verifies the browser/app checkout callback: the HMAC signature first, then
 * the payment and order from the Razorpay API (never from the phone). The
 * order notes must name the caller's uid, so one account cannot claim another
 * account's payment.
 */
export async function verifyRazorpayPayment({ uid, orderId, paymentId, signature }) {
  const keySecret = requireBinding(
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_KEY_SECRET is not configured, so payments cannot be verified.',
  );
  if (!orderId || !paymentId || !signature) {
    throw new HttpError('Missing Razorpay payment details.', 400, 'missing_payment_details');
  }
  if (!validPaymentSignature({ orderId, paymentId, signature, secret: keySecret })) {
    throw new HttpError('That payment signature is not valid.', 400, 'invalid_signature');
  }

  const order = await razorpayFetch(`/orders/${encodeURIComponent(orderId)}`);
  const storedOrder = await getRazorpayOrder(orderId);
  const ownerUid = order?.notes?.uid ? String(order.notes.uid) : storedOrder?.uid ?? null;
  if (!ownerUid || ownerUid !== uid) {
    throw new HttpError('That payment belongs to a different account.', 403, 'not_owner');
  }

  const rawPayment = await razorpayFetch(`/payments/${encodeURIComponent(paymentId)}`);
  if (rawPayment?.order_id !== orderId) {
    throw new HttpError('That payment does not belong to this order.', 400, 'order_mismatch');
  }
  if (Number(rawPayment?.amount) !== Number(order?.amount)) {
    throw new HttpError('The paid amount does not match this order.', 400, 'amount_mismatch');
  }
  const payment = await captureIfNeeded(rawPayment);
  if (payment?.status !== 'captured') {
    throw new HttpError(
      'Razorpay has not captured this payment yet. It unlocks as soon as the payment clears.',
      409,
      'not_captured',
    );
  }

  const plan = order?.notes?.plan ? String(order.notes.plan) : storedOrder?.plan ?? null;
  const grade =
    order?.notes?.grade !== undefined ? order.notes.grade : storedOrder?.grade ?? null;

  const result = await settlePayment({
    uid,
    orderId,
    paymentId,
    plan,
    grade,
    amount: rawPayment.amount,
    purchasedAt:
      Number(rawPayment.created_at) * 1000 > 0
        ? Number(rawPayment.created_at) * 1000
        : Date.now(),
    method: rawPayment.method ?? null,
  });

  const entitlement = result.entitlement ?? (await getEntitlement(uid));
  return {
    ok: true,
    granted: result.granted,
    duplicate: result.duplicate,
    plan: entitlement?.plan ?? result.plan ?? null,
    status: entitlement?.status ?? null,
    classes: entitlement?.classes ?? [],
    nursery: Boolean(entitlement?.nursery),
    expiresAt: entitlement?.expiresAt ?? null,
    entitlement: entitlement ?? null,
  };
}

/**
 * Handles one Razorpay webhook. The raw body is verified before it is parsed,
 * and every event is safe to receive twice:
 *
 *   payment.captured / order.paid   grant (or confirm) the plan
 *   payment.failed                  record the attempt, grant nothing
 *   refund.created / refund.processed
 *                                   full refund revokes, partial is recorded
 */
export async function handleRazorpayWebhook({ rawBody, signature, eventId = null }) {
  const webhookSecret = requireBinding(
    'RAZORPAY_WEBHOOK_SECRET',
    'RAZORPAY_WEBHOOK_SECRET is not configured, so Razorpay webhooks are refused.',
  );
  if (!signature) {
    // No code of its own, so log it here; the invalid-signature branch below is
    // logged by the shared route wrapper in src/index.js.
    logSecurityEvent('webhook_rejected', {
      route: '/api/webhooks/razorpay',
      method: 'POST',
      status: 400,
      detail: { webhook: 'razorpay', reason: 'missing_signature' },
    });
    throw new HttpError('Missing x-razorpay-signature header.', 400);
  }
  if (!validWebhookSignature({ rawBody, signature, secret: webhookSecret })) {
    throw new HttpError('Invalid Razorpay webhook signature.', 401, 'invalid_signature');
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw new HttpError('The webhook body is not JSON.', 400);
  }

  const type = String(event?.event ?? '');

  if (type === 'payment.failed') {
    const payment = paymentFromEvent(event);
    if (!payment?.paymentId) return { handled: false, reason: 'missing_payment', event: type };
    const existing = await getRazorpayPayment(payment.paymentId);
    if (!existing) {
      await paymentRef(payment.paymentId).set(
        {
          paymentId: payment.paymentId,
          orderId: payment.orderId,
          uid: payment.uid,
          plan: payment.plan,
          grade: payment.grade,
          amount: payment.amount,
          currency: payment.currency,
          status: 'failed',
          eventId,
          failedAt: iso(Date.now()),
        },
        { merge: true },
      );
    }
    return { handled: true, event: type, granted: false, paymentId: payment.paymentId };
  }

  if (type === 'payment.captured' || type === 'order.paid') {
    const payment = paymentFromEvent(event);
    if (!payment?.paymentId) return { handled: false, reason: 'missing_payment', event: type };

    const storedOrder = await getRazorpayOrder(payment.orderId);
    const uid = payment.uid ?? storedOrder?.uid ?? null;
    const plan = payment.plan ?? storedOrder?.plan ?? null;
    const grade = payment.grade ?? storedOrder?.grade ?? null;
    if (!uid || !plan) {
      // Not one of ours (another integration on the same account): acknowledge
      // with a 200 so Razorpay stops retrying, and change nothing.
      return { handled: false, reason: 'unknown_order', event: type };
    }

    // order.paid also fires for an authorised (not yet captured) payment on
    // accounts set to manual capture, so confirm the money is really captured.
    let paid = payment;
    if (payment.status !== 'captured') {
      paid = await captureIfNeeded(
        await razorpayFetch(`/payments/${encodeURIComponent(payment.paymentId)}`),
      );
      if (paid?.status !== 'captured') {
        return {
          handled: false,
          reason: 'not_captured',
          event: type,
          paymentId: payment.paymentId,
        };
      }
    }

    const result = await settlePayment({
      uid,
      orderId: payment.orderId,
      paymentId: payment.paymentId,
      plan,
      grade,
      amount: paid.amount ?? payment.amount,
      purchasedAt: payment.purchasedAt,
      eventId,
      method: paid.method ?? payment.method,
    });

    return {
      handled: true,
      event: type,
      uid,
      paymentId: payment.paymentId,
      granted: result.granted,
      duplicate: result.duplicate,
      refunded: result.refunded,
    };
  }

  if (type.startsWith('refund.')) {
    const refund = refundFromEvent(event);
    if (!refund) return { handled: false, reason: 'missing_refund', event: type };

    const stored = await getRazorpayPayment(refund.paymentId);
    const uid = stored?.uid ?? paymentFromEvent(event)?.uid ?? null;
    if (!uid) return { handled: false, reason: 'unknown_payment', event: type };

    if (!refund.full) {
      await paymentRef(refund.paymentId).set(
        {
          partialRefundAmount: refund.amount,
          lastRefundId: refund.refundId,
          lastRefundAt: iso(Date.now()),
        },
        { merge: true },
      );
      return { handled: true, event: type, uid, revoked: false, partial: true };
    }

    await setPurchaseStatus(uid, refund.paymentId, 'refunded');
    await paymentRef(refund.paymentId).set(
      {
        status: 'refunded',
        lastRefundId: refund.refundId,
        refundedAt: iso(Date.now()),
      },
      { merge: true },
    );
    return { handled: true, event: type, uid, revoked: true, partial: false };
  }

  return { handled: false, reason: 'ignored_event', event: type || null };
}
