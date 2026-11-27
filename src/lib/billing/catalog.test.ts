import {
  ONE_TIME_PRODUCT_IDS,
  PRODUCTS,
  PLAY_BASE_PLAN_ID,
  PLAY_FAMILY_ID,
  PLAY_LIFETIME_ID,
  PLAY_NURSERY_ID,
  planClasses,
  planFromPlayProduct,
  planIncludesNursery,
  productFor,
  SUBSCRIPTION_PRODUCT_IDS,
} from './catalog';

describe('Play product catalogue', () => {
  it('maps every paid plan and class to a Play product', () => {
    expect(productFor('family_annual')?.productId).toBe(PLAY_FAMILY_ID);
    expect(productFor('lifetime')?.productId).toBe(PLAY_LIFETIME_ID);
    expect(productFor('single_annual', 'nursery')?.productId).toBe(PLAY_NURSERY_ID);

    for (const grade of [1, 2, 3, 4, 5] as const) {
      expect(productFor('single_annual', grade)?.grade).toBe(grade);
    }
  });

  it('refuses a single-class plan without a class', () => {
    expect(productFor('single_annual')).toBeNull();
    expect(productFor('single_annual', null)).toBeNull();
  });

  it('keeps subscriptions and one-time products in separate namespaces', () => {
    expect(ONE_TIME_PRODUCT_IDS).toEqual([PLAY_LIFETIME_ID]);
    expect(SUBSCRIPTION_PRODUCT_IDS).not.toContain(PLAY_LIFETIME_ID);
    expect(SUBSCRIPTION_PRODUCT_IDS).toContain(PLAY_FAMILY_ID);
    expect(new Set(PRODUCTS.map((product) => product.productId)).size).toBe(PRODUCTS.length);
  });
});

describe('legacy Play purchases', () => {
  it('resolves old product IDs so earlier purchases still restore', () => {
    expect(planFromPlayProduct('lifetime')).toBe('lifetime');
    expect(planFromPlayProduct('kalquira_nursery')).toBe('single_annual');
    expect(planFromPlayProduct(PLAY_BASE_PLAN_ID, 'single_annual')).toBe('single_annual');
    expect(planFromPlayProduct(PLAY_BASE_PLAN_ID, 'family_annual')).toBe('family_annual');
  });

  it('does not invent a plan for an unknown product or base plan', () => {
    expect(planFromPlayProduct('not_a_product')).toBeNull();
    expect(planFromPlayProduct(PLAY_BASE_PLAN_ID, 'unknown')).toBeNull();
    expect(planFromPlayProduct(PLAY_BASE_PLAN_ID)).toBeNull();
  });
});

describe('what a plan opens', () => {
  it('gives Nursery to the trial, Family Pass and Lifetime only', () => {
    expect(planIncludesNursery('trial')).toBe(true);
    expect(planIncludesNursery('family_annual')).toBe(true);
    expect(planIncludesNursery('lifetime')).toBe(true);
    expect(planIncludesNursery('single_annual')).toBe(false);
    expect(planIncludesNursery('free')).toBe(false);
  });

  it('opens every class for full plans and only the bought class for a single plan', () => {
    expect(planClasses('family_annual', [])).toEqual([1, 2, 3, 4, 5]);
    expect(planClasses('lifetime', [])).toEqual([1, 2, 3, 4, 5]);
    expect(planClasses('single_annual', [3])).toEqual([3]);
    expect(planClasses('single_annual', [3, 9, 0])).toEqual([3]);
    expect(planClasses('free', [3])).toEqual([]);
  });
});
