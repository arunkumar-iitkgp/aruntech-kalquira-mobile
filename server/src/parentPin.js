import crypto from 'node:crypto';
import { optionalBinding } from './lib/config.js';
import { firestore } from './lib/firestore.js';

/**
 * Parent controls, one Firestore document per account:
 *
 *   parentControls/{uid}
 *
 * The four-digit PIN is never stored, logged or returned. Only a salted scrypt
 * hash lives here, with the reset code hashed the same way. The app sends the
 * PIN to this server for verification and keeps nothing but an in-memory
 * "unlocked" flag while it is open, so a child cannot read the PIN out of the
 * device or bypass it by editing local storage.
 *
 * Firestore rules refuse every client read and write of this collection; only
 * the service account used by this server can touch it.
 */

export const PARENT_CONTROLS = 'parentControls';

/** Wrong PINs allowed before the gate locks for a while. */
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;

/** Reset codes are short-lived and limited, so guessing one is impractical. */
const RESET_TTL_MS = 10 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;
const RESET_COOLDOWN_MS = 60 * 1000;

/** A stored hash is 64 hex bytes; an empty hash can never match a real one. */
const HASH_BYTES = 64;

export class ParentPinError extends Error {
  constructor(message, status = 400, code = 'pin_error') {
    super(message);
    this.name = 'ParentPinError';
    this.status = status;
    this.code = code;
  }
}

const db = () => firestore();
const refFor = (uid) => db().collection(PARENT_CONTROLS).doc(String(uid));
const now = () => Date.now();

const randomSalt = () => crypto.randomBytes(16).toString('hex');

function hashSecret(secret, salt) {
  return crypto.scryptSync(String(secret), String(salt), HASH_BYTES).toString('hex');
}

/** Constant-time compare of two hex digests. */
function sameHash(left, right) {
  const a = Buffer.from(String(left ?? ''), 'hex');
  const b = Buffer.from(String(right ?? ''), 'hex');
  return a.length === HASH_BYTES && b.length === HASH_BYTES && crypto.timingSafeEqual(a, b);
}

function assertPinFormat(value) {
  const pin = String(value ?? '');
  if (!/^\d{4}$/.test(pin)) {
    throw new ParentPinError('Choose a 4-digit PIN using numbers only.', 400, 'invalid_pin');
  }
  return pin;
}

function assertPin(value) {
  const pin = assertPinFormat(value);
  // A PIN like 0000 or 1234 is the first thing a child tries.
  if (/^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123', '3210'].includes(pin)) {
    throw new ParentPinError('That PIN is too easy to guess. Choose another.', 400, 'weak_pin');
  }
  return pin;
}

function assertCode(value) {
  const code = String(value ?? '').trim();
  if (!/^\d{6}$/.test(code)) {
    throw new ParentPinError('Enter the 6-digit code from the email.', 400, 'invalid_code');
  }
  return code;
}

const publicState = (record) => {
  const at = now();
  const lockedUntil = Number(record?.lockedUntil ?? 0);
  return {
    hasPin: Boolean(record?.pinHash),
    email: record?.email ?? null,
    pinUpdatedAt: record?.pinUpdatedAt ?? null,
    locked: lockedUntil > at,
    lockedUntil: lockedUntil > at ? lockedUntil : null,
    attemptsRemaining: Math.max(0, MAX_PIN_ATTEMPTS - Number(record?.failedAttempts ?? 0)),
    resetPending: Boolean(record?.reset?.codeHash) && Number(record.reset.expiresAt ?? 0) > at,
  };
};

async function loadRecord(uid) {
  const snapshot = await refFor(uid).get();
  return snapshot.exists ? snapshot.data() : null;
}

async function writeRecord(uid, patch) {
  const at = now();
  const ref = refFor(uid);
  await ref.set({ uid: String(uid), ...patch, updatedAt: at }, { merge: true });
  return loadRecord(uid);
}

/** Current gate state for the signed-in account. */
export async function parentPinStatus(uid, email = null) {
  const record = await loadRecord(uid);
  if (!record) return { ...publicState(null), email };
  return { ...publicState(record), email: record.email ?? email };
}

