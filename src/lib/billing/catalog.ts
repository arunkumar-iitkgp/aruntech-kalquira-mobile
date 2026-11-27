import { createContext, useContext } from 'react';
import type { Grade } from '@/theme';

/**
 * Every product this build sells, named exactly as it is in Google Play Console.
 * Product IDs are permanent, so renaming one means creating a new one.
 *
 *   kalquira_nursery_sub  Nursery Trace & Write only       subscription
 *   kalquira_tier_1       Class 1                          subscription
 *   kalquira_tier_2       Class 2                          subscription
 *   kalquira_tier_3       Class 3                          subscription
 *   kalquira_tier_4       Class 4                          subscription
 *   kalquira_tier_5       Class 5                          subscription
 *   kalquira_tier_6       Family Pass: all 5 + Nursery     subscription
 *   kalquira_tier_7       Lifetime: everything, no expiry  one-time
 *
 * The two billing models are not interchangeable: Play keeps subscriptions and
 * one-time products in separate namespaces, so `type` decides which Play API a
 * product is read from and whether an expiry date is checked. Tiers 1–6 (and the
 * Nursery product) auto-renew and are re-validated against Play's expiry date on
 * every check; tier_7 is bought once and never expires.
 *
 * Prices live in Play Console; the UI shows `displayPrice` from Google Play, so a
 * price change needs no build. `kalquira_annual` (with its `single_annual` and
 * `family_annual` base plans) and the deleted `kalquira_nursery` / `lifetime`
 * IDs stay accepted on restore so purchases from earlier builds keep working.
 */
export type PlanId = 'free' | 'trial' | 'single_annual' | 'family_annual' | 'lifetime';
export type PaidPlanId = 'single_annual' | 'family_annual' | 'lifetime';
export type TierId = PaidPlanId;
export type TierKind = 'single' | 'family' | 'lifetime';
/** What the single-class plan can open: a numbered class, or Nursery. */
export type SingleClassId = Grade | 'nursery';
/** Play's two product namespaces. */
export type StoreKind = 'subs' | 'in-app';

export type StoreProduct = {
  productId: string;
  plan: PaidPlanId;
  /** The class a single-class product opens; null for the Family Pass and Lifetime. */
  grade: SingleClassId | null;
  type: StoreKind;
  /** Parent-readable name, used in errors and logs. */
  label: string;
};

export const PLAY_NURSERY_ID = 'kalquira_nursery_sub';
export const CLASS_PRODUCT_IDS: Record<Grade, string> = {
  1: 'kalquira_tier_1',
  2: 'kalquira_tier_2',
  3: 'kalquira_tier_3',
  4: 'kalquira_tier_4',
  5: 'kalquira_tier_5',
};
export const PLAY_FAMILY_ID = 'kalquira_tier_6';
export const PLAY_LIFETIME_ID = 'kalquira_tier_7';

export const PRODUCTS: StoreProduct[] = [
  {
    productId: PLAY_NURSERY_ID,
    plan: 'single_annual',
    grade: 'nursery',
    type: 'subs',
    label: 'Nursery',
  },
  ...([1, 2, 3, 4, 5] as const).map<StoreProduct>((grade) => ({
    productId: CLASS_PRODUCT_IDS[grade],
    plan: 'single_annual',
    grade,
    type: 'subs',
    label: `Class ${grade}`,
  })),
  {
    productId: PLAY_FAMILY_ID,
    plan: 'family_annual',
    grade: null,
    type: 'subs',
    label: 'Family Pass',
  },
  {
    productId: PLAY_LIFETIME_ID,
    plan: 'lifetime',
    grade: null,
    type: 'in-app',
    label: 'Lifetime',
  },
];

export const productById = (productId: string): StoreProduct | null =>
  PRODUCTS.find((product) => product.productId === productId) ?? null;

/** The Play product for a plan: one class (or Nursery), the Family Pass, Lifetime. */
export const productFor = (
  plan: PaidPlanId,
  grade?: SingleClassId | null,
): StoreProduct | null => {
  if (plan === 'single_annual') {
    if (!grade) return null;
    return productById(grade === 'nursery' ? PLAY_NURSERY_ID : CLASS_PRODUCT_IDS[grade]);
  }
  return productById(plan === 'family_annual' ? PLAY_FAMILY_ID : PLAY_LIFETIME_ID);
};

export const SUBSCRIPTION_PRODUCT_IDS = PRODUCTS.filter(
  (product) => product.type === 'subs',
).map((product) => product.productId);
export const ONE_TIME_PRODUCT_IDS = PRODUCTS.filter(
  (product) => product.type === 'in-app',
).map((product) => product.productId);

/** `kalquira_annual` with its two base plans, sold by earlier builds. */
export const PLAY_BASE_PLAN_ID = 'kalquira_annual';
/** Old product IDs, still restorable through the server. */
export const LEGACY_PRODUCT_IDS = ['lifetime', 'kalquira_nursery', PLAY_BASE_PLAN_ID] as const;

/** Play products whose purchase this build can verify and restore. */
export const KNOWN_PRODUCT_IDS: string[] = [
  ...PRODUCTS.map((product) => product.productId),
  ...LEGACY_PRODUCT_IDS,
];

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

/** Plan a Play product ID grants, for the ids that carry it in the SKU itself. */
export const planFromPlayProduct = (
  productId: string,
  basePlanId?: string | null,
): PaidPlanId | null => {
  const product = productById(productId);
  if (product) return product.plan;
  if (productId === PLAY_BASE_PLAN_ID) {
    if (basePlanId === 'single_annual' || basePlanId === 'family_annual') return basePlanId;
    return null;
  }
  if (productId === 'lifetime') return 'lifetime';
  if (productId === 'kalquira_nursery') return 'single_annual';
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

/**
 * Razorpay Standard Checkout, offered beside Google Play for UPI/cards. Kept
 * separate from `BillingContextValue` so the Play purchase flow is unchanged.
 */
export type RazorpayBilling = {
  /** True when this build has a public Razorpay key and a payment server. */
  available: boolean;
  /** An order is being created, checkout is open, or the payment is confirming. */
  busy: boolean;
  /** The checkout succeeded and the server is confirming the signature. */
  verifying: boolean;
  /** Server price for a plan (paise on the wire, formatted here), or null. */
  priceFor: (tierId: TierId, grade?: SingleClassId) => string | null;
  /** Opens Razorpay checkout, then verifies and refreshes the entitlement. */
  buy: (
    tierId: TierId,
    options?: { grade?: SingleClassId },
  ) => Promise<PurchaseOutcome>;
  /** Aborts order creation/verification and releases the busy state. */
  cancel: () => void;
};

export type BillingContextValue = {
  /** True when this build can talk to a store (false in the web build). */
  available: boolean;
  connected: boolean;
  /** Live localized prices from Play, keyed by plan ID. */
  prices: Partial<Record<TierId, string>>;
  /** Live localized prices of the single-class products, keyed by class. */
  classPrices: Partial<Record<SingleClassId, string>>;
  /** Live price of the standalone Nursery subscription, or null. */
  nurseryPrice: string | null;
  loadingPrices: boolean;
  /** The plan whose Play sheet is open, or null. */
  busyTier: TierId | null;
  restoring: boolean;
  error: string | null;
  clearError: () => void;
  /** Price for a plan; pass the class for the single-class plan. */
  priceFor: (tierId: TierId, grade?: SingleClassId) => string | null;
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
