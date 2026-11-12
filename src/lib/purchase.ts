import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { paymentServerUrl, purchaseReturnUrl } from '@/config/firebase';
import type { CheckoutOrder, CheckoutPayment } from '@/lib/checkoutTypes';
import { firebaseAuth } from '@/lib/firebase';
import { openNativeCheckout } from '@/lib/nativeCheckout';
import type { Grade } from '@/theme';

export type CheckoutOutcome = 'returned' | 'cancelled';

export type CheckoutErrorKind = 'unconfigured' | 'signed-out' | 'checkout' | 'server';

export class CheckoutError extends Error {
  readonly kind: CheckoutErrorKind;

  constructor(message: string, kind: CheckoutErrorKind) {
    super(message);
    this.name = 'CheckoutError';
    this.kind = kind;
  }
}

export const paymentsConfigured = paymentServerUrl.length > 0;

/** One ₹499 block: a single class, or the Trace & Write pack. */
export type PurchaseTarget = { kind: 'class'; grade: Grade } | { kind: 'trace' };

export const targetName = (target: PurchaseTarget): string =>
  target.kind === 'trace' ? 'Trace & Write' : `Class ${target.grade}`;

const targetBody = (target: PurchaseTarget) =>
  target.kind === 'trace' ? { item: 'trace' as const } : { grade: target.grade };

/**
 * The price and the payment itself live on the server; the app only asks for a
 * short-lived ₹499 order for the block that was tapped, bound to this Firebase
 * account. The server answers with the order and the *publishable* Razorpay
 * key, so no key material is ever shipped in the APK.
 */
async function requestOrder(
  idToken: string,
  email: string,
  target: PurchaseTarget,
): Promise<CheckoutOrder> {
  const response = await fetch(`${paymentServerUrl}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ email, ...targetBody(target) }),
  });

  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new CheckoutError(
      detail?.error ?? `Payment server error (${response.status}).`,
      'server',
    );
  }

  const data = (await response.json()) as Partial<CheckoutOrder>;
  const matches =
    target.kind === 'trace'
      ? data.item === 'trace' || data.plan === 'trace'
      : data.grade === target.grade;
  if (!data.orderId || !data.keyId || !matches) {
    throw new CheckoutError('Payment server did not return an order.', 'server');
  }

  return {
    orderId: data.orderId,
    amount: Number(data.amount) || 0,
    currency: data.currency ?? 'INR',
    keyId: data.keyId,
    plan: target.kind === 'trace' ? 'trace' : 'class',
    ...(target.kind === 'trace' ? { item: 'trace' as const } : { grade: target.grade }),
    checkoutUrl: data.checkoutUrl ?? '',
  };
}

/**
 * Sends the fields Razorpay Checkout returned to the server, which stores them,
 * re-builds the signature with the secret and checks the captured status before
 * unlocking the block that was paid for. A payment that is still settling is
 * left to the webhook, and the paywall keeps polling the claim.
 */
async function verifyNativePayment(idToken: string, payment: CheckoutPayment): Promise<void> {
  const response = await fetch(`${paymentServerUrl}/api/payments/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      orderId: payment.orderId,
      paymentId: payment.paymentId,
      signature: payment.signature,
    }),
  });

  if (response.status === 409) return;

  const detail = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    throw new CheckoutError(
      detail?.error ?? `Payment could not be confirmed (${response.status}).`,
      'server',
    );
  }
}

/**
 * Runs one purchase — one class, or the Trace & Write pack. Android and iOS
 * open Razorpay's in-app Checkout and confirm the payment with the server. The
 * web build has no native Checkout, so it opens the server's hosted page and
 * returns through the `kalquira://` link.
 */
export async function startCheckout(target: PurchaseTarget): Promise<CheckoutOutcome> {
  if (!paymentsConfigured) {
    throw new CheckoutError('Payments are not set up yet.', 'unconfigured');
  }

  const user = firebaseAuth.currentUser;
  if (!user) throw new CheckoutError('Please sign in again.', 'signed-out');

  const idToken = await user.getIdToken();
  const email = user.email ?? '';
  const order = await requestOrder(idToken, email, target);

  if (Platform.OS === 'web') {
    const result = await WebBrowser.openAuthSessionAsync(order.checkoutUrl, purchaseReturnUrl);
    return result.type === 'success' ? 'returned' : 'cancelled';
  }

  let payment: CheckoutPayment | null;
  try {
    payment = await openNativeCheckout(order, email || null);
  } catch (error) {
    throw new CheckoutError(
      error instanceof Error && error.message
        ? error.message
        : 'The payment could not be completed.',
      'checkout',
    );
  }

  // The customer closed Razorpay without paying.
  if (!payment) return 'cancelled';

  // A payment that is still settling also ends up here: the paywall polls the
  // claim while the capture lands, so a slow bank does not look like a lost
  // payment.
  await verifyNativePayment(idToken, payment);
  return 'returned';
}
