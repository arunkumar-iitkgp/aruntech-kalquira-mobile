import RazorpayCheckout from 'react-native-razorpay';
import type { CheckoutOrder, CheckoutPayment } from '@/lib/checkoutTypes';

/** Razorpay's error code for "the customer closed Checkout without paying". */
const PAYMENT_CANCELLED = 2;

const looksCancelled = (code: unknown, description: unknown) =>
  Number(code) === PAYMENT_CANCELLED ||
  (typeof description === 'string' && /cancel/i.test(description));

/**
 * Opens Razorpay's in-app Checkout for an order created by the server.
 *
 * Resolves with the payment fields on success and with `null` when the customer
 * simply closed the sheet. Anything else rejects, so the paywall can show the
 * real reason (bad key, no network, refused card, …).
 */
export async function openNativeCheckout(
  order: CheckoutOrder,
  email: string | null,
): Promise<CheckoutPayment | null> {
  const title = order.plan === 'trace' ? 'Trace & Write' : `Class ${order.grade}`;

  try {
    const data = await RazorpayCheckout.open({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'kalquira',
      description: `${title} access — one year`,
      prefill: email ? { email } : {},
      notes:
        order.plan === 'trace'
          ? { plan: 'trace', item: 'trace' }
          : { plan: 'class', grade: String(order.grade) },
      theme: { color: '#7048E8' },
      modal: { confirm_close: true },
    });

    if (!data?.razorpay_payment_id) {
      throw new Error('Razorpay did not return a payment id. Please try again.');
    }

    return {
      orderId: data.razorpay_order_id ?? order.orderId,
      paymentId: data.razorpay_payment_id,
      signature: data.razorpay_signature ?? '',
    };
  } catch (error) {
    const failure = error as { code?: unknown; description?: unknown } | null;
    if (looksCancelled(failure?.code, failure?.description)) return null;

    const description =
      typeof failure?.description === 'string' && failure.description.trim()
        ? failure.description
        : null;
    throw new Error(description ?? 'The payment could not be completed.');
  }
}
