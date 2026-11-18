import { useMemo, type ReactNode } from 'react';
import {
  BillingContext,
  type BillingContextValue,
  type PurchaseOutcome,
  type RestoreOutcome,
  type SingleClassId,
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

/**
 * The web build has no Google Play Billing and no Play-installed app, so every
 * purchase entry point explains where to buy instead of opening a store sheet.
 * Prices stay unknown here; the app is a native Android release.
 */
export function BillingProvider({ children }: { children: ReactNode }) {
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
      buy: async (
        _tierId: TierId,
        _options?: { grade?: SingleClassId },
      ): Promise<PurchaseOutcome> => {
        throw new Error(
          'Purchases open in Google Play on the Android app. Install kalquira on your phone to unlock a plan.',
        );
      },
      restore: async (): Promise<RestoreOutcome> => 'unavailable',
    }),
    [],
  );

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
}
