import crypto from 'node:crypto';

const API = 'https://api.razorpay.com/v1';

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set on the server.');
  }
  return { keyId, keySecret };
}

const authHeader = () => {
  const { keyId, keySecret } = credentials();
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
};

async function call(path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: authHeader(),
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = body?.error?.description ?? `Razorpay responded ${response.status}`;
    throw new Error(reason);
  }
  return body;
}

/**
 * The publishable half of the key pair. Razorpay Checkout needs it on the
 * device; the secret never leaves this server. The app asks for it together
 * with an order, so no key is compiled into the APK.
 */
export function publicKeyId() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  if (!keyId) {
    throw new Error('RAZORPAY_KEY_ID is not set on the server.');
  }
  return keyId;
}

export function pricePaise() {
  const value = Number(process.env.PRICE_PAISE ?? 49900);
  if (!Number.isFinite(value) || value < 100) {
    throw new Error('PRICE_PAISE must be at least 100 (₹1).');
  }
  return Math.round(value);
}

/**
 * One order for the ₹499 full-access plan: every class for a year. The order is
 * bound to the account in its notes, so a payment can never be replayed onto
 * another login.
 */
export async function createOrder({ uid, email }) {
  return call('/orders', {
    method: 'POST',
    body: JSON.stringify({
      amount: pricePaise(),
      currency: 'INR',
      receipt: `kalquira_full_${uid.slice(0, 18)}_${Date.now()}`,
      notes: { uid, email: email ?? '', plan: 'full' },
    }),
  });
}

export async function getOrder(orderId) {
  return call(`/orders/${encodeURIComponent(orderId)}`);
}

export async function getOrderPayments(orderId) {
  return call(`/orders/${encodeURIComponent(orderId)}/payments`);
}

export async function getPayment(paymentId) {
  return call(`/payments/${encodeURIComponent(paymentId)}`);
}

/**
 * Collects an authorised payment. Accounts with automatic capture never need
 * this; with manual capture the money is only taken by an explicit capture, and
 * an uncaptured payment is refunded after five days.
 */
export async function capturePayment({ paymentId, amount, currency = 'INR' }) {
  return call(`/payments/${encodeURIComponent(paymentId)}/capture`, {
    method: 'POST',
    body: JSON.stringify({ amount, currency }),
  });
}

export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  const { keySecret } = credentials();
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature ?? ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature ?? ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
