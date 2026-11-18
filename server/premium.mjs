import { adminAuth } from './firebase.mjs';

/**
 * Entitlements are stored as custom claims with an expiry. Google Play sells
 * seven subscriptions — Nursery Trace & Write and Classes 1–5 on their own, plus
 * the Family Pass — and one lifetime product that never expires. Owner grants
 * still cover everything.
 *
 *   premium: true
 *   premiumUntil: 1830000000000   // all of Classes 1–5 and Trace & Write
 *
 *   classAccess: { "2": 1830000000000 }   // that class only
 *   traceAccess: 1830000000000            // Nursery Trace & Write
 *
 * Only this module (running with the service-account key) can write these
 * claims. The app reads them from its signed ID token.
 */
export const CLASS_GRADES = [1, 2, 3, 4, 5];

/** Nursery Trace & Write, sold alone as the `kalquira_nursery_sub` subscription. */
export const TRACE_ITEM = 'trace';

const DAY_MS = 24 * 60 * 60 * 1000;

export function accessDays() {
  const value = Number(process.env.ACCESS_DAYS ?? 365);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 365;
}

export function parseGrade(value) {
  const grade = Number(value);
  if (!Number.isInteger(grade) || grade < 1 || grade > 5) {
    throw new Error('Choose a class between 1 and 5.');
  }
  return grade;
}

/** Only the classes whose paid year is still running, as `{ grade: until }`. */
export function activeClassAccess(user) {
  const raw = user.customClaims?.classAccess;
  const now = Date.now();
  const active = {};

  for (const grade of CLASS_GRADES) {
    const until = raw?.[String(grade)];
    if (typeof until === 'number' && Number.isFinite(until) && until > now) {
      active[grade] = until;
    }
  }
  return active;
}

/** The moment full access ends, or `null` for an account without it. */
export function fullAccessUntil(user) {
  const claims = user.customClaims ?? {};
  if (claims.premium !== true) return null;
  return typeof claims.premiumUntil === 'number' ? claims.premiumUntil : null;
}

/** True while the account's full-access entitlement is running. */
export function hasFullAccess(user) {
  const claims = user.customClaims ?? {};
  if (claims.premium !== true) return false;
  return typeof claims.premiumUntil === 'number' ? claims.premiumUntil > Date.now() : true;
}

/** The moment the paid Trace & Write year ends, or `null` when it isn't running. */
export function traceAccessUntil(user) {
  const until = user.customClaims?.traceAccess;
  return typeof until === 'number' && until > Date.now() ? until : null;
}

/** True while the Trace & Write pack is paid for. */
export function hasTraceAccess(user) {
  return traceAccessUntil(user) !== null;
}

/**
 * Give every class — the Family Pass. A year extends from the current expiry,
 * so a renewal never cuts the remaining time short. `lifetime: true` makes the
 * claim permanent (`premiumUntil` absent); an existing lifetime claim is never
 * shortened by a later annual purchase.
 */
export async function grantFullAccess(
  uid,
  { days = accessDays(), via = 'manual', payment = null, lifetime = false } = {},
) {
  const dayCount = Number(days) > 0 ? Math.round(Number(days)) : accessDays();
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const existing = user.customClaims ?? {};

  // One purchase can reach the server twice (app retry or restore). Each
  // purchase token is applied exactly once.
  const paidPayments = Array.isArray(existing.paidPayments) ? existing.paidPayments : [];
  if (payment?.paymentId && paidPayments.includes(String(payment.paymentId))) {
    return {
      uid,
      email: user.email ?? null,
      plan: 'full',
      until: typeof existing.premiumUntil === 'number' ? existing.premiumUntil : null,
      duplicate: true,
    };
  }

  const now = Date.now();
  const alreadyLifetime =
    existing.premium === true && typeof existing.premiumUntil !== 'number';
  const start =
    typeof existing.premiumUntil === 'number' && existing.premiumUntil > now
      ? existing.premiumUntil
      : now;
  const until = lifetime || alreadyLifetime ? null : start + dayCount * DAY_MS;

  const claims = {
    ...existing,
    premium: true,
    premiumSince:
      typeof existing.premiumSince === 'number' ? existing.premiumSince : now,
    premiumVia: via,
  };
  if (until === null) delete claims.premiumUntil;
  else claims.premiumUntil = until;

  if (payment?.orderId && payment?.paymentId) {
    claims.premiumPayment = {
      orderId: String(payment.orderId),
      paymentId: String(payment.paymentId),
      plan: 'full',
      at: now,
    };
  }
  if (payment?.paymentId) {
    claims.paidPayments = [...paidPayments, String(payment.paymentId)].slice(-5);
  }
  // A granted account no longer has a request waiting on the owner.
  delete claims.accessRequest;
  await auth.setCustomUserClaims(uid, claims);

  const updated = await auth.getUser(uid);
  return { uid, email: updated.email ?? null, plan: 'full', until };
}

/**
 * Give one class a year of access — the single-class product. Nursery is its
 * own product; the Family Pass and Lifetime include it too. Renewing a class
 */
