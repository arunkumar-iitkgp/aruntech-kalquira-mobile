import { createContext, useContext } from 'react';
import type { Grade } from '@/theme';

/**
 * Google Play product IDs. These strings are permanent: a product the Play
 * Console knows by another ID can never be bought by this build, and an ID
 * cannot be renamed once it is live. Create exactly these four one-time
 * products in Play Console → Monetize → Products → In-app products.
 *
 *   kalquira_tier_1   one class, one year
 *   kalquira_nursery  Nursery Trace & Write, one year
 *   kalquira_tier_2   all 5 classes + Nursery, one year  (Family Pass)
 *   kalquira_tier_3   all 5 classes + Nursery, lifetime
 *
 * Prices live in the Play Console, not in this file: the UI shows
 * `product.displayPrice` from Play, so a price change needs no new build.
 */
export type TierId =
  | 'kalquira_tier_1'
  | 'kalquira_nursery'
  | 'kalquira_tier_2'
  | 'kalquira_tier_3';

export type TierKind = 'single' | 'nursery' | 'family' | 'lifetime';

export type Tier = {
  id: TierId;
  kind: TierKind;
  title: string;
  subtitle: string;
  badge?: string;
  /** What this plan opens, in parent-readable words. */
  includes: string[];
};

/** What one individually sold plan opens: Nursery, or one numbered class. */
export type IndividualTarget = Grade | 'nursery';

export const NURSERY_TARGET = 'nursery' as const;

/** Nursery is its own product; every numbered class shares the single-class one. */
export const tierIdForTarget = (target: IndividualTarget): TierId =>
  target === NURSERY_TARGET ? 'kalquira_nursery' : 'kalquira_tier_1';

const familyPass: Tier = {
  id: 'kalquira_tier_2',
  kind: 'family',
  title: 'Family Pass',
  subtitle: 'All 5 classes + Nursery · up to 3 children',
  badge: 'BEST VALUE',
  includes: [
    'Every game and test paper in Classes 1–5',
    'Nursery Trace & Write',
    '3 children with separate progress',
    'Works offline, no ads',
  ],
};

const singleClass: Tier = {
  id: 'kalquira_tier_1',
  kind: 'single',
  title: 'Single class',
  subtitle: 'One class of your choice · 1 child',
  includes: ['Every game and test paper in one class', 'Cloud test papers included'],
};

const lifetime: Tier = {
  id: 'kalquira_tier_3',
  kind: 'lifetime',
  title: 'Lifetime',
  subtitle: 'All 5 classes + Nursery · pay once',
  includes: [
    'Everything in the Family Pass',
    'One payment, no renewals ever',
    'All future activities included',
  ],
};

/** Sold on its own from the individual-plan picker, next to Classes 1–5. */
export const nurseryPlan: Tier = {
  id: 'kalquira_nursery',
  kind: 'nursery',
  title: 'Nursery',
  subtitle: 'Trace & Write · 1 child',
  includes: [
    'Every capital letter, small letter and number',
    'A–C, a–c and 1–3 stay free',
    'One year, no renewal',
  ],
};

/**
 * The plans shown as cards, in display order: the Family Pass is the anchor,
 * so it comes first. Nursery sits next to the single class plan, and is also
 * offered as a chip in that plan's chooser alongside Classes 1–5.
 */
export const PLANS: Tier[] = [familyPass, singleClass, nurseryPlan, lifetime];

/** Every purchasable tier, used to load live prices and resolve a product ID. */
export const TIERS: Tier[] = [...PLANS];

export const tierById = (id: string): Tier | null =>
  TIERS.find((tier) => tier.id === id) ?? null;

export type PurchaseOutcome = 'purchased' | 'cancelled' | 'pending';

export type RestoreOutcome = 'restored' | 'none' | 'unavailable';

export type BillingContextValue = {
  /** True when this build can talk to a store (false in the web build). */
  available: boolean;
  connected: boolean;
  /** Live localized prices from Play, keyed by product ID. */
  prices: Partial<Record<TierId, string>>;
  loadingPrices: boolean;
  /** The tier whose Play sheet is open, or null. */
  busyTier: TierId | null;
  restoring: boolean;
  error: string | null;
  clearError: () => void;
  priceFor: (tierId: TierId) => string | null;
  /** Starts a Play purchase. `grade` is required for the single-class tier. */
  buy: (tierId: TierId, options?: { grade?: Grade }) => Promise<PurchaseOutcome>;
  /** Re-verifies every purchase this Play account owns. */
  restore: () => Promise<RestoreOutcome>;
};

export const BillingContext = createContext<BillingContextValue | null>(null);

export function useBilling(): BillingContextValue {
  const value = useContext(BillingContext);
  if (!value) throw new Error('useBilling must be used inside BillingProvider');
  return value;
}
