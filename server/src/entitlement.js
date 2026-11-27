import crypto from 'node:crypto';
import { cached, invalidate } from './lib/cache.js';
import { firestore } from './lib/firestore.js';

/**
 * Server-authoritative entitlement records, one Firestore document per account:
 *
 *   entitlements/{uid}
 *
 * Only this module (with the service-account key) writes them. The app reads
 * its own document directly; `firestore.rules` refuses every other read and
 * every client write. See `firestore.rules` at the repository root.
 *
 * The stored document always carries both the raw purchase history and the
 * resolved entitlement. `resolve()` is the only place that decides which plan
 * wins: lifetime > family_annual > single_annual > trial > free. Durations are
 * never stacked — a second purchase replaces the entitlement for that plan and
 * the dates come from Google Play.
 */

export const ENTITLEMENTS = 'entitlements';
export const PURCHASE_LINKS = 'playPurchases';

export const PLAN = {
  FREE: 'free',
  TRIAL: 'trial',
  SINGLE: 'single_annual',
  FAMILY: 'family_annual',
  LIFETIME: 'lifetime',
};

export const PAID_PLANS = [PLAN.SINGLE, PLAN.FAMILY, PLAN.LIFETIME];
export const CLASS_GRADES = [1, 2, 3, 4, 5];
export const MAX_PROFILES = 3;
/** The free trial runs for three days from the first launch on any device. */
export const TRIAL_DAYS = 3;
export const FREE_DAILY_LIMIT = 3;

const DAY_MS = 24 * 60 * 60 * 1000;
const PLAN_LABEL = {
  [PLAN.FREE]: 'Free',
  [PLAN.TRIAL]: 'Trial',
  [PLAN.SINGLE]: 'Single class',
  [PLAN.FAMILY]: 'Family Pass',
  [PLAN.LIFETIME]: 'Lifetime',
};

const iso = (at) => new Date(at).toISOString();
const toMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

/** Allowance belongs to a calendar day in India, not to UTC. */
export const istDateKey = (at = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));

const clampNumber = (value, min, max, fallback) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
};

const normaliseClass = (value) => {
  if (value === 'nursery') return 'nursery';
  const grade = Number(value);
  return Number.isInteger(grade) && grade >= 1 && grade <= 5 ? grade : 1;
};

/** A single-class purchase opens one numbered class, or Nursery. */
const normaliseSingleGrade = (value) => {
  if (value === 'nursery') return 'nursery';
  const grade = Number(value);
  return CLASS_GRADES.includes(grade) ? grade : null;
};

const normaliseProfile = (raw, index) => {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 24) : '';
  return {
    id,
    name: name || `Child ${index + 1}`,
    class: normaliseClass(raw.class ?? raw.grade),
  };
};

export const normaliseProfiles = (raw) => {
  if (!Array.isArray(raw)) return [];
  const clean = [];
  // Walk the whole list until MAX_PROFILES valid profiles are collected: a
  // malformed entry must not eat one of the child slots. The bound stops a
  // pathological array from costing more than a few iterations.
  for (const entry of raw.slice(0, MAX_PROFILES * 4)) {
    const profile = normaliseProfile(entry, clean.length);
    if (profile) clean.push(profile);
    if (clean.length >= MAX_PROFILES) break;
  }
  return clean;
};

const emptyAllowance = (at = Date.now()) => ({
  date: istDateKey(at),
  used: 0,
  limit: FREE_DAILY_LIMIT,
  keys: [],
});

const allowanceFor = (record, at) => {
  const today = istDateKey(at);
  const current = record.allowance;
  if (!current || current.date !== today) return emptyAllowance(at);
  const keys = Array.isArray(current.keys) ? current.keys.map(String).slice(-12) : [];
  return {
    date: today,
    used: clampNumber(current.used, 0, FREE_DAILY_LIMIT, keys.length),
    limit: FREE_DAILY_LIMIT,
    keys,
  };
};

