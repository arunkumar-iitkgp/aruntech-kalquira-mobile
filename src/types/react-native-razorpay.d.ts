/**
 * `react-native-razorpay` ships its source but no type declarations, so the
 * handful of members this app uses are declared here. The shipped types in
 * `node_modules/react-native-razorpay/src/types.ts` are the reference.
 */
declare module 'react-native-razorpay' {
  export type RazorpayOptions = {
    key: string;
    amount: number | string;
    currency: string;
    name: string;
    description?: string;
    image?: string;
    order_id?: string;
    prefill?: { name?: string; email?: string; contact?: string };
    notes?: Record<string, string>;
    theme?: { color?: string };
    modal?: {
      backdropclose?: boolean;
      confirm_close?: boolean;
      ondismiss?: () => void;
    };
    [key: string]: unknown;
  };

  export type RazorpaySuccess = {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  };

  export type RazorpayFailure = {
    code?: number | string;
    description?: string;
  };

  const RazorpayCheckout: {
    open(options: RazorpayOptions): Promise<RazorpaySuccess>;
    onExternalWalletSelection(callback: (data: { external_wallet: string }) => void): void;
  };

  export default RazorpayCheckout;
}
