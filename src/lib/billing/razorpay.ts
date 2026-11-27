import RazorpayCheckout from 'react-native-razorpay';
import { useCallback, useEffect, useRef, useState } from 'react';
import { paymentServerUrl } from '@/config/firebase';
import { useAuth } from '@/lib/auth';
import { useEntitlement } from '@/lib/entitlement';
import {
  fetchWithTimeout,
  isRequestCancelled,
  requestErrorMessage,
} from '@/lib/network';
import type {
  PurchaseOutcome,
  RazorpayBilling,
  SingleClassId,
  TierId,
} from './catalog';

/**
 * Razorpay Standard Checkout for UPI, cards and netbanking, next to Google Play
 * Billing (which is unchanged in `./index.tsx`).
 *
 * Only the public Key ID is in the app, and it comes from the build
 * environment — never a hardcoded `rzp_live_…`. The Key Secret stays on the
 * Cloudflare Worker, which creates the order (amount in paise, INR, the
 * signed-in uid), verifies `order_id|payment_id` with HMAC-SHA256, and writes
 * the Firestore entitlement. Nothing is unlocked from the checkout callback
 * alone: the app waits for the server's verification before refreshing the plan.
 */
const keyId = (process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID ?? '').trim();

/** Razorpay needs the public key and the payment server; without both it is hidden. */
export const razorpayConfigured = Boolean(keyId && paymentServerUrl);

const MERCHANT_NAME = 'kalquira';
const THEME_COLOR = '#1B2A4A';
/** Razorpay cannot open without an Activity; never leave the button stuck. */
const CHECKOUT_TIMEOUT_MS = 5 * 60 * 1000;

type PriceRow = {
  plan: TierId;
  grade: SingleClassId | null;
  amount: number;
  days: number | null;
  description: string;
};

type Catalog = { currency: string; enabled?: boolean; plans: PriceRow[] };

type Order = {
  orderId: string;
  amount: number;
  currency: string;
  description?: string;
  error?: string;
};

type CheckoutReceipt = {
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
};

class RazorpayError extends Error {}

const readJson = async (response: Response): Promise<Record<string, unknown> | null> =>
  (await response.json().catch(() => null)) as Record<string, unknown> | null;

const errorMessage = (body: unknown, status: number) => {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === 'string' && error
    ? error
    : `The payment server could not confirm this yet (${status}).`;
};

/** Paise on the wire, rupees for the parent. */
const formatPrice = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Razorpay reports a dismissed sheet as code 2; wording varies by SDK version. */
const isCancellation = (error: unknown) => {
  const failure = error as { code?: number; description?: string } | null;
  if (!failure) return false;
  return failure.code === 2 || /cancel/i.test(failure.description ?? '');
};

const describeCheckoutError = (error: unknown) => {
  const failure = error as { description?: string; reason?: string } | null;
  const description = failure?.description?.trim() || failure?.reason?.trim();
  return description
    ? `Razorpay could not complete the payment: ${description}`
    : 'Razorpay could not complete the payment. Nothing was charged.';
};

/** Resolves the checkout promise or rejects instead of hanging forever. */
const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new RazorpayError('Razorpay did not open. Please try again.')),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