const newRecord = (uid, at, overrides = {}) => ({
  uid,
  profiles: [],
  plan: PLAN.FREE,
  status: 'active',
  classes: [...CLASS_GRADES],
  source: 'none',
  purchasedAt: null,
  expiresAt: null,
  graceUntil: null,
  trial: null,
  allowance: emptyAllowance(at),
  lastVerifiedAt: iso(at),
  nurseryUntil: null,
  purchases: [],
  accessRequest: null,
  blocked: false,
  lastRefundAt: null,
  createdAt: iso(at),
  updatedAt: iso(at),
  ...overrides,
});

const db = () => firestore();
const refFor = (uid) => db().collection(ENTITLEMENTS).doc(String(uid));

/**
 * Entitlements are read on every content and purchase request, so the resolved
 * document is cached for a few seconds. Every write below drops it, and the TTL
 * bounds staleness between isolates (the app's Firestore subscription is still
 * the instant source of truth).
 */
const ENTITLEMENT_TTL_MS = 5000;
const entitlementKey = (uid) => `entitlement:${uid}`;
const forgetEntitlement = (uid) => invalidate(entitlementKey(uid));
const linkId = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');
const linkRefFor = (token) => db().collection(PURCHASE_LINKS).doc(linkId(token));

const purchaseActive = (purchase, at) => {
  if (purchase.status !== 'active' && purchase.status !== 'grace') return false;
  if (purchase.plan === PLAN.LIFETIME && !purchase.expiresAt) return true;
  const until = toMs(purchase.expiresAt);
  return until !== null && until > at;
};

const purchaseRank = (purchase) => {
  if (purchase.plan === PLAN.LIFETIME) return 5;
  if (purchase.plan === PLAN.FAMILY) return 4;
  if (purchase.plan === PLAN.SINGLE) return 3;
  return 0;
};

const latestExpiry = (purchases) =>
  purchases.reduce((latest, purchase) => {
    const until = purchase.expiresAt ? toMs(purchase.expiresAt) : null;
    return until && until > latest ? until : latest;
  }, 0);

/**
 * Resolves a stored document into what the app and the content routes act on.
 * It is deliberately pure: the client mirrors this logic for offline use.
 */
