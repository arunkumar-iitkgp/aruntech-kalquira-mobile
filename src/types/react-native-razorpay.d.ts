/**
 * Minimal typings for react-native-razorpay 3.x, which ships its TurboModule
 * spec but no package `types` entry. Covers exactly what this app calls.
 */
declare module 'react-native-razorpay' {
  export type RazorpayCheckoutOptions = {
    key: string;
    /** Amount in the smallest currency unit (paise for INR). */
    amount: number | string;
    currency?: string;
    name?: string;
    description?: string;
    image?: string;
    order_id?: string;
    prefill?: {
      name?: string;
      email?: string;
      contact?: string;
    };
    notes?: Record<string, string>;
    theme?: {
      color?: string;
      hide_topbar?: boolean;
    };
    modal?: {
      backdropclose?: boolean;
      escape?: boolean;
      handleback?: boolean;
      confirm_close?: boolean;
      animation?: boolean;
    };
    [key: string]: unknown;
  };

  export type RazorpayPaymentSuccess = {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
    [key: string]: unknown;
  };

  export type RazorpayPaymentError = {
    code?: number;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
      [key: string]: unknown;
    };
  };

  const RazorpayCheckout: {
    open(options: RazorpayCheckoutOptions): Promise<RazorpayPaymentSuccess>;
  };

  export default RazorpayCheckout;
}
