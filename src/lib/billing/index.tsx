import {
  ErrorCode,
  finishTransaction,
  getAvailablePurchases,
  getUserFriendlyErrorMessage,
  useIAP,
  type Purchase,
} from 'expo-iap';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { paymentServerUrl } from '@/config/firebase';
import { useAuth } from '@/lib/auth';
import { useEntitlement } from '@/lib/entitlement';
import { fetchWithTimeout } from '@/lib/network';
import {
  BillingContext,
  KNOWN_PRODUCT_IDS,
  ONE_TIME_PRODUCT_IDS,
  PLAY_BASE_PLAN_ID,
  PLAY_LIFETIME_ID,
  productById,
  productFor,
  SUBSCRIPTION_PRODUCT_IDS,
  tierById,
  type BillingContextValue,
  type PurchaseOutcome,
  type RestoreOutcome,
  type SingleClassId,
  type TierId,
} from './catalog';

export { TIERS, tierById, useBilling } from './catalog';
export type {
  BillingContextValue,
  PlanId,
  PurchaseOutcome,
  RestoreOutcome,
  Tier,
  TierId,
  TierKind,
} from './catalog';

const KNOWN_PRODUCTS = new Set<string>(KNOWN_PRODUCT_IDS);

/** How long Play may stay silent before the button is released again. */
const PURCHASE_TIMEOUT_MS = 3 * 60 * 1000;

class BillingError extends Error {}

/**
 * Asks the payment server to check the purchase token with Google Play and
 * write the Firestore entitlement. The server acknowledges the purchase too, so
 * a purchase that never reaches the app is not refunded.
 *
 * `grade` binds a single-class plan to the class the parent picked (`'nursery'`
 * for the Nursery plan). Each class has its own Play product, so the server can
 * also read the class back from the SKU; on a restore it falls back to what it
 * already holds for this token.
 */
async function verifyPurchase(
  idToken: string,
  productId: string,
  purchaseToken: string,
  grade?: SingleClassId,
  basePlanId?: string | null,
): Promise<void> {
  if (!paymentServerUrl) {
    throw new BillingError(
      'Google Play purchases are not connected yet. Please try again once setup is finished.',
    );
  }

  const response = await fetchWithTimeout(
    `${paymentServerUrl}/api/play/verify`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        productId,
        purchaseToken,
        ...(grade ? { grade } : {}),
        ...(basePlanId ? { basePlanId } : {}),
      }),
    },
    { endpoint: '/api/play/verify', method: 'POST', screen: 'paywall' },
  );

  const detail = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    throw new BillingError(
      detail?.error ?? `Google Play could not confirm this purchase (${response.status}).`,
    );
  }
}

const ours = (purchase: Purchase) =>
  purchase.purchaseState === 'purchased' &&
  Boolean(purchase.purchaseToken) &&
  KNOWN_PRODUCTS.has(purchase.productId);

/**
 * Chooses the billing implementation. In child-safe mode Play Billing is never
 * connected: no product query runs and no account identifier is passed to Play.
 */
export function BillingProvider({
  children,
  childMode = false,
}: {
  children: ReactNode;
  childMode?: boolean;
}) {
  if (childMode) return <ChildModeBillingProvider>{children}</ChildModeBillingProvider>;
  return <PlayBillingProvider>{children}</PlayBillingProvider>;
}

/** Child-safe mode: the store is closed, so nothing initialises or is bought. */
function ChildModeBillingProvider({ children }: { children: ReactNode }) {
  const value = useMemo<BillingContextValue>(
    () => ({
      available: false,
      connected: false,
      prices: {},
      classPrices: {},
      nurseryPrice: null,
      loadingPrices: false,
      busyTier: null,
      restoring: false,
      error: null,
      clearError: () => {},
      priceFor: () => null,
      buy: async () => {
        throw new BillingError('Purchases are made by a parent or guardian.');
      },
      restore: async () => 'unavailable',
    }),
    [],
  );

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}

function PlayBillingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { refresh } = useEntitlement();
  const userRef = useRef(user);
  const refreshRef = useRef(refresh);

  // Play callbacks arrive after render, so keep the latest values in refs.
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const [error, setError] = useState<string | null>(null);
  const [busyTier, setBusyTier] = useState<TierId | null>(null);
  const [restoring, setRestoring] = useState(false);
  /** Play requires the offer token, not just the product ID, to open the sheet. */
  const offersRef = useRef<Record<string, string>>({});

  const pendingRef = useRef<{
    resolve: (outcome: PurchaseOutcome) => void;
    grade?: SingleClassId;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  const finishPending = useCallback((outcome: PurchaseOutcome) => {
    const pending = pendingRef.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingRef.current = null;
    pending.resolve(outcome);
  }, []);

  /**
   * Verifies one purchase with the server, then acknowledges it with Play.
   * Order matters: Play keeps the money refundable until acknowledge, so the
   * entitlement is written first and the transaction is finished last.
   */
  const settlePurchase = useCallback(
    async (purchase: Purchase, grade?: SingleClassId): Promise<'granted' | 'pending'> => {
      if (purchase.purchaseState === 'pending') return 'pending';
      if (!ours(purchase)) throw new BillingError('That purchase is not one of our plans.');

      const current = userRef.current;
      if (!current) throw new BillingError('Please sign in again to finish this purchase.');
      if (!purchase.purchaseToken) throw new BillingError('Google Play did not return a receipt.');

      const idToken = await current.getIdToken();
      const basePlanId =
        purchase.productId === PLAY_BASE_PLAN_ID ? purchase.currentPlanId : null;
      await verifyPurchase(
        idToken,
        purchase.productId,
        purchase.purchaseToken,
        grade,
        basePlanId,
      );
      await finishTransaction({ purchase, isConsumable: false }).catch(() => {
        // The server acknowledged it already; a second acknowledge is refused.
      });
      await refreshRef.current(true);
      return 'granted';
    },
    [],
  );

  const handlePurchase = useCallback(
    async (purchase: Purchase) => {
      if (!KNOWN_PRODUCTS.has(purchase.productId)) return;
      const grade = pendingRef.current?.grade;
      try {
        const result = await settlePurchase(purchase, grade);
        if (result === 'pending') {
          setError(
            'Google Play is waiting for the payment to clear. Your classes open as soon as it does.',
          );
          finishPending('pending');
          return;
        }
        finishPending('purchased');
      } catch (purchaseError) {
        setError(
          purchaseError instanceof Error && purchaseError.message
            ? purchaseError.message
            : 'The purchase went through but could not be unlocked yet. Tap “Restore purchase”.',
        );
        finishPending('cancelled');
      }
    },
    [finishPending, settlePurchase],
  );

  const iap = useIAP({
    onPurchaseSuccess: (purchase) => {
      void handlePurchase(purchase);
    },
    onPurchaseError: (failure) => {
      if (failure.code === ErrorCode.UserCancelled) {
        finishPending('cancelled');
        return;
      }
      const message = getUserFriendlyErrorMessage(failure);
      setError(
        failure.code === ErrorCode.ItemUnavailable
          ? 'This plan is not available in the Play Store yet. Please try again later.'
          : message || 'Google Play could not complete the purchase.',
      );
      finishPending('cancelled');
    },
  });

  const { connected, fetchProducts, products, subscriptions, requestPurchase } = iap;
  const fetchedRef = useRef(false);

  // Load the live prices once Play is connected. A price edit in Play Console
  // therefore shows up here without a new build. Subscriptions and one-time
  // products are separate queries: Play refuses to mix the two types.
  useEffect(() => {
    if (!connected) {
      fetchedRef.current = false;
      return;
    }
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void Promise.all([
      fetchProducts({ skus: SUBSCRIPTION_PRODUCT_IDS, type: 'subs' }),
      fetchProducts({ skus: ONE_TIME_PRODUCT_IDS, type: 'in-app' }),
    ]).catch(() => {
      // A SKU Play does not know is simply absent; the UI falls back.
    });
  }, [connected, fetchProducts]);

  // Keep the offer tokens. Play requires the token — not just the product ID —
  // when launching the purchase sheet for a subscription.
  useEffect(() => {
    const tokens: Record<string, string> = {};
    for (const subscription of subscriptions) {
      const token = subscription.subscriptionOffers?.find(
        (offer) => offer.offerTokenAndroid,
      )?.offerTokenAndroid;
      if (token) tokens[subscription.id] = token;
    }
    offersRef.current = tokens;
  }, [subscriptions]);

  // Recover purchases Play still holds (app killed mid-purchase, or the same
  // account on a new phone). Silent: it only confirms what was already paid for.
  // Keyed by uid, not by the User object: Firebase replaces that object on
  // every token refresh, and re-verifying every purchase each time hammered
  // both Play and the payment server.
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!connected || !uid) return;
    let alive = true;

    const sync = async () => {
      const available = await getAvailablePurchases().catch(() => [] as Purchase[]);
      if (!alive) return;
      const owned = available.filter(ours);
      if (owned.length === 0) return;

      const current = userRef.current;
      if (!current) return;
      const idToken = await current.getIdToken().catch(() => null);
      if (!idToken) return;
      let changed = false;
      for (const purchase of owned) {
        try {
          const basePlanId =
            purchase.productId === PLAY_BASE_PLAN_ID ? purchase.currentPlanId : null;
          await verifyPurchase(
            idToken,
            purchase.productId,
            purchase.purchaseToken!,
            undefined,
            basePlanId,
          );
          await finishTransaction({ purchase, isConsumable: false }).catch(() => {});
          changed = true;
        } catch {
          // Leave it unfinished; Play retries and the parent can restore later.
        }
      }
      if (changed && alive) await refreshRef.current(true);
    };

    void sync();
    return () => {
      alive = false;
    };
  }, [connected, uid]);

  useEffect(
    () => () => {
      const pending = pendingRef.current;
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRef.current = null;
    },
    [],
  );

  // Classes 1–5 and Nursery are separate products, so each has its own price.
  const { prices, classPrices } = useMemo(() => {
    const live: Partial<Record<TierId, string>> = {};
    const perClass: Partial<Record<SingleClassId, string>> = {};

    for (const subscription of subscriptions) {
      if (subscription.id === PLAY_BASE_PLAN_ID) continue;
      const product = productById(subscription.id);
      if (!product) continue;
      const price =
        subscription.subscriptionOffers?.find((offer) => offer.displayPrice)?.displayPrice ??
        null;
      if (!price) continue;
      if (product.grade !== null) perClass[product.grade] = price;
      else live[product.plan] = price;
    }

    for (const product of products) {
      if (product.id === PLAY_LIFETIME_ID) live.lifetime = product.displayPrice;
    }

    // A single-class card shows the Class 1 price until a class is picked.
    if (!live.single_annual) {
      live.single_annual =
        perClass[1] ?? perClass[2] ?? perClass[3] ?? perClass[4] ?? perClass[5] ?? perClass.nursery;
    }

    return { prices: live, classPrices: perClass };
  }, [products, subscriptions]);

  const nurseryPrice = classPrices.nursery ?? null;

  const priceFor = useCallback(
    (tierId: TierId, grade?: SingleClassId) =>
      (tierId === 'single_annual' && grade ? classPrices[grade] : null) ??
      prices[tierId] ??
      null,
    [classPrices, prices],
  );

  const buy = useCallback(
    async (tierId: TierId, options: { grade?: SingleClassId } = {}): Promise<PurchaseOutcome> => {
      setError(null);
      const tier = tierById(tierId);
      if (!tier) throw new BillingError('Unknown plan.');

      const product = productFor(tierId, options.grade);
      if (!product) throw new BillingError('Choose the class this plan should open.');

      const current = userRef.current;
      if (!current) throw new BillingError('Please sign in again to buy.');
      if (!connected) {
        throw new BillingError(
          'Google Play is not ready yet. Check your connection and try again.',
        );
      }
      if (pendingRef.current) throw new BillingError('A purchase is already in progress.');

      setBusyTier(tierId);
      try {
        return await new Promise<PurchaseOutcome>((resolve) => {
          const timer = setTimeout(() => {
            setError('Google Play did not answer. If money left your account, tap “Restore purchase”.');
            finishPending('cancelled');
          }, PURCHASE_TIMEOUT_MS);
          pendingRef.current = { resolve, grade: options.grade, timer };

          const account = {
            obfuscatedAccountId: current.uid,
            ...(options.grade ? { obfuscatedProfileId: String(options.grade) } : {}),
          };

          const fail = (requestError: unknown) => {
            setError(
              requestError instanceof Error && requestError.message
                ? requestError.message
                : 'Could not open Google Play. Please try again.',
            );
            finishPending('cancelled');
          };

          // Lifetime is a one-time product: Play reads it from the in-app
          // namespace, never from subscriptions.
          if (product.type === 'in-app') {
            void requestPurchase({
              request: {
                apple: { sku: product.productId },
                google: { skus: [product.productId], ...account },
              },
              type: 'in-app',
            }).catch(fail);
            return;
          }

          // Subscriptions need the offer token that belongs to the product.
          const offerToken = offersRef.current[product.productId];
          if (!offerToken) {
            setError(
              'This subscription is not available in the Play Store yet. Please try again later.',
            );
            finishPending('cancelled');
            return;
          }

          void requestPurchase({
            request: {
              apple: { sku: product.productId },
              google: {
                skus: [product.productId],
                ...account,
                subscriptionOffers: [{ sku: product.productId, offerToken }],
              },
            },
            type: 'subs',
          }).catch(fail);
        });
      } finally {
        setBusyTier(null);
      }
    },
    [connected, finishPending, requestPurchase],
  );

  const restore = useCallback(async (): Promise<RestoreOutcome> => {
    setError(null);
    const current = userRef.current;
    if (!current) throw new BillingError('Please sign in again to restore.');
    if (!connected) return 'unavailable';

    setRestoring(true);
    try {
      const available = await getAvailablePurchases().catch(() => [] as Purchase[]);
      const owned = available.filter(ours);
      if (owned.length === 0) return 'none';

      const idToken = await current.getIdToken();
      let restored = false;
      for (const purchase of owned) {
        try {
          const basePlanId =
            purchase.productId === PLAY_BASE_PLAN_ID ? purchase.currentPlanId : null;
          await verifyPurchase(
            idToken,
            purchase.productId,
            purchase.purchaseToken!,
            undefined,
            basePlanId,
          );
          await finishTransaction({ purchase, isConsumable: false }).catch(() => {});
          restored = true;
        } catch (restoreError) {
          setError(
            restoreError instanceof Error && restoreError.message
              ? restoreError.message
              : 'Could not restore your purchases. Use the same Google account that paid.',
          );
        }
      }
      if (restored) await refreshRef.current(true);
      return restored ? 'restored' : 'none';
    } finally {
      setRestoring(false);
    }
  }, [connected]);

  const loadingPrices = connected && subscriptions.length === 0 && products.length === 0;

  const value = useMemo<BillingContextValue>(
    () => ({
      available: true,
      connected,
      prices,
      classPrices,
      nurseryPrice,
      loadingPrices,
      busyTier,
      restoring,
      error,
      clearError: () => setError(null),
      priceFor,
      buy,
      restore,
    }),
    [
      busyTier,
      buy,
      classPrices,
      connected,
      error,
      loadingPrices,
      nurseryPrice,
      priceFor,
      prices,
      restore,
      restoring,
    ],
  );

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}