export function resolve(record, at = Date.now()) {
  const allowance = allowanceFor(record, at);
  const purchases = Array.isArray(record.purchases) ? record.purchases : [];
  const active = purchases.filter((purchase) => purchaseActive(purchase, at));

  const lifetime = active.find((purchase) => purchase.plan === PLAN.LIFETIME);
  const family = active
    .filter((purchase) => purchase.plan === PLAN.FAMILY)
    .sort((a, b) => toMs(b.expiresAt) - toMs(a.expiresAt))[0];
  const singles = active.filter((purchase) => purchase.plan === PLAN.SINGLE);
  const singleNursery = singles.some((purchase) => purchase.grade === 'nursery');
  // A trial stored by an older build may carry a seven-day window; it is always
  // capped to TRIAL_DAYS from the recorded start, so reinstalling cannot extend
  // it and the lockout lands on day 3.
  const trialStarted = toMs(record.trial?.startedAt);
  const trialEndsStored = toMs(record.trial?.endsAt);
  const trialEnds =
    trialStarted && trialEndsStored
      ? Math.min(trialEndsStored, trialStarted + TRIAL_DAYS * DAY_MS)
      : trialEndsStored;
  const trialActive = Boolean(trialEnds && trialEnds > at);
  const trialExpired = Boolean(record.trial && trialEndsStored && !trialActive);
  const nurseryUntil = toMs(record.nurseryUntil);
  const legacyNursery = Boolean(nurseryUntil && nurseryUntil > at);

  let plan = PLAN.FREE;
  let status = record.blocked ? 'blocked' : record.lastRefundAt ? 'refunded' : 'active';
  let classes = [...CLASS_GRADES];
  let expiresAt = null;
  let graceUntil = null;
  let purchasedAt = null;
  let source = 'none';
  let chosen = null;

  if (lifetime) {
    plan = PLAN.LIFETIME;
    status = 'active';
    expiresAt = null;
    purchasedAt = lifetime.purchasedAt ?? null;
    source = lifetime.source ?? 'play';
    chosen = lifetime;
  } else if (family) {
    plan = PLAN.FAMILY;
    status = family.status === 'grace' ? 'grace' : 'active';
    expiresAt = family.expiresAt ?? null;
    graceUntil = status === 'grace' ? family.expiresAt ?? null : null;
    purchasedAt = family.purchasedAt ?? null;
    source = family.source ?? 'play';
    chosen = family;
  } else if (singles.length > 0) {
    plan = PLAN.SINGLE;
    status = singles.some((purchase) => purchase.status === 'grace') ? 'grace' : 'active';
    classes = [...new Set(singles.map((purchase) => Number(purchase.grade)).filter((grade) => CLASS_GRADES.includes(grade)))].sort(
      (a, b) => a - b,
    );
    // Nursery-only singles carry no numbered class; legacy rows without a
    // grade still fall back to every class.
    if (classes.length === 0 && !singleNursery) classes = [...CLASS_GRADES];
    const until = latestExpiry(singles);
    expiresAt = until ? iso(until) : null;
    graceUntil = status === 'grace' ? expiresAt : null;
    purchasedAt = singles
      .map((purchase) => purchase.purchasedAt)
      .filter(Boolean)
      .sort()[0] ?? null;
    source = singles[0].source ?? 'play';
    chosen = singles[0];
  } else if (trialActive && !record.blocked) {
    plan = PLAN.TRIAL;
    status = 'trial';
    expiresAt = iso(trialEnds);
    purchasedAt = record.trial.startedAt ?? null;
    source = 'trial';
  } else if (record.blocked) {
    plan = PLAN.FREE;
    status = 'blocked';
    classes = [];
  }

  // A lapsed plan or trial reads as "expired", matching the app's offline
  // mirror and the admin dashboard. A brand-new account stays "active".
  if (
    plan === PLAN.FREE &&
    !record.blocked &&
    status !== 'refunded' &&
    (purchases.length > 0 || record.trial)
  ) {
    status = 'expired';
  }

  if (record.blocked) {
    plan = PLAN.FREE;
    status = 'blocked';
    classes = [];
    expiresAt = null;
    graceUntil = null;
  }

  const paid = plan === PLAN.FAMILY || plan === PLAN.LIFETIME || plan === PLAN.SINGLE;
  const nursery =
    !record.blocked &&
    (plan === PLAN.TRIAL ||
      plan === PLAN.FAMILY ||
      plan === PLAN.LIFETIME ||
      legacyNursery ||
      (plan === PLAN.SINGLE && singleNursery));

  return {
    uid: record.uid,
    profiles: normaliseProfiles(record.profiles),
    plan,
    planLabel: PLAN_LABEL[plan] ?? plan,
    status,
    // Free means locked: no class is open, even though the list is otherwise
    // informational.
    classes: plan === PLAN.FREE ? [] : paid ? classes : [...CLASS_GRADES],
    source,
    purchasedAt,
    expiresAt: paid ? expiresAt : plan === PLAN.TRIAL ? expiresAt : null,
    graceUntil: paid ? graceUntil : null,
    // Publish the capped window, not the stored one: an old build could store
    // seven days, and every reader must see the same three-day end date.
    trial: record.trial
      ? { ...record.trial, endsAt: trialEnds ? iso(trialEnds) : record.trial.endsAt }
      : null,
    trialActive,
    trialExpired,
    // Free plan means the trial is over (or a plan lapsed): every class,
    // Nursery and game is locked, with no activity starts left.
    locked: plan === PLAN.FREE,
    allowance: plan === PLAN.FREE ? { ...allowance, used: 0, keys: [] } : allowance,
    allowanceRemaining:
      plan === PLAN.FREE ? 0 : Math.max(0, allowance.limit - allowance.used),
    nursery,
    nurseryUntil: legacyNursery ? record.nurseryUntil : null,
    maxProfiles: plan === PLAN.SINGLE ? 1 : MAX_PROFILES,
    lastVerifiedAt: record.lastVerifiedAt ?? null,
    accessRequest: record.accessRequest ?? null,
    purchases,
    singleGrade:
      chosen && chosen.plan === PLAN.SINGLE && chosen.grade !== 'nursery'
        ? Number(chosen.grade)
        : null,
    createdAt: record.createdAt ?? null,
    updatedAt: record.updatedAt ?? null,
  };
}

