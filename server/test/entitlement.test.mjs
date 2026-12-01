import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { verifyOfflinePack } from '../src/content.js';
import { configure } from '../src/lib/config.js';
import { cached, invalidate } from '../src/lib/cache.js';
import {
  CLASS_GRADES,
  assertPurchaseTokenOwner,
  entitledToClass,
  istDateKey,
  PLAN,
  resolve,
  TRIAL_DAYS,
} from '../src/entitlement.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-11-21T12:00:00Z');

test('a purchase token cannot be claimed by a second account', () => {
  // A receipt with no link yet, or the same account re-verifying, is fine.
  assert.doesNotThrow(() => assertPurchaseTokenOwner('user-1', null));
  assert.doesNotThrow(() => assertPurchaseTokenOwner('user-1', { uid: 'user-1' }));

  // Any other account is refused with a clear, non-retryable conflict.
  assert.throws(
    () => assertPurchaseTokenOwner('user-2', { uid: 'user-1' }),
    (error) =>
      error?.status === 409 &&
      error?.code === 'purchase_linked' &&
      /another kalquira account/.test(error.message),
  );
});
const iso = (at) => new Date(at).toISOString();

/** A stored entitlement document with everything switched off. */
const baseRecord = (overrides = {}) => ({
  uid: 'user-1',
  profiles: [],
  plan: PLAN.FREE,
  status: 'active',
  classes: [],
  source: 'none',
  purchasedAt: null,
  expiresAt: null,
  graceUntil: null,
  trial: null,
  allowance: { date: istDateKey(NOW), used: 0, limit: 3, keys: [] },
  lastVerifiedAt: iso(NOW),
  nurseryUntil: null,
  purchases: [],
  accessRequest: null,
  blocked: false,
  lastRefundAt: null,
  ...overrides,
});

test('lifetime outranks an active family subscription', () => {
  const resolved = resolve(
    baseRecord({
      purchases: [
        {
          plan: PLAN.FAMILY,
          status: 'active',
          purchasedAt: iso(NOW - DAY),
          expiresAt: iso(NOW + DAY),
        },
        { plan: PLAN.LIFETIME, status: 'active', purchasedAt: iso(NOW - 30 * DAY) },
      ],
    }),
    NOW,
  );

  assert.equal(resolved.plan, PLAN.LIFETIME);
  assert.equal(resolved.expiresAt, null);
  assert.equal(resolved.locked, false);
  assert.deepEqual(resolved.classes, [...CLASS_GRADES]);
});

test('a stored seven-day trial is capped to the three-day rule', () => {
  const startedAt = NOW - 4 * DAY;
  const resolved = resolve(
    baseRecord({
      trial: { startedAt: iso(startedAt), endsAt: iso(startedAt + 7 * DAY) },
      allowance: { date: istDateKey(NOW), used: 1, limit: 3, keys: ['1:addition'] },
    }),
    NOW,
  );
  assert.equal(resolved.plan, PLAN.FREE);
  assert.equal(resolved.locked, true);
  assert.equal(resolved.trialExpired, true);
  assert.equal(
    Date.parse(resolved.trial.endsAt),
    startedAt + TRIAL_DAYS * DAY,
  );
});

test('an active trial keeps three daily starts and unlocks everything', () => {
  const startedAt = NOW - DAY;
  const resolved = resolve(
    baseRecord({
      trial: { startedAt: iso(startedAt), endsAt: iso(startedAt + TRIAL_DAYS * DAY) },
      allowance: { date: istDateKey(NOW), used: 2, limit: 3, keys: ['1:a', '2:b'] },
    }),
    NOW,
  );
  assert.equal(resolved.plan, PLAN.TRIAL);
  assert.equal(resolved.status, 'trial');
  assert.equal(resolved.allowanceRemaining, 1);
  assert.equal(resolved.nursery, true);
});

test('yesterday’s allowance does not leak into today', () => {
  const resolved = resolve(
    baseRecord({
      trial: { startedAt: iso(NOW - DAY), endsAt: iso(NOW + 2 * DAY) },
      allowance: { date: '2026-11-20', used: 3, limit: 3, keys: ['1:a', '2:b', '3:c'] },
    }),
    NOW,
  );
  assert.equal(resolved.allowance.used, 0);
  assert.equal(resolved.allowanceRemaining, 3);
});

test('a single-class purchase opens only its class', () => {
  const resolved = resolve(
    baseRecord({
      plan: PLAN.SINGLE,
      purchases: [
        {
          plan: PLAN.SINGLE,
          grade: 3,
          status: 'active',
          purchasedAt: iso(NOW - DAY),
          expiresAt: iso(NOW + 100 * DAY),
        },
      ],
    }),
    NOW,
  );

  assert.equal(resolved.plan, PLAN.SINGLE);
  assert.deepEqual(resolved.classes, [3]);
  assert.equal(entitledToClass(resolved, 3), true);
  assert.equal(entitledToClass(resolved, 4), false);
});

