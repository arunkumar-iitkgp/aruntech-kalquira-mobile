import { adminAuth } from './firebase.mjs';

/**
 * Paid access is sold as one plan: ₹499 unlocks every class for a year. It is
 * stored as the `premium` custom claim with an expiry, so it works on every
 * device and cannot be faked by editing the app.
 *
 *   premium: true
 *   premiumUntil: 1830000000000   // all of Classes 1–5 until that timestamp
 *
 * The older per-class `classAccess` claim is still honoured (and still written
 * by the owner tools) for accounts bought before the full-access plan:
 *
 *   classAccess: { "2": 1830000000000 }
 *
 * Only this module (running with the service-account key) can write either
 * claim. The app reads them from its signed ID token.
 */
export const CLASS_GRADES = [1, 2, 3, 4, 5];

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

/** True while the account's ₹499 full-access plan is running. */
export function hasFullAccess(user) {
  const claims = user.customClaims ?? {};
  if (claims.premium !== true) return false;
  return typeof claims.premiumUntil === 'number' ? claims.premiumUntil > Date.now() : true;
}

/**
 * Give every class for one year (the ₹499 plan). Paying again extends from the
 * current expiry, so a renewal never cuts the remaining time short. A lifetime
 * grant (`premiumUntil` absent) is left alone.
 */
export async function grantFullAccess(
  uid,
  { days = accessDays(), via = 'manual', payment = null } = {},
) {
  const dayCount = Number(days) > 0 ? Math.round(Number(days)) : accessDays();
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const existing = user.customClaims ?? {};

  // One payment can reach the server twice (app verify + webhook, or a webhook
  // retry). Each payment id is applied exactly once.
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
  const lifetime = existing.premium === true && typeof existing.premiumUntil !== 'number';
  const start =
    typeof existing.premiumUntil === 'number' && existing.premiumUntil > now
      ? existing.premiumUntil
      : now;
  const until = lifetime ? null : start + dayCount * DAY_MS;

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
 * Give one class a year of access (owner tool for a single-class courtesy).
 * Paying again for the same class extends from the current expiry, so a renewal
 * never cuts the remaining time short.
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

  // One payment can reach the server twice: the app's verify call and
  // Razorpay's webhook, or a webhook retry. Applying it twice would hand out
  // two years, so each payment id is applied exactly once.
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
  // Keep the Razorpay ids that paid for this class, so a support question can
  // be answered from the account itself.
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
 * Remove one class, or every paid class when `grade` is omitted. Removing the
 * last class returns the account to the two-free-games preview.
 */
export async function revokeClassAccess(uid, { grade } = {}) {
  const auth = adminAuth();
  const user = await auth.getUser(uid);
  const claims = { ...(user.customClaims ?? {}) };

  if (grade === undefined || grade === null || grade === '') {
    delete claims.classAccess;
    delete claims.classAccessAt;
    delete claims.classAccessVia;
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