const mergeResolved = (record, at = Date.now()) => {
  const next = resolve(record, at);
  return {
    ...record,
    ...next,
    updatedAt: iso(at),
  };
};

const writeResolved = (tx, ref, record, at = Date.now()) => {
  const next = mergeResolved(record, at);
  tx.set(ref, next);
  return next;
};

const legacyClaims = (claims = {}) => claims ?? {};

/**
 * Creates the account's record on first use. Existing custom claims are
 * migrated once so a parent who paid under the old four-product catalogue keeps
 * exactly the time they paid for. Accounts with no purchase history start the
 * three-day reverse trial; lapsed old customers do not get a new trial.
 */
export function recordFromLegacyClaims(uid, claims = {}, at = Date.now()) {
  const record = newRecord(uid, at);
  const source = legacyClaims(claims);
  const purchases = [];

  if (source.premium === true) {
    const until = typeof source.premiumUntil === 'number' ? source.premiumUntil : null;
    if (until && until > at) {
      purchases.push({
        kind: 'legacy',
        plan: PLAN.FAMILY,
        productId: 'kalquira_tier_2',
        purchaseToken: `legacy:family:${uid}`,
        orderId: null,
        purchasedAt: iso(
          typeof source.premiumSince === 'number' ? source.premiumSince : at,
        ),
        expiresAt: iso(until),
        status: 'active',
        source: 'migration',
        grade: null,
      });
    } else if (!until) {
      purchases.push({
        kind: 'legacy',
        plan: PLAN.LIFETIME,
        productId: 'kalquira_tier_3',
        purchaseToken: `legacy:lifetime:${uid}`,
        orderId: null,
        purchasedAt: iso(
          typeof source.premiumSince === 'number' ? source.premiumSince : at,
        ),
        expiresAt: null,
        status: 'active',
        source: 'migration',
        grade: null,
      });
    }
  }

  const classAccess = source.classAccess;
  if (classAccess && typeof classAccess === 'object') {
    for (const grade of CLASS_GRADES) {
      const until = Number(classAccess[String(grade)]);
      if (Number.isFinite(until) && until > at) {
        purchases.push({
          kind: 'legacy',
          plan: PLAN.SINGLE,
          productId: 'kalquira_tier_1',
          purchaseToken: `legacy:class:${uid}:${grade}:${until}`,
          orderId: null,
          purchasedAt: iso(at),
          expiresAt: iso(until),
          status: 'active',
          source: 'migration',
          grade,
        });
      }
    }
  }

  if (typeof source.traceAccess === 'number' && source.traceAccess > at) {
    record.nurseryUntil = iso(source.traceAccess);
  }

  const hasHistory =
    source.premium === true ||
    (classAccess && typeof classAccess === 'object' && Object.keys(classAccess).length > 0) ||
    typeof source.traceAccess === 'number' ||
    (Array.isArray(source.paidPayments) && source.paidPayments.length > 0);

  if (purchases.length > 0) {
    record.purchases = purchases;
  } else if (!hasHistory) {
    record.trial = { startedAt: iso(at), endsAt: iso(at + TRIAL_DAYS * DAY_MS) };
  }

  if (source.accessRequest && typeof source.accessRequest === 'object') {
    record.accessRequest = source.accessRequest;
  }
  return record;
}

