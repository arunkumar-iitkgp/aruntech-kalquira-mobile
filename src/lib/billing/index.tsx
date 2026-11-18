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
import {
  BillingContext,
  LEGACY_PRODUCT_IDS,
  PLAY_LIFETIME_ID,
  PLAY_NURSERY_ID,
  PLAY_SUBSCRIPTION_ID,
  tierById,
  type BillingContextValue,
  type PaidPlanId,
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

const KNOWN_PRODUCTS = new Set<string>([
  PLAY_SUBSCRIPTION_ID,
  PLAY_NURSERY_ID,
  PLAY_LIFETIME_ID,
  ...LEGACY_PRODUCT_IDS,
]);

/** How long Play may stay silent before the button is released again. */
const PURCHASE_TIMEOUT_MS = 3 * 60 * 1000;

class BillingError extends Error {}

type Offer = { offerToken: string; basePlanId: PaidPlanId };

/**
 * Asks the payment server to check the purchase token with Google Play and
 * write the Firestore entitlement. The server acknowledges the purchase too, so
 * a purchase that never reaches the app is not refunded.
 *
 * `grade` binds a single-class plan to the class the parent picked (`'nursery'`
 * for the Nursery plan). On a restore it can be omitted: the server reads the
 * class back from Play's obfuscatedProfileId, or returns what it already holds
 * for this token.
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

  const response = await fetch(`${paymentServerUrl}/api/play/verify`, {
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
  });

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

export function BillingProvider({ children }: { children: ReactNode }) {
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
  const offersRef = useRef<Partial<Record<PaidPlanId, Offer>>>({});
  const nurseryOfferRef = useRef<string | null>(null);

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
        purchase.productId === PLAY_SUBSCRIPTION_ID ? purchase.currentPlanId : null;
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
  // therefore shows up here without a new build. Subscription base plans, the
  // Nursery subscription and the lifetime product are separate product queries.
  useEffect(() => {
    if (!connected) {
      fetchedRef.current = false;
      return;
    }
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void Promise.all([
      fetchProducts({ skus: [PLAY_SUBSCRIPTION_ID], type: 'subs' }),
      fetchProducts({ skus: [PLAY_NURSERY_ID], type: 'subs' }),
      fetchProducts({ skus: [PLAY_LIFETIME_ID], type: 'in-app' }),
    ]).catch(() => {
      // Unknown SKUs are simply absent; the UI falls back.
    });
  }, [connected, fetchProducts]);

  // Keep the offer tokens for the two base plans. Play requires the token — not
  // just the base plan ID — when launching the purchase sheet for a subscription.
  useEffect(() => {
    const next: Partial<Record<PaidPlanId, Offer>> = {};
    for (const subscription of subscriptions) {
      if (subscription.id !== PLAY_SUBSCRIPTION_ID) continue;
      for (const offer of subscription.subscriptionOffers ?? []) {
        const base = offer.basePlanIdAndroid;
        if (base === 'single_annual' || base === 'family_annual') {
          const token = offer.offerTokenAndroid;
          if (token) next[base] = { offerToken: token, basePlanId: base };
        }
      }
    }
    offersRef.current = next;
  }, [subscriptions]);

  // The standalone Nursery subscription needs its own offer token too.
  useEffect(() => {
    const nursery = subscriptions.find((entry) => entry.id === PLAY_NURSERY_ID);
    nurseryOfferRef.current =
      nursery?.subscriptionOffers?.find((offer) => offer.offerTokenAndroid)?.offerTokenAndroid ??
      null;
  }, [subscriptions]);

  // Recover purchases Play still holds (app killed mid-purchase, or the same
  // account on a new phone). Silent: it only confirms what was already paid for.
  useEffect(() => {
    if (!connected || !user) return;
    let alive = true;

    const sync = async () => {
      const available = await getAvailablePurchases().catch(() => [] as Purchase[]);
      if (!alive) return;
      const owned = available.filter(ours);
      if (owned.length === 0) return;

      const idToken = await user.getIdToken().catch(() => null);
      if (!idToken) return;
      let changed = false;
      for (const purchase of owned) {
        try {
          const basePlanId =
            purchase.productId === PLAY_SUBSCRIPTION_ID ? purchase.currentPlanId : null;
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
  }, [connected, user]);

  useEffect(
    () => () => {
      const pending = pendingRef.current;
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRef.current = null;
    },
    [],
  );

  const prices = useMemo(() => {
    const live: Partial<Record<TierId, string>> = {};
    for (const subscription of subscriptions) {
      if (subscription.id !== PLAY_SUBSCRIPTION_ID) continue;
      for (const offer of subscription.subscriptionOffers ?? []) {
        const base = offer.basePlanIdAndroid;
        if (base === 'single_annual' || base === 'family_annual') {
          live[base] = offer.displayPrice;
        }
      }
    }
    for (const product of products) {
      if (product.id === PLAY_LIFETIME_ID) live.lifetime = product.displayPrice;
    }
    return live;
  }, [products, subscriptions]);

  const nurseryPrice =
    subscriptions
      .find((entry) => entry.id === PLAY_NURSERY_ID)
      ?.subscriptionOffers?.find((offer) => offer.displayPrice)?.displayPrice ?? null;

  const priceFor = useCallback((tierId: TierId) => prices[tierId] ?? null, [prices]);

  const buy = useCallback(
    async (tierId: TierId, options: { grade?: SingleClassId } = {}): Promise<PurchaseOutcome> => {
      setError(null);
      const tier = tierById(tierId);
      if (!tier) throw new BillingError('Unknown plan.');
      if (tier.kind === 'single' && !options.grade) {
        throw new BillingError('Choose the class this plan should unlock.');
      }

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

          // Nursery has its own subscription product. When Play has not published
          // it for this account yet, the annual single-class base plan (with the
          // `nursery` grade) still opens Nursery, so the buy button keeps working.
          if (tier.kind === 'single' && options.grade === 'nursery') {
            const nurseryOffer = nurseryOfferRef.current;
            if (nurseryOffer) {
              void requestPurchase({
                request: {
                  apple: { sku: PLAY_NURSERY_ID },
                  google: {
                    skus: [PLAY_NURSERY_ID],
                    ...account,
                    subscriptionOffers: [
                      { sku: PLAY_NURSERY_ID, offerToken: nurseryOffer },
                    ],
                  },
                },
                type: 'subs',
              }).catch((requestError: unknown) => {
                setError(
                  requestError instanceof Error && requestError.message
                    ? requestError.message
                    : 'Could not open Google Play. Please try again.',
                );
                finishPending('cancelled');
              });
              return;
            }
          }

          if (tierId === 'lifetime') {
            void requestPurchase({
              request: {
                apple: { sku: PLAY_LIFETIME_ID },
                google: { skus: [PLAY_LIFETIME_ID], ...account },
              },
              type: 'in-app',
            }).catch((requestError: unknown) => {
              setError(
                requestError instanceof Error && requestError.message
                  ? requestError.message
                  : 'Could not open Google Play. Please try again.',
              );
              finishPending('cancelled');
            });
            return;
          }

          const offer = offersRef.current[tierId];
          if (!offer?.offerToken) {
            setError(
              'This subscription is not available in the Play Store yet. Please try again later.',
            );
            finishPending('cancelled');
            return;
          }

          void requestPurchase({
            request: {
              apple: { sku: tierId },
              google: {
                skus: [PLAY_SUBSCRIPTION_ID],
                ...account,
                subscriptionOffers: [
                  { sku: PLAY_SUBSCRIPTION_ID, offerToken: offer.offerToken },
                ],
              },
            },
            type: 'subs',
          }).catch((requestError: unknown) => {
            setError(
              requestError instanceof Error && requestError.message
                ? requestError.message
                : 'Could not open Google Play. Please try again.',
            );
            finishPending('cancelled');
          });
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
            purchase.productId === PLAY_SUBSCRIPTION_ID ? purchase.currentPlanId : null;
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
    [busyTier, buy, connected, error, loadingPrices, nurseryPrice, priceFor, prices, restore, restoring],
  );

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}
