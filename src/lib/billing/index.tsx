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
import type { Grade } from '@/theme';
import {
  BillingContext,
  TIERS,
  tierById,
  type BillingContextValue,
  type PurchaseOutcome,
  type RestoreOutcome,
  type TierId,
} from './catalog';

export { TIERS, tierById, useBilling } from './catalog';
export type {
  BillingContextValue,
  PurchaseOutcome,
  RestoreOutcome,
  Tier,
  TierId,
  TierKind,
} from './catalog';

const PRODUCT_IDS = TIERS.map((tier) => tier.id);

/** How long Play may stay silent before the button is released again. */
const PURCHASE_TIMEOUT_MS = 3 * 60 * 1000;

class BillingError extends Error {}

/**
 * Asks the payment server to check the purchase token with Google Play and
 * write the entitlement as a signed Firebase claim. The server acknowledges the
 * purchase too, so a purchase that never reaches the app is not refunded.
 *
 * `grade` binds the single-class product to the class the parent picked. On a
 * restore it can be omitted: the server reads the class back from Play's
 * obfuscatedProfileId, or returns the claim it already holds for this token.
 */
async function verifyPurchase(
  idToken: string,
  productId: string,
  purchaseToken: string,
  grade?: Grade,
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
  tierById(purchase.productId) !== null;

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

  const pendingRef = useRef<{
    resolve: (outcome: PurchaseOutcome) => void;
    grade?: Grade;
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
    async (purchase: Purchase, grade?: Grade): Promise<'granted' | 'pending'> => {
      if (purchase.purchaseState === 'pending') return 'pending';
      if (!ours(purchase)) throw new BillingError('That purchase is not one of our plans.');

      const current = userRef.current;
      if (!current) throw new BillingError('Please sign in again to finish this purchase.');
      if (!purchase.purchaseToken) throw new BillingError('Google Play did not return a receipt.');

      const idToken = await current.getIdToken();
      await verifyPurchase(idToken, purchase.productId, purchase.purchaseToken, grade);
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
      if (tierById(purchase.productId) === null) return;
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

  const { connected, fetchProducts, products, requestPurchase } = iap;
  const fetchedRef = useRef(false);

  // Load the live prices once Play is connected. A price edit in Play Console
  // therefore shows up here without a new build.
  useEffect(() => {
    if (!connected) {
      fetchedRef.current = false;
      return;
    }
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void fetchProducts({ skus: PRODUCT_IDS, type: 'in-app' }).catch(() => {
      // Unknown SKUs are simply absent from `products`; the UI falls back.
    });
  }, [connected, fetchProducts]);

  // Recover purchases Play still holds (app killed mid-purchase, or the same
  // account on a new phone). Silent: it only confirms what was already paid for.
  useEffect(() => {
    if (!connected || !user) return;
    let alive = true;

    const sync = async () => {
      const available = await getAvailablePurchases().catch(() => []);
      if (!alive) return;
      const owned = available.filter(ours);
      if (owned.length === 0) return;

      const idToken = await user.getIdToken().catch(() => null);
      if (!idToken) return;
      let changed = false;
      for (const purchase of owned) {
        try {
          await verifyPurchase(idToken, purchase.productId, purchase.purchaseToken!, undefined);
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
    for (const product of products) {
      const tier = tierById(product.id);
      if (tier) live[tier.id] = product.displayPrice;
    }
    return live;
  }, [products]);

  const priceFor = useCallback((tierId: TierId) => prices[tierId] ?? null, [prices]);

  const buy = useCallback(
    async (tierId: TierId, options: { grade?: Grade } = {}): Promise<PurchaseOutcome> => {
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

          void requestPurchase({
            request: {
              apple: { sku: tierId },
              google: {
                skus: [tierId],
                // Bind the receipt to this signed-in account and, for the
                // single-class plan, to the class that was chosen.
                obfuscatedAccountId: current.uid,
                ...(options.grade ? { obfuscatedProfileId: String(options.grade) } : {}),
              },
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
          await verifyPurchase(idToken, purchase.productId, purchase.purchaseToken!, undefined);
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

  const value = useMemo<BillingContextValue>(
    () => ({
      available: true,
      connected,
      prices,
      loadingPrices: connected && products.length === 0,
      busyTier,
      restoring,
      error,
      clearError: () => setError(null),
      priceFor,
      buy,
      restore,
    }),
    [busyTier, buy, connected, error, priceFor, prices, products.length, restore, restoring],
  );

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}