/** Creates the record if needed and returns the resolved document. */
export async function ensureEntitlement({ uid, email = null, owner = false, claims = {} }) {
  const at = Date.now();
  const ref = refFor(uid);
  const created = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const record = snapshot.exists
      ? snapshot.data()
      : owner
        ? newRecord(uid, at, {
            plan: PLAN.LIFETIME,
            status: 'active',
            source: 'owner',
            purchasedAt: iso(at),
            purchases: [
              {
                kind: 'owner',
                plan: PLAN.LIFETIME,
                productId: null,
                purchaseToken: `owner:${uid}:lifetime:${at}`,
                orderId: null,
                purchasedAt: iso(at),
                expiresAt: null,
                status: 'active',
                source: 'owner',
                grade: null,
              },
            ],
          })
        : recordFromLegacyClaims(uid, claims, at);
    if (owner) record.profiles = normaliseProfiles(record.profiles);
    // Persist the address the account signs in with. It used to be attached
    // only to the returned object, so support could never see it.
    if (email && record.email !== email) record.email = email;
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return created;
}

export async function getEntitlement(uid) {
  return cached(entitlementKey(uid), ENTITLEMENT_TTL_MS, async () => {
    const snapshot = await refFor(uid).get();
    if (!snapshot.exists) return null;
    return mergeResolved(snapshot.data(), Date.now());
  });
}

export async function getEntitlementForUser(uid, claims = {}) {
  const found = await getEntitlement(uid);
  if (found) return found;
  return entitlementFromClaims(uid, claims);
}

/**
 * What an account would have if it had no stored document yet: the legacy
 * claims migration without the Firestore read. The owner listing resolves the
 * accounts missing from its entitlement snapshot with this, so one page of
 * users costs one read, not one read per account.
 */
export function entitlementFromClaims(uid, claims = {}, at = Date.now()) {
  return mergeResolved(recordFromLegacyClaims(uid, claims, at), at);
}

export async function listEntitlements() {
  const snapshot = await db().collection(ENTITLEMENTS).get();
  const map = new Map();
  for (const doc of snapshot.docs) map.set(doc.id, mergeResolved(doc.data(), Date.now()));
  return map;
}

/**
 * Applies one verified Google Play purchase. The token is the idempotency key:
 * a retry, restore or second device updates the same record instead of adding
 * another year. `expiresAt` is always Play's date, never "now + 365" on the
 * server.
 */
export async function grantPurchase({
  uid,
  plan,
  purchaseToken,
  productId = null,
  basePlanId = null,
  orderId = null,
  grade = null,
  purchasedAt = Date.now(),
  expiresAt = null,
  status = 'active',
  source = 'play',
  kind = 'subscription',
  autoRenewing = null,
}) {
  if (!PAID_PLANS.includes(plan)) throw new Error('Unknown paid plan.');
  if (!purchaseToken) throw new Error('Missing purchase token.');
  const at = Date.now();
  const ref = refFor(uid);
  const result = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const record = snapshot.exists
      ? snapshot.data()
      : newRecord(uid, at, { trial: null });
    const purchases = Array.isArray(record.purchases) ? [...record.purchases] : [];
    const entry = {
      kind,
      plan,
      productId,
      basePlanId,
      purchaseToken: String(purchaseToken),
      orderId: orderId ? String(orderId) : null,
      purchasedAt: purchasedAt ? iso(purchasedAt) : iso(at),
      expiresAt: plan === PLAN.LIFETIME ? null : expiresAt ? iso(expiresAt) : null,
      status,
      source,
      grade: plan === PLAN.SINGLE ? normaliseSingleGrade(grade) : null,
      autoRenewing: typeof autoRenewing === 'boolean' ? autoRenewing : null,
      lastVerifiedAt: iso(at),
    };

    const index = purchases.findIndex(
      (purchase) => String(purchase.purchaseToken) === String(purchaseToken),
    );
    if (index >= 0) {
      // Keep the class the purchase was originally bound to.
      entry.grade = entry.grade ?? purchases[index].grade ?? null;
      purchases[index] = entry;
    } else {
      // A replaced subscription can arrive with a linked token; keep history,
      // but cap it so a record cannot grow without bound.
      purchases.push(entry);
    }

    if (status === 'refunded') record.lastRefundAt = iso(at);
    record.purchases = purchases.slice(-20);
    record.lastVerifiedAt = iso(at);
    if (snapshot.exists) record.uid = uid;

    tx.set(
      linkRefFor(purchaseToken),
      {
        uid,
        plan,
        productId,
        basePlanId,
        purchaseToken: String(purchaseToken),
        orderId: entry.orderId,
        linkedAt: iso(at),
      },
      { merge: true },
    );

    return writeResolved(tx, ref, record, at);
  });

  await forgetEntitlement(uid);
  return result;
}

