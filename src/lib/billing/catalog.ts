import { createContext, useContext } from 'react';
import type { Grade } from '@/theme';

/**
 * The paid plans. Product IDs are permanent in Play Console:
 *
 *   kalquira_annual       one auto-renewing annual subscription
 *     ├─ single_annual    one class + 1 child profile
 *     └─ family_annual    all 5 classes + Nursery + 3 profiles   (anchor)
 *   kalquira_nursery_sub  one auto-renewing Nursery subscription
 *   lifetime              one one-time purchase, every class forever
 *
 * There is deliberately no monthly plan: ₹42/month invites churn and breaks the
 * "₹42 a month" framing of the annual pass. Prices live in Play Console; the UI
 * shows `displayPrice` from Google Play, so a price change needs no build.
 */
export const PLAY_SUBSCRIPTION_ID = 'kalquira_annual';
/** Nursery Trace & Write, sold on its own. The old `kalquira_nursery` ID stays
 * reserved in Play Console forever, so this build sells the `_sub` product. */
export const PLAY_NURSERY_ID = 'kalquira_nursery_sub';
export const PLAY_LIFETIME_ID = 'lifetime';

/** Old one-time products, still restorable and migrated by the server. */
export const LEGACY_PRODUCT_IDS = [
  'kalquira_tier_1',
  'kalquira_nursery',
  'kalquira_tier_2',
  'kalquira_tier_3',
] as const;

export type PlanId = 'free' | 'trial' | 'single_annual' | 'family_annual' | 'lifetime';
/** What the single-class plan can open: a numbered class, or Nursery. */
export type SingleClassId = Grade | 'nursery';
export type PaidPlanId = 'single_annual' | 'family_annual' | 'lifetime';
export type TierId = PaidPlanId;
export type TierKind = 'single' | 'family' | 'lifetime';

export const FREE_DAILY_LIMIT = 3;
/** The free trial: three days of three activities a day, then a full lock. */
export const TRIAL_DAYS = 3;
export const MAX_PROFILES = 3;

/** Nursery is part of the trial, the Family Pass and Lifetime, or a single plan. */
export const planIncludesNursery = (plan: PlanId): boolean =>
  plan === 'trial' || plan === 'family_annual' || plan === 'lifetime';

/** Which numbered classes the plan opens without the free daily allowance. */
export const planClasses = (plan: PlanId, classes: number[]): Grade[] => {
  if (plan === 'trial' || plan === 'family_annual' || plan === 'lifetime') {
    return [1, 2, 3, 4, 5];
  }
  if (plan === 'single_annual') {
    return classes.filter((grade): grade is Grade => grade >= 1 && grade <= 5);
  }
  return [];
};

export const planFromPlayProduct = (
  productId: string,
  basePlanId?: string | null,
): PaidPlanId | null => {
  if (productId === PLAY_LIFETIME_ID) return 'lifetime';
  if (productId === PLAY_SUBSCRIPTION_ID) {
    if (basePlanId === 'single_annual' || basePlanId === 'family_annual') return basePlanId;
    return null;
  }
  if (productId === PLAY_NURSERY_ID) return 'single_annual';
  if (productId === 'kalquira_tier_1' || productId === 'kalquira_nursery') return 'single_annual';
  if (productId === 'kalquira_tier_2') return 'family_annual';
  if (productId === 'kalquira_tier_3') return 'lifetime';
  return null;
};

export type Tier = {
  id: TierId;
  kind: TierKind;
  title: string;
  subtitle: string;
  badge?: string;
  /** What this plan opens, in parent-readable words. */
  includes: string[];
};

const familyPass: Tier = {
  id: 'family_annual',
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
  id: 'single_annual',
  kind: 'single',
  title: 'Single class',
  subtitle: 'Nursery or one class · 1 child',
  includes: [
    'Every game and test paper in one class',
    'Or Nursery Trace & Write',
    'Cloud test papers included',
    'One child profile',
  ],
};

const lifetime: Tier = {
  id: 'lifetime',
  kind: 'lifetime',
  title: 'Lifetime',
  subtitle: 'All 5 classes + Nursery · pay once',
  includes: [
    'Everything in the Family Pass',
    'One payment, no renewals ever',
    'All future activities included',
  ],
};

/** The plans shown as cards, in display order: the Family Pass is the anchor. */
export const PLANS: Tier[] = [familyPass, singleClass, lifetime];

/** Every purchasable tier, used to load live prices and resolve a plan. */
export const TIERS: Tier[] = [...PLANS];

export const tierById = (id: string): Tier | null =>
  TIERS.find((tier) => tier.id === id) ?? null;

export type PurchaseOutcome = 'purchased' | 'cancelled' | 'pending';

export type RestoreOutcome = 'restored' | 'none' | 'unavailable';

export type BillingContextValue = {
  /** True when this build can talk to a store (false in the web build). */
  available: boolean;
  connected: boolean;
  /** Live localized prices from Play, keyed by plan ID. */
  prices: Partial<Record<TierId, string>>;
  /** Live price of the standalone Nursery subscription, or null. */
  nurseryPrice: string | null;
  loadingPrices: boolean;
  /** The plan whose Play sheet is open, or null. */
  busyTier: TierId | null;
  restoring: boolean;
  error: string | null;
  clearError: () => void;
  priceFor: (tierId: TierId) => string | null;
  /** Starts a Play purchase. `grade` is required for the single-class plan. */
  buy: (tierId: TierId, options?: { grade?: SingleClassId }) => Promise<PurchaseOutcome>;
  /** Re-verifies every purchase this Play account owns. */
  restore: () => Promise<RestoreOutcome>;
};

export const BillingContext = createContext<BillingContextValue | null>(null);

export function useBilling(): BillingContextValue {
  const value = useContext(BillingContext);
  if (!value) throw new Error('useBilling must be used inside BillingProvider');
  return value;
}
