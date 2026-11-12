import type { Grade } from '@/theme';

/**
 * The order the server clamps to one account and one block (one class or the
 * Trace & Write pack).
 * `keyId` is the publishable Razorpay key, handed out with the order so no key
 * is compiled into the app; the secret never leaves `server/`.
 */
export type CheckoutPlan = 'class' | 'trace';

export type CheckoutOrder = {
  orderId: string;
  /** Amount in paise, straight from Razorpay. */
  amount: number;
  currency: string;
  keyId: string;
  plan: CheckoutPlan;
  /** Set for a class purchase. */
  grade?: Grade;
  /** Set for the Trace & Write pack. */
  item?: 'trace';
  /** Hosted checkout page, used by the web build only. */
  checkoutUrl: string;
};

/** The fields Razorpay Checkout returns for a successful payment. */
export type CheckoutPayment = {
  orderId: string;
  paymentId: string;
  signature: string;
};