export async function applyNurseryAccess({ uid, until, source = 'play', token = null }) {
  const at = Date.now();
  const ref = refFor(uid);
  const applied = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const record = snapshot.exists ? snapshot.data() : newRecord(uid, at);
    const untilMs = toMs(until);
    const current = toMs(record.nurseryUntil) ?? 0;
    record.nurseryUntil = untilMs && untilMs > current ? iso(untilMs) : record.nurseryUntil;
    record.nurserySource = source;
    if (token) {
      record.nurseryToken = String(token);
      tx.set(
        linkRefFor(token),
        {
          uid,
          plan: 'nursery',
          productId: 'kalquira_nursery',
          basePlanId: null,
          purchaseToken: String(token),
          orderId: null,
          linkedAt: iso(at),
        },
        { merge: true },
      );
    }
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return applied;
}

export async function clearNurseryAccess(uid) {
  const at = Date.now();
  const ref = refFor(uid);
  const cleared = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return null;
    const record = snapshot.data();
    record.nurseryUntil = null;
    record.nurseryToken = null;
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return cleared;
}

export async function setPurchaseStatus(uid, purchaseToken, status) {
  const at = Date.now();
  const ref = refFor(uid);
  const updated = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return null;
    const record = snapshot.data();
    const purchases = Array.isArray(record.purchases)
      ? record.purchases.map((purchase) =>
          String(purchase.purchaseToken) === String(purchaseToken)
            ? { ...purchase, status, lastVerifiedAt: iso(at) }
            : purchase,
        )
      : [];
    record.purchases = purchases;
    if (status === 'refunded') record.lastRefundAt = iso(at);
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return updated;
}

export async function getPurchaseLink(purchaseToken) {
  const snapshot = await linkRefFor(purchaseToken).get();
  return snapshot.exists ? snapshot.data() : null;
}

export async function deletePurchaseLinks(uid, purchases = []) {
  for (const purchase of purchases) {
    if (purchase?.purchaseToken) {
      await linkRefFor(purchase.purchaseToken).delete().catch(() => {});
    }
  }
  const links = await db()
    .collection(PURCHASE_LINKS)
    .where('uid', '==', uid)
    .get()
    .catch(() => null);
  if (links) {
    await Promise.all(links.docs.map((doc) => doc.ref.delete().catch(() => {})));
  }
}

/**
 * Consumes one of the trial's three daily activities. The key is
 * `${grade}:${activity}`, so replaying the same activity in the same day never
 * uses a second slot. Paid and trial plans are unlimited.
 */
