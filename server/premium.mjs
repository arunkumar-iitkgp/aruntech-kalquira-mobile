import { adminAuth } from './firebase.mjs';

/**
 * Paid access is per class and time-boxed: a `classAccess` custom claim maps a
 * class number to the moment its access ends.
 *
 *   classAccess: { "2": 1830000000000 }   // Class 2 until that timestamp
 *
 * Only this module (running with the service-account key) can write the claim.
 * The app reads it from its signed ID token, so editing the app or its storage
 * cannot unlock another class.
 *
 * `premium` (+ optional `premiumUntil`) is kept as a legacy full-pack claim for
 * accounts granted access before classes were sold separately. New grants never
 * set it.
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

/**
 * Give one class a year of access. Paying again for the same class extends from
 * the current expiry, so a renewal never cuts the remaining time short.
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

/** Legacy full-pack claim, still honoured for accounts granted before classes. */
export function isPremium(user) {
  const claims = user.customClaims ?? {};
  if (claims.premium !== true) return false;
  return typeof claims.premiumUntil === 'number' ? claims.premiumUntil > Date.now() : true;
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
