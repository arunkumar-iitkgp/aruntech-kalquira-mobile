import type { RazorpayBilling } from './catalog';

/**
 * The web build has no Razorpay native checkout and is not a shipping target,
 * so it hides the UPI/card option. Purchases stay on Google Play on Android.
 */
export const razorpayConfigured = false;

const unavailable: RazorpayBilling = {
  available: false,
  busy: false,
  verifying: false,
  priceFor: () => null,
  buy: async () => {
    throw new Error(
      'Card and UPI payments open on the Android app. Install kalquira on your phone to unlock a plan.',
    );
  },
  cancel: () => {},
};

export function useRazorpay(): RazorpayBilling {
  return unavailable;
}
