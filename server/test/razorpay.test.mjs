import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { configure } from '../src/lib/config.js';
import { PLAN } from '../src/entitlement.js';
import {
  findPlan,
  paymentFromEvent,
  paymentSignature,
  RAZORPAY_PLANS,
  razorpayCatalog,
  refundFromEvent,
  signaturesMatch,
  validPaymentSignature,
  validWebhookSignature,
  webhookSignature,
} from '../src/razorpay.js';

// Razorpay routes read Worker bindings at call time; an empty binding set keeps
// the pure helpers testable.
configure({});

const SECRET = 'test_key_secret';
const WEBHOOK_SECRET = 'test_webhook_secret';

/** A captured-payment webhook as Razorpay sends it. */
const capturedEvent = (overrides = {}) => ({
  entity: 'event',
  event: 'payment.captured',
  payload: {
    payment: {
      entity: {
        id: 'pay_TEST123',
        order_id: 'order_TEST123',
        amount: 149_900,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
        created_at: 1_763_000_000,
        notes: { uid: 'user-1', plan: 'family_annual', grade: '' },
        ...overrides.payment,
      },
    },
    order: {
      entity: {
        id: 'order_TEST123',
        amount: 149_900,
        notes: { uid: 'user-1', plan: 'family_annual', grade: '' },
        ...overrides.order,
      },
    },
  },
});

test('the Razorpay price list covers every paid plan in paise', () => {
  for (const entry of RAZORPAY_PLANS) {
    assert.ok(Number.isInteger(entry.amount) && entry.amount > 0, 'amount is paise');
    assert.ok(entry.plan === PLAN.SINGLE || entry.plan === PLAN.FAMILY || entry.plan === PLAN.LIFETIME);
    if (entry.plan === PLAN.LIFETIME) assert.equal(entry.days, null);
  }
  for (const grade of [1, 2, 3, 4, 5, 'nursery']) {
    assert.ok(findPlan(PLAN.SINGLE, grade), `class ${grade} has a price`);
  }
  assert.ok(findPlan(PLAN.FAMILY));
  assert.ok(findPlan(PLAN.LIFETIME));
});

test('an unknown plan or a single-class plan without a class is refused', () => {
  assert.equal(findPlan('free'), null);
  assert.equal(findPlan('monthly'), null);
  assert.equal(findPlan(PLAN.SINGLE, null), null);
  assert.equal(findPlan(PLAN.SINGLE, 6), null);
  assert.equal(findPlan(PLAN.SINGLE, 'nursery').grade, 'nursery');
  // A stray grade on Family/Lifetime does not change the plan's price.
  assert.equal(findPlan(PLAN.FAMILY, 3).grade, null);
});

test('the client checkout signature is HMAC-SHA256 over order_id|payment_id', () => {
  const expected = paymentSignature('order_A', 'pay_B', SECRET);
  assert.equal(expected, crypto.createHmac('sha256', SECRET).update('order_A|pay_B').digest('hex'));
  assert.equal(validPaymentSignature({ orderId: 'order_A', paymentId: 'pay_B', signature: expected, secret: SECRET }), true);
  assert.equal(
    validPaymentSignature({ orderId: 'order_A', paymentId: 'pay_C', signature: expected, secret: SECRET }),
    false,
  );
  assert.equal(
    validPaymentSignature({ orderId: 'order_A', paymentId: 'pay_B', signature: expected, secret: 'wrong' }),
    false,
  );
  assert.equal(validPaymentSignature({ orderId: '', paymentId: 'pay_B', signature: expected, secret: SECRET }), false);
});

test('the webhook signature covers the exact raw body', () => {
  const body = JSON.stringify(capturedEvent());
  const signature = webhookSignature(body, WEBHOOK_SECRET);
  assert.equal(validWebhookSignature({ rawBody: body, signature, secret: WEBHOOK_SECRET }), true);
  // A single changed byte, a missing header or the wrong secret all fail.
  assert.equal(validWebhookSignature({ rawBody: `${body} `, signature, secret: WEBHOOK_SECRET }), false);
  assert.equal(validWebhookSignature({ rawBody: body, signature: undefined, secret: WEBHOOK_SECRET }), false);
  assert.equal(validWebhookSignature({ rawBody: body, signature, secret: 'other' }), false);
});

test('signatures of different lengths are rejected without throwing', () => {
  assert.equal(signaturesMatch('abcdef', 'abc'), false);
  assert.equal(signaturesMatch('', ''), false);
  assert.equal(signaturesMatch('abcdef', 'abcdef'), true);
});

test('a captured payment maps to the uid, plan and amount from the order notes', () => {
  const payment = paymentFromEvent(capturedEvent());
  assert.equal(payment.paymentId, 'pay_TEST123');
  assert.equal(payment.orderId, 'order_TEST123');
  assert.equal(payment.uid, 'user-1');
  assert.equal(payment.plan, 'family_annual');
  assert.equal(payment.grade, null);
  assert.equal(payment.amount, 149_900);
  assert.equal(payment.currency, 'INR');
  assert.equal(payment.purchasedAt, 1_763_000_000_000);
});

test('a single-class payment keeps its class', () => {
  const payment = paymentFromEvent(
    capturedEvent({
      payment: { notes: { uid: 'user-2', plan: 'single_annual', grade: '4' } },
      order: { notes: { uid: 'user-2', plan: 'single_annual', grade: '4' } },
    }),
  );
  assert.equal(payment.grade, 4);
  assert.equal(findPlan(payment.plan, payment.grade).grade, 4);
});

test('order notes win over checkout notes, and a missing payment is ignored', () => {
  const payment = paymentFromEvent(
    capturedEvent({
      payment: { notes: { uid: 'someone-else', plan: 'lifetime' } },
      order: { notes: { uid: 'user-1', plan: 'family_annual', grade: '' } },
    }),
  );
  assert.equal(payment.uid, 'user-1');
  assert.equal(payment.plan, 'family_annual');
  assert.equal(paymentFromEvent({ event: 'payment.captured', payload: {} }), null);
});

test('a full refund revokes, a partial refund does not, a missing amount is treated as full', () => {
  const refundEvent = (refund, paymentAmount = 149_900) => ({
    event: 'refund.created',
    payload: {
      refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', ...refund } },
      payment: { entity: { id: 'pay_1', amount: paymentAmount } },
    },
  });

  assert.deepEqual(refundFromEvent(refundEvent({ amount: 149_900 })).full, true);
  assert.deepEqual(refundFromEvent(refundEvent({ amount: 20_000 })).full, false);
  // No payment entity in the webhook: the safe reading is a full refund.
  const noPayment = { event: 'refund.created', payload: { refund: { entity: { id: 'r', payment_id: 'p', amount: 100 } } } };
  assert.equal(refundFromEvent(noPayment).full, true);
  assert.equal(refundFromEvent({ payload: {} }), null);
});

test('the catalog only advertises Razorpay when both keys are configured', () => {
  configure({});
  assert.equal(razorpayCatalog().enabled, false);
  configure({ RAZORPAY_KEY_ID: 'rzp_test_123', RAZORPAY_KEY_SECRET: 'secret' });
  assert.equal(razorpayCatalog().enabled, true);
  configure({});
});