export async function consumeAllowance(uid, key) {
  const at = Date.now();
  const cleanKey = String(key ?? '').trim().slice(0, 80);
  if (!/^\d+:[-a-z]+$/i.test(cleanKey)) {
    throw new Error('Pass the activity key, for example 3:addition.');
  }

  const ref = refFor(uid);
  let consumed = false;
  const result = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) {
      return { allowed: false, reason: 'no_entitlement', remaining: 0, entitlement: null };
    }
    const record = snapshot.data();
    const resolved = resolve(record, at);

    if (resolved.status === 'blocked') {
      return { allowed: false, reason: 'blocked', remaining: 0, entitlement: resolved };
    }
    // After the three-day trial there is no free tier at all.
    if (resolved.plan === PLAN.FREE) {
      return {
        allowed: false,
        reason: 'trial_expired',
        remaining: 0,
        entitlement: resolved,
      };
    }
    // Paid plans are unlimited; the trial shares the three-a-day allowance.
    if (resolved.plan !== PLAN.TRIAL) {
      return {
        allowed: true,
        consumed: false,
        reason: null,
        remaining: resolved.allowanceRemaining,
        entitlement: resolved,
      };
    }

    const allowance = allowanceFor(record, at);
    if (allowance.keys.includes(cleanKey)) {
      return {
        allowed: true,
        consumed: false,
        reason: null,
        remaining: Math.max(0, allowance.limit - allowance.used),
        entitlement: resolved,
      };
    }
    if (allowance.used >= allowance.limit) {
      return {
        allowed: false,
        reason: 'allowance_exhausted',
        remaining: 0,
        entitlement: resolved,
      };
    }

    record.allowance = {
      ...allowance,
      used: allowance.used + 1,
      keys: [...allowance.keys, cleanKey].slice(-12),
    };
    record.lastVerifiedAt = iso(at);
    const next = writeResolved(tx, ref, record, at);
    consumed = true;
    return {
      allowed: true,
      consumed: true,
      reason: null,
      remaining: next.allowanceRemaining,
      entitlement: next,
    };
  });
  if (consumed) await forgetEntitlement(uid);
  return result;
}

export async function syncProfiles(uid, profiles) {
  const at = Date.now();
  const clean = normaliseProfiles(profiles);
  const ref = refFor(uid);
  const synced = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return null;
    const record = snapshot.data();
    record.profiles = clean;
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return synced;
}

/** Owner grant: family or lifetime by default, or a single class. */
export async function grantOwnerPlan(uid, { plan = PLAN.FAMILY, grade = null, days = 365 } = {}) {
  const at = Date.now();
  const chosen =
    plan === 'full' || plan === PLAN.FAMILY
      ? PLAN.FAMILY
      : plan === PLAN.LIFETIME || plan === 'lifetime'
        ? PLAN.LIFETIME
        : PLAN.SINGLE;
  const gradeNumber = chosen === PLAN.SINGLE ? normaliseSingleGrade(grade) : null;
  if (chosen === PLAN.SINGLE && gradeNumber === null) {
    throw new Error('Choose Nursery or a class between 1 and 5 for a single-class grant.');
  }
  const dayCount = clampNumber(days, 1, 3650, 365);
  const ref = refFor(uid);

  const granted = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const record = snapshot.exists ? snapshot.data() : newRecord(uid, at);
    const kept = (Array.isArray(record.purchases) ? record.purchases : []).filter(
      (purchase) => purchase.source !== 'owner',
    );
    const token = `owner:${uid}:${chosen}:${gradeNumber ?? ''}:${at}`;
    kept.push({
      kind: 'owner',
      plan: chosen,
      productId: null,
      basePlanId: null,
      purchaseToken: token,
      orderId: null,
      purchasedAt: iso(at),
      expiresAt: chosen === PLAN.LIFETIME ? null : iso(at + dayCount * DAY_MS),
      status: 'active',
      source: 'owner',
      grade: gradeNumber,
      autoRenewing: false,
      lastVerifiedAt: iso(at),
    });
    record.purchases = kept.slice(-20);
    record.blocked = false;
    record.lastRefundAt = null;
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return granted;
}

/**
 * Returns the account to the free plan. With a grade, only that class's
 * single-class purchases are removed; without one, every paid grant and the
 * trial are cleared.
 */
export async function revokeAccess(uid, { grade = null } = {}) {
  const at = Date.now();
  const ref = refFor(uid);
  const revoked = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return null;
    const record = snapshot.data();
    const purchases = Array.isArray(record.purchases) ? record.purchases : [];

    if (grade === 'nursery') {
      record.purchases = purchases.filter(
        (purchase) => !(purchase.plan === PLAN.SINGLE && purchase.grade === 'nursery'),
      );
    } else if (CLASS_GRADES.includes(Number(grade))) {
      const gradeNumber = Number(grade);
      record.purchases = purchases.filter(
        (purchase) =>
          !(purchase.plan === PLAN.SINGLE && Number(purchase.grade) === gradeNumber),
      );
    } else {
      record.purchases = [];
      record.nurseryUntil = null;
      record.trial = null;
    }
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return revoked;
}

