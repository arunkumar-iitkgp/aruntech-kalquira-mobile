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

/** The name of one ₹499 block, as shown in Razorpay Checkout. */
export function purchaseTitle({ plan, grade }) {
  if (plan === 'trace') return 'Trace & Write';
  return grade ? `Class ${grade}` : 'All classes';
}

/**
 * One ₹499 order for one block (a class or the Trace & Write pack) for one
 * year. The order is bound to the account and the block in its notes, so a
 * payment cannot be replayed onto another login or applied to another class.
 */
export async function createOrder({ uid, email, grade = null, item = null }) {
  const plan = item === 'trace' ? 'trace' : 'class';
  const notes = { uid, email: email ?? '', plan };
  if (plan === 'trace') notes.item = 'trace';
  else notes.grade = String(grade);

  return call('/orders', {
    method: 'POST',
    body: JSON.stringify({
      amount: pricePaise(),
      currency: 'INR',
      receipt: `kalquira_${plan}${grade ?? ''}_${uid.slice(0, 18)}_${Date.now()}`,
      notes,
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