export function useRazorpay(): RazorpayBilling {
  const { user } = useAuth();
  const { refresh } = useEntitlement();
  const uid = user?.uid ?? null;
  // Checkout and verification settle after render: always use the latest auth
  // token and entitlement refresher, not the ones captured at press time.
  const userRef = useRef(user);
  const refreshRef = useRef(refresh);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  // The Worker reports whether its own Razorpay keys are set. Until the
  // catalogue answers, the build's public key decides; a "no" hides the card.
  const [serverEnabled, setServerEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  /** The in-flight order/verification, aborted by the paywall's Cancel button. */
  const activeRef = useRef<AbortController | null>(null);
  const [verifying, setVerifying] = useState(false);
  /** A ref, because two taps can land before the native sheet covers the app. */
  const busyRef = useRef(false);

  // Prices are decided by the Worker (paise), so a price change needs no build.
  // Keyed by uid: Firebase replaces the User object on every token refresh.
  useEffect(() => {
    if (!razorpayConfigured || !uid) return;
    let alive = true;

    void (async () => {
      try {
        const current = userRef.current;
        if (!current) return;
        const idToken = await current.getIdToken();
        const response = await fetchWithTimeout(
          `${paymentServerUrl}/api/payments/razorpay/catalog`,
          { headers: { Authorization: `Bearer ${idToken}` } },
          { endpoint: '/api/payments/razorpay/catalog', method: 'GET', screen: 'paywall' },
        );
        if (!response.ok) return;
        const body = (await readJson(response)) as Catalog | null;
        if (alive && Array.isArray(body?.plans)) {
          setCatalog(body);
          setServerEnabled(body.enabled !== false);
        }
      } catch {
        // Prices stay blank; Google Play cards still work and checkout can
        // still be started, because the order carries the amount.
      }
    })();

    return () => {
      alive = false;
    };
  }, [uid]);

  const priceFor = useCallback(
    (tierId: TierId, grade?: SingleClassId) => {
      if (!catalog) return null;
      if (tierId === 'single_annual' && !grade) return null;
      const row = catalog.plans.find(
        (entry) =>
          entry.plan === tierId &&
          (tierId !== 'single_annual' || entry.grade === grade),
      );
      return row ? formatPrice(row.amount) : null;
    },
    [catalog],
  );

  /**
   * Create the order, open Razorpay, then let the Worker verify the receipt.
   * `buy` holds the busy flag around all three so a second tap cannot start a
   * second payment.
   */
  const startCheckout = useCallback(
    async (
      current: NonNullable<typeof userRef.current>,
      tierId: TierId,
      grade?: SingleClassId,
      signal?: AbortSignal,
    ): Promise<PurchaseOutcome> => {
      // 1. The server creates the order: amount, currency and uid/plan notes are
      //    decided there, never by the phone.
      const idToken = await current.getIdToken();
      const orderResponse = await fetchWithTimeout(
        `${paymentServerUrl}/api/payments/razorpay/order`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ plan: tierId, ...(grade ? { grade } : {}) }),
        },
        { endpoint: '/api/payments/razorpay/order', method: 'POST', screen: 'paywall', signal },
      );
      const order = (await readJson(orderResponse)) as Order | null;
      if (!orderResponse.ok || !order?.orderId || !order.amount) {
        throw new RazorpayError(
          typeof order?.error === 'string'
            ? order.error
            : 'Could not start the Razorpay payment. Please try again.',
        );
      }

      // 2. Open Razorpay's sheet with the server's amount in paise.
      let payment: CheckoutReceipt;
      try {
        payment = await withTimeout(
          RazorpayCheckout.open({
            key: keyId,
            amount: order.amount,
            currency: order.currency || 'INR',
            name: MERCHANT_NAME,
            description: order.description,
            order_id: order.orderId,
            prefill: {
              ...(current.email ? { email: current.email } : {}),
              ...(current.displayName ? { name: current.displayName } : {}),
            },
            notes: {
              uid: current.uid,
              plan: tierId,
              ...(grade ? { grade: String(grade) } : {}),
              ...(current.email ? { email: current.email } : {}),
            },
            theme: { color: THEME_COLOR },
            modal: { backdropclose: false, escape: false, confirm_close: true },
          }),
          CHECKOUT_TIMEOUT_MS,
        );
      } catch (checkoutError) {
        if (isCancellation(checkoutError)) return 'cancelled';
        throw new RazorpayError(describeCheckoutError(checkoutError));
      }

      // The parent pressed Cancel while the sheet was open. The sheet may still
      // resolve later; the aborted signal stops verification and no grant is
      // written from this attempt.
      if (signal?.aborted) return 'cancelled';

      const paymentId = payment?.razorpay_payment_id;
      const orderId = payment?.razorpay_order_id || order.orderId;
      const signature = payment?.razorpay_signature;
      if (!paymentId || !signature) {
        throw new RazorpayError(
          'Razorpay did not return a complete receipt. If money left your account, it unlocks shortly — contact support if it does not.',
        );
      }

      // 3. Verify with the Worker before anything is unlocked, then refresh the
      //    entitlement (Firestore also pushes the change live).
      setVerifying(true);
      const verifyToken = await current.getIdToken();
      const verifyResponse = await fetchWithTimeout(
        `${paymentServerUrl}/api/payments/razorpay/verify`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${verifyToken}`,
          },
          body: JSON.stringify({
            razorpay_order_id: orderId,
            razorpay_payment_id: paymentId,
            razorpay_signature: signature,
          }),
        },
        { endpoint: '/api/payments/razorpay/verify', method: 'POST', screen: 'paywall', signal },
      );
      if (!verifyResponse.ok) {
        const body = await readJson(verifyResponse);
        throw new RazorpayError(errorMessage(body, verifyResponse.status));
      }
      await refreshRef.current(true);
      return 'purchased';
    },
    [],
  );

  const buy = useCallback(
    async (
      tierId: TierId,
      options: { grade?: SingleClassId } = {},
    ): Promise<PurchaseOutcome> => {
      if (!razorpayConfigured) {
        throw new RazorpayError('Card and UPI payments are not set up in this build.');
      }
      if (tierId === 'single_annual' && !options.grade) {
        throw new RazorpayError('Choose the class this plan should open.');
      }
      if (busyRef.current) throw new RazorpayError('A payment is already in progress.');
      const current = userRef.current;
      if (!current) throw new RazorpayError('Please sign in again to pay.');

      const controller = new AbortController();
      activeRef.current = controller;
      busyRef.current = true;
      setBusy(true);
      try {
        return await startCheckout(current, tierId, options.grade, controller.signal);
      } catch (paymentError) {
        if (isRequestCancelled(paymentError)) return 'cancelled';
        if (paymentError instanceof RazorpayError) throw paymentError;
        throw new RazorpayError(
          requestErrorMessage(paymentError, 'Could not complete the Razorpay payment.'),
        );
      } finally {
        if (activeRef.current === controller) activeRef.current = null;
        busyRef.current = false;
        setBusy(false);
        setVerifying(false);
      }
    },
    [startCheckout],
  );

  /** Stops order creation/verification and releases the busy UI immediately. */
  const cancel = useCallback(() => {
    activeRef.current?.abort();
    activeRef.current = null;
    busyRef.current = false;
    setBusy(false);
    setVerifying(false);
  }, []);

  return {
    available: razorpayConfigured && serverEnabled !== false,
    busy,
    verifying,
    priceFor,
    buy,
    cancel,
  };
}