export async function grantClassAccess(
  uid,
  { grade, days = accessDays(), via = 'manual', payment = null } = {},
) {
  const gradeNumber = parseGrade(grade);
  const dayCount = Number(days) > 0 ? Math.round(Number(days)) : accessDays();
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const existing = user.customClaims ?? {};
  const current = { ...(existing.classAccess ?? {}) };

  // One purchase can reach the server twice: the app's verify call and a
  // restore, or a retry. Applying it twice would hand out two years, so each
  // purchase token is applied exactly once.
  const paidPayments = Array.isArray(existing.paidPayments) ? existing.paidPayments : [];
  if (payment?.paymentId && paidPayments.includes(String(payment.paymentId))) {
    return {
      uid,
      email: user.email ?? null,
      grade: gradeNumber,
      until: typeof current[String(gradeNumber)] === 'number' ? current[String(gradeNumber)] : null,
      duplicate: true,
    };
  }
  const key = String(gradeNumber);
  const now = Date.now();
  const start = typeof current[key] === 'number' && current[key] > now ? current[key] : now;
  const until = start + dayCount * DAY_MS;

  const claims = {
    ...existing,
    classAccess: { ...current, [key]: until },
    classAccessAt: now,
    classAccessVia: via,
  };
  // Keep the Play order and token that paid for this class, so a support
  // question can be answered from the account itself.
  if (payment?.orderId && payment?.paymentId) {
    claims.classAccessPayment = {
      orderId: String(payment.orderId),
      paymentId: String(payment.paymentId),
      grade: String(gradeNumber),
      at: now,
    };
  }
  // Recent payment ids, so a retried webhook is recognised and ignored. Kept
  // short because a custom claim has to fit in the ID token.
  if (payment?.paymentId) {
    claims.paidPayments = [...paidPayments, String(payment.paymentId)].slice(-5);
  }
  // A granted account no longer has a request waiting on the owner.
  delete claims.accessRequest;
  await auth.setCustomUserClaims(uid, claims);

  const updated = await auth.getUser(uid);
  return { uid, email: updated.email ?? null, grade: gradeNumber, until };
}

/**
 * Give Nursery Trace & Write a year of access. Sold as the
 * `kalquira_nursery_sub` subscription, included in the Family Pass
 * (`kalquira_tier_6`) and Lifetime (`kalquira_tier_7`), and used by owner grants.
 * It opens every letter and number except the free A–C, a–c and 1–3, and no
 * class.
 */
export async function grantTraceAccess(
  uid,
  { days = accessDays(), via = 'manual', payment = null } = {},
) {
  const dayCount = Number(days) > 0 ? Math.round(Number(days)) : accessDays();
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const existing = user.customClaims ?? {};

  // One purchase can reach the server twice (app retry or restore). Each
  // purchase token is applied exactly once.
  const paidPayments = Array.isArray(existing.paidPayments) ? existing.paidPayments : [];
  if (payment?.paymentId && paidPayments.includes(String(payment.paymentId))) {
    return {
      uid,
      email: user.email ?? null,
      plan: 'trace',
      until: typeof existing.traceAccess === 'number' ? existing.traceAccess : null,
      duplicate: true,
    };
  }

  const now = Date.now();
  const start =
    typeof existing.traceAccess === 'number' && existing.traceAccess > now
      ? existing.traceAccess
      : now;
  const until = start + dayCount * DAY_MS;

  const claims = {
    ...existing,
    traceAccess: until,
    traceAccessAt: now,
    traceAccessVia: via,
  };
  if (payment?.orderId && payment?.paymentId) {
    claims.traceAccessPayment = {
      orderId: String(payment.orderId),
      paymentId: String(payment.paymentId),
      plan: 'trace',
      at: now,
    };
  }
  if (payment?.paymentId) {
    claims.paidPayments = [...paidPayments, String(payment.paymentId)].slice(-5);
  }
  // A granted account no longer has a request waiting on the owner.
  delete claims.accessRequest;
  await auth.setCustomUserClaims(uid, claims);

  const updated = await auth.getUser(uid);
  return { uid, email: updated.email ?? null, plan: 'trace', until };
}

/**
 * Remove one class, or every paid class and the Trace & Write pack when
 * `grade` is omitted. Removing the last class returns the account to the
 * two-free-games preview.
 */
export async function revokeClassAccess(uid, { grade } = {}) {
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const claims = { ...(user.customClaims ?? {}) };

  if (grade === undefined || grade === null || grade === '') {
    delete claims.classAccess;
    delete claims.classAccessAt;
    delete claims.classAccessVia;
    delete claims.traceAccess;
    delete claims.traceAccessAt;
    delete claims.traceAccessVia;
    // Legacy full-pack claims, if any.
    delete claims.premium;
    delete claims.premiumUntil;
    delete claims.premiumSince;
    delete claims.premiumVia;
    await auth.setCustomUserClaims(uid, claims);
    // Drop cached tokens so another device cannot keep using an old token.
    await auth.revokeRefreshTokens(uid);
    return { uid, email: user.email ?? null, grade: null };
  }

  const gradeNumber = parseGrade(grade);
  const current = { ...(claims.classAccess ?? {}) };
  delete current[String(gradeNumber)];

  if (Object.keys(current).length > 0) claims.classAccess = current;
  else delete claims.classAccess;

  await auth.setCustomUserClaims(uid, claims);
  return { uid, email: user.email ?? null, grade: gradeNumber };
}

/** The full-access plan (also the legacy full-pack claim). */
export function isPremium(user) {
  return hasFullAccess(user);
}

/**
 * Records a user's ask for one class. Only the server writes this claim, so a
 * user cannot mark their own account as approved.
 *
 *   pending  — waiting for the owner to approve or deny
 *   denied   — the owner said no; the user may ask again later
 */
export async function setAccessRequest(uid, request) {
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, {
    ...(user.customClaims ?? {}),
    accessRequest: request,
  });
  return { uid, email: user.email ?? null, ...request };
}