/** First-time setup. Changing an existing PIN needs the old PIN or a reset. */
export async function setupParentPin(uid, email, pin, defer = (task) => void task) {
  const clean = assertPin(pin);
  const record = await loadRecord(uid);
  if (record?.pinHash) {
    throw new ParentPinError(
      'A parent PIN already exists on this account. Enter it, or use "Forgot PIN".',
      409,
      'pin_exists',
    );
  }

  const salt = randomSalt();
  const next = await writeRecord(uid, {
    email: email ?? record?.email ?? null,
    pinHash: hashSecret(clean, salt),
    pinSalt: salt,
    pinUpdatedAt: now(),
    pinSetAt: record?.pinSetAt ?? now(),
    failedAttempts: 0,
    lockedUntil: null,
    reset: null,
  });

  // The PIN is already saved, so the notice is sent after the response.
  if (next.email) {
    const email_ = next.email;
    defer(() =>
      sendParentEmail({
        to: email_,
        subject: 'Your kalquira parent PIN was set',
        text: `A parent PIN was just created for ${email_}. If this was not you, open the app, choose "Forgot PIN" and use the emailed code to replace it.`,
      }),
    );
  }

  return publicState(next);
}

/** Checks a PIN and applies the lockout after too many wrong tries. */
export async function verifyParentPin(uid, pin) {
  const clean = assertPinFormat(pin);
  const record = await loadRecord(uid);
  if (!record?.pinHash) {
    throw new ParentPinError(
      'No parent PIN has been set on this account yet.',
      409,
      'pin_missing',
    );
  }

  const at = now();
  if (Number(record.lockedUntil ?? 0) > at) {
    const minutes = Math.max(1, Math.ceil((Number(record.lockedUntil) - at) / 60000));
    throw new ParentPinError(
      `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      429,
      'pin_locked',
    );
  }

  if (sameHash(hashSecret(clean, record.pinSalt), record.pinHash)) {
    await writeRecord(uid, { failedAttempts: 0, lockedUntil: null, lastVerifiedAt: at });
    return { ok: true };
  }

  const failedAttempts = Number(record.failedAttempts ?? 0) + 1;
  const lockedUntil = failedAttempts >= MAX_PIN_ATTEMPTS ? at + PIN_LOCK_MS : null;
  await writeRecord(uid, {
    failedAttempts: lockedUntil ? 0 : failedAttempts,
    lockedUntil,
  });

  if (lockedUntil) {
    throw new ParentPinError(
      'Too many wrong PINs. The parent area is locked for 15 minutes.',
      429,
      'pin_locked',
    );
  }
  const remaining = MAX_PIN_ATTEMPTS - failedAttempts;
  throw new ParentPinError(
    `That PIN is not right. ${remaining} tr${remaining === 1 ? 'y' : 'ies'} left.`,
    401,
    'pin_wrong',
  );
}

/** Changes a known PIN. The caller must already be in an unlocked session. */
export async function changeParentPin(uid, currentPin, nextPin, defer = (task) => void task) {
  await verifyParentPin(uid, currentPin);
  const clean = assertPin(nextPin);
  const record = await loadRecord(uid);
  const salt = randomSalt();
  const next = await writeRecord(uid, {
    pinHash: hashSecret(clean, salt),
    pinSalt: salt,
    pinUpdatedAt: now(),
    failedAttempts: 0,
    lockedUntil: null,
    reset: null,
  });
  if (record?.email) {
    const email = record.email;
    defer(() =>
      sendParentEmail({
        to: email,
        subject: 'Your kalquira parent PIN was changed',
        text: `The parent PIN for ${email} was just changed. If this was not you, use "Forgot PIN" in the app straight away.`,
      }),
    );
  }
  return publicState(next);
}

/**
 * Emails a 6-digit code to the account's verified address. The code itself is
 * only ever held in the message; Firestore stores a salted hash, its expiry and
 * an attempt counter.
 */
export async function requestParentPinReset(uid, email, emailVerified) {
  if (!email) {
    throw new ParentPinError(
      'This account has no email address, so a reset code cannot be sent.',
      400,
      'no_email',
    );
  }
  if (emailVerified === false) {
    throw new ParentPinError(
      'Verify this email address first, then ask for a reset code.',
      403,
      'email_unverified',
    );
  }

  const record = await loadRecord(uid);
  if (!record?.pinHash) {
    throw new ParentPinError(
      'No parent PIN has been set yet. Create one in the Parent tab.',
      409,
      'pin_missing',
    );
  }

  const at = now();
  const lastSentAt = Number(record.reset?.requestedAt ?? 0);
  if (lastSentAt && at - lastSentAt < RESET_COOLDOWN_MS) {
    const seconds = Math.ceil((RESET_COOLDOWN_MS - (at - lastSentAt)) / 1000);
    throw new ParentPinError(
      `A code was just sent. Wait ${seconds} second${seconds === 1 ? '' : 's'} before asking again.`,
      429,
      'reset_cooldown',
    );
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const salt = randomSalt();
  const reset = {
    codeHash: hashSecret(code, salt),
    codeSalt: salt,
    expiresAt: at + RESET_TTL_MS,
    attempts: 0,
    requestedAt: at,
    email,
  };

  try {
    await sendParentEmail({
      to: email,
      subject: 'Your kalquira parent PIN reset code',
      text: [
        `Your parent PIN reset code is ${code}.`,
        '',
        'It expires in 10 minutes and can be used once. If you did not ask for it, ignore this email and your PIN stays the same.',
      ].join('\n'),
    });
  } catch (error) {
    // Nothing was sent, so let the parent retry immediately.
    throw new ParentPinError(
      error.message ?? 'Could not send the reset email. Please try again.',
      503,
      'email_failed',
    );
  }

  const next = await writeRecord(uid, { email, reset });
  return {
    sent: true,
    email,
    expiresAt: next.reset?.expiresAt ?? reset.expiresAt,
  };
}

/** Validates the emailed code and replaces the PIN in one step. */
export async function confirmParentPinReset(uid, code, nextPin) {
  const cleanCode = assertCode(code);
  const cleanPin = assertPin(nextPin);
  const record = await loadRecord(uid);
  const reset = record?.reset;

  if (!reset?.codeHash || Number(reset.expiresAt ?? 0) <= now()) {
    throw new ParentPinError(
      'That reset code has expired. Ask for a new one.',
      410,
      'reset_expired',
    );
  }
  if (Number(reset.attempts ?? 0) >= RESET_MAX_ATTEMPTS) {
    throw new ParentPinError(
      'Too many wrong codes. Ask for a new one.',
      429,
      'reset_locked',
    );
  }

  if (!sameHash(hashSecret(cleanCode, reset.codeSalt), reset.codeHash)) {
    await writeRecord(uid, {
      reset: { ...reset, attempts: Number(reset.attempts ?? 0) + 1 },
    });
    throw new ParentPinError('That code is not right. Check the email and try again.', 401, 'code_wrong');
  }

  const salt = randomSalt();
  const next = await writeRecord(uid, {
    pinHash: hashSecret(cleanPin, salt),
    pinSalt: salt,
    pinUpdatedAt: now(),
    failedAttempts: 0,
    lockedUntil: null,
    reset: null,
  });
  return publicState(next);
}

/** Removes the record when the account is deleted. */
export async function deleteParentPin(uid) {
  await refFor(uid).delete().catch(() => {});
}

/**
 * Sends mail through Resend's HTTP API (no extra dependency). Without a key the
 * server refuses resets rather than pretending they were sent; in local
 * development it prints the message to the console so the flow can be tested
 * without mail.
 */
async function sendParentEmail({ to, subject, text }) {
  const apiKey = optionalBinding('RESEND_API_KEY');
  const from = optionalBinding('PARENT_EMAIL_FROM') || 'kalquira <onboarding@resend.dev>';

  if (!apiKey) {
    // Only an explicitly local Worker may echo the message (including the
    // code) for testing. An unset ENVIRONMENT must fail closed: a production
    // deploy that forgot the key previously logged live reset codes and then
    // reported success without sending anything.
    if (optionalBinding('ENVIRONMENT') === 'development') {
      console.log(`[parent-pin][dev-only] no RESEND_API_KEY; would email ${to}\n${subject}\n${text}`);
      return;
    }
    throw new Error('Email is not set up on this server yet. Ask the app owner to add RESEND_API_KEY.');
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `The reset email could not be sent${detail ? ` (${response.status})` : ''}. Please try again.`,
    );
  }
}