test('an expired subscription falls back to free and locked', () => {
  const resolved = resolve(
    baseRecord({
      plan: PLAN.FAMILY,
      purchases: [
        {
          plan: PLAN.FAMILY,
          status: 'active',
          purchasedAt: iso(NOW - 400 * DAY),
          expiresAt: iso(NOW - DAY),
        },
      ],
    }),
    NOW,
  );

  assert.equal(resolved.plan, PLAN.FREE);
  assert.equal(resolved.status, 'expired');
  assert.deepEqual(resolved.classes, []);
  assert.equal(resolved.locked, true);
  assert.equal(entitledToClass(resolved, 1), false);
});

test('a refunded purchase never grants access', () => {
  const resolved = resolve(
    baseRecord({
      purchases: [
        {
          plan: PLAN.LIFETIME,
          status: 'refunded',
          purchasedAt: iso(NOW - DAY),
        },
      ],
    }),
    NOW,
  );
  assert.equal(resolved.plan, PLAN.FREE);
  assert.equal(resolved.locked, true);
});

test('a blocked account is locked even with a lifetime purchase', () => {
  const resolved = resolve(
    baseRecord({
      blocked: true,
      purchases: [{ plan: PLAN.LIFETIME, status: 'active', purchasedAt: iso(NOW - DAY) }],
    }),
    NOW,
  );
  assert.equal(resolved.plan, PLAN.FREE);
  assert.equal(resolved.status, 'blocked');
  assert.equal(resolved.locked, true);
  assert.equal(entitledToClass(resolved, 1), false);
});

test('a resolved entitlement never carries child profile data', () => {
  // Child names/classes are device-only. A record written by an older build
  // may still have a `profiles` field; resolving it must not pass it on.
  const resolved = resolve(
    baseRecord({
      profiles: [{ id: 'c_1', name: 'Aarav', class: 2 }],
      plan: PLAN.FAMILY,
      expiresAt: iso(NOW + DAY),
    }),
    NOW,
  );
  assert.equal('profiles' in resolved, false);
});

test('an offline pack signature is bound to its payload', () => {
  configure({ CONTENT_SIGNING_SECRET: 'test-signing-secret' });
  const claim = {
    uid: 'user-1',
    grade: 2,
    packId: 'class-2-abcdef123456',
    contentHash: 'hash',
    issuedAt: NOW,
    serverTime: NOW,
    // Relative to real time: a fixed NOW would make this "not expired"
    // assertion fail once the calendar moved past NOW + 7 days.
    expiresAt: Date.now() + 7 * DAY,
  };
  const signature = crypto
    .createHmac('sha256', 'test-signing-secret')
    .update(JSON.stringify(claim))
    .digest('base64url');

  assert.equal(verifyOfflinePack({ ...claim, signature }).valid, true);
  assert.equal(verifyOfflinePack({ ...claim, uid: 'user-2', signature }).valid, false);
  assert.equal(verifyOfflinePack({ ...claim, signature }).expired, false);
});

test('an offline pack with a malformed expiry is expired', () => {
  configure({ CONTENT_SIGNING_SECRET: 'test-signing-secret' });
  const claim = {
    uid: 'user-1',
    grade: 2,
    packId: 'p',
    contentHash: 'h',
    issuedAt: NOW,
    serverTime: NOW,
    expiresAt: Number.NaN,
  };
  const signature = crypto
    .createHmac('sha256', 'test-signing-secret')
    .update(JSON.stringify(claim))
    .digest('base64url');
  assert.equal(verifyOfflinePack({ ...claim, signature }).expired, true);
});

test('the cache never shares a loader between concurrent requests and invalidates', async () => {
  // Workers ties I/O and promises to the request that created them, so two
  // concurrent requests must not await one in-flight loader: a cancelled
  // creator made the follower throw and `/api/admin/users` returned 500.
  configure({});
  await invalidate('test:key');
  let loads = 0;
  const load = async () => {
    loads += 1;
    const value = loads;
    await new Promise((done) => setTimeout(done, 10));
    return { value };
  };

  await Promise.all([cached('test:key', 60_000, load), cached('test:key', 60_000, load)]);
  assert.equal(loads, 2);

  const third = await cached('test:key', 60_000, load);
  assert.equal(loads, 2);
  assert.ok([1, 2].includes(third.value));

  await invalidate('test:key');
  const fourth = await cached('test:key', 60_000, load);
  assert.equal(loads, 3);
  assert.equal(fourth.value, 3);
});
