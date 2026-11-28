import { firestore } from './lib/firestore.js';
import { HttpError } from './lib/errors.js';

/**
 * Consent receipts for the parent account, one document per uid:
 *
 *   consents/{uid}
 *
 *   { uid, noticeVersion, scope, acceptedAt, recordedAt }
 *
 * This is the evidence that an adult accepted a specific privacy notice. It
 * holds no child data and no birth date: just the notice version, the scope of
 * what was agreed to, and when. The account id links it to the Firebase user;
 * the account's email stays in Firebase Auth and is not copied here.
 *
 * Only the Worker (service account) writes this collection; `firestore.rules`
 * refuses every client read and write. Deleting the account deletes the
 * receipt as well (see `/api/account/delete`).
 */

export const CONSENTS = 'consents';

/** A date-stamped notice version, e.g. 2026-11-29. */
const NOTICE_VERSION = /^\d{4}-\d{2}-\d{2}$/;

/** Scopes the app is allowed to claim. Anything else is dropped. */
const ALLOWED_SCOPES = new Set([
  'account-setup',
  'parental-consent',
  'essential-notifications',
]);

const MAX_ACCEPTED_AT_DRIFT_MS = 24 * 60 * 60 * 1000;

const refFor = (uid) => firestore().collection(CONSENTS).doc(String(uid));

/**
 * Validates and stores one consent receipt. Re-accepting a newer notice
 * replaces the older receipt, which is why the document is keyed by uid rather
 * than by version: the account can only be on the current notice.
 */
export async function recordConsent(uid, input = {}) {
  const noticeVersion = String(input.noticeVersion ?? '').trim();
  if (!NOTICE_VERSION.test(noticeVersion)) {
    throw new HttpError('A notice version such as 2026-11-29 is required.', 400);
  }

  const scope = Array.isArray(input.scope)
    ? [...new Set(input.scope.map((entry) => String(entry).trim().slice(0, 40)))].filter((entry) =>
        ALLOWED_SCOPES.has(entry),
      )
    : [];
  if (scope.length === 0) {
    throw new HttpError('At least one consent scope is required.', 400);
  }

  const now = Date.now();
  const acceptedAtInput = Number(input.acceptedAt);
  // The timestamp is only informative; clamp it so a device with a wild clock
  // cannot claim consent from the future (or before the notice existed).
  const acceptedAt =
    Number.isFinite(acceptedAtInput) &&
    acceptedAtInput <= now + MAX_ACCEPTED_AT_DRIFT_MS &&
    acceptedAtInput >= Date.UTC(2025, 0, 1)
      ? new Date(acceptedAtInput).toISOString()
      : new Date(now).toISOString();

  const receipt = {
    uid: String(uid),
    noticeVersion,
    scope,
    acceptedAt,
    recordedAt: new Date(now).toISOString(),
  };
  await refFor(uid).set(receipt, { merge: true });
  return receipt;
}

/** The receipt for a data-access request, or null when none was recorded. */
export async function getConsent(uid) {
  const snapshot = await refFor(uid).get();
  return snapshot.exists ? snapshot.data() : null;
}

/** Removes the receipt with the account (data erasure). */
export async function deleteConsent(uid) {
  await refFor(uid).delete();
}