export async function setAccessRequest(uid, request) {
  const at = Date.now();
  const ref = refFor(uid);
  const updated = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const record = snapshot.exists ? snapshot.data() : newRecord(uid, at);
    record.accessRequest = request ?? null;
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return updated;
}

export async function setBlocked(uid, blocked) {
  const at = Date.now();
  const ref = refFor(uid);
  const updated = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return null;
    const record = snapshot.data();
    record.blocked = Boolean(blocked);
    record.lastVerifiedAt = iso(at);
    return writeResolved(tx, ref, record, at);
  });
  await forgetEntitlement(uid);
  return updated;
}

const paidPlanAt = (entitlement) => {
  if (!entitlement) return false;
  if (entitlement.status === 'blocked') return false;
  return PAID_PLANS.includes(entitlement.plan) || entitlement.plan === PLAN.TRIAL;
};

/** Test papers and offline packs need a paid plan or the trial, not the free allowance. */
export function entitledToClass(entitlement, grade) {
  if (!paidPlanAt(entitlement)) return false;
  if (entitlement.plan === PLAN.SINGLE) {
    return Array.isArray(entitlement.classes) && entitlement.classes.includes(Number(grade));
  }
  return true;
}

export function hasNursery(entitlement) {
  return Boolean(entitlement?.nursery);
}

/** Admin-dashboard shape, while the API also exposes the new fields. */
export function adminView(entitlement) {
  const classAccess = {};
  if (entitlement?.plan === PLAN.SINGLE) {
    const until = entitlement.expiresAt ? Date.parse(entitlement.expiresAt) : null;
    for (const grade of entitlement.classes ?? []) {
      if (until) classAccess[grade] = until;
    }
  }
  const premium =
    entitlement?.plan === PLAN.FAMILY ||
    entitlement?.plan === PLAN.LIFETIME ||
    entitlement?.plan === PLAN.TRIAL;
  return {
    plan: entitlement?.plan ?? PLAN.FREE,
    status: entitlement?.status ?? 'active',
    classes: entitlement?.classes ?? [],
    nursery: Boolean(entitlement?.nursery),
    expiresAt: entitlement?.expiresAt ?? null,
    graceUntil: entitlement?.graceUntil ?? null,
    trial: entitlement?.trial ?? null,
    allowance: entitlement?.allowance ?? null,
    source: entitlement?.source ?? 'none',
    lastVerifiedAt: entitlement?.lastVerifiedAt ?? null,
    premium,
    fullAccess: premium,
    fullAccessUntil: premium && entitlement?.expiresAt ? Date.parse(entitlement.expiresAt) : null,
    premiumUntil: premium && entitlement?.expiresAt ? Date.parse(entitlement.expiresAt) : null,
    classAccess,
    unlockedClasses: entitlement?.plan === PLAN.FREE || entitlement?.status === 'blocked'
      ? []
      : entitlement?.classes ?? [],
    requestStatus: entitlement?.accessRequest?.status ?? 'none',
    requestedAt:
      typeof entitlement?.accessRequest?.at === 'number'
        ? entitlement.accessRequest.at
        : null,
    requestedGrade:
      typeof entitlement?.accessRequest?.grade === 'number'
        ? entitlement.accessRequest.grade
        : null,
    requestedPlan:
      entitlement?.accessRequest?.plan ??
      (entitlement?.accessRequest?.grade ? 'class' : null),
  };
}

export async function deleteEntitlement(uid) {
  const snapshot = await refFor(uid).get().catch(() => null);
  if (snapshot?.exists) {
    const purchases = Array.isArray(snapshot.data().purchases)
      ? snapshot.data().purchases
      : [];
    await deletePurchaseLinks(uid, purchases);
  }
  await refFor(uid).delete().catch(() => {});
  await forgetEntitlement(uid);
}
