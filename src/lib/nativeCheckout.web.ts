import type { CheckoutOrder, CheckoutPayment } from '@/lib/checkoutTypes';

/**
 * The web build has no Razorpay React Native SDK, so it never reaches this:
 * `startCheckout` opens the server's hosted checkout page in Chrome instead.
 */
export async function openNativeCheckout(
  _order: CheckoutOrder,
  _email: string | null,
): Promise<CheckoutPayment | null> {
  throw new Error('In-app checkout is only available in the Android and iOS app.');
}
