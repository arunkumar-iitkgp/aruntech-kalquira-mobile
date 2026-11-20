import { firebaseProjectId, optionalBinding } from './config.js';
import { ConfigError, HttpError } from './errors.js';
import { googleAccessToken, googleFetch } from './google.js';

/**
 * Firebase Authentication over the Identity Toolkit REST API.
 *
 * This replaces `firebase-admin/auth`. ID tokens are verified by Firebase itself
 * (accounts:lookup with the public web API key), and admin operations use the
 * service account, so no Node SDK or gRPC is needed inside the Worker.
 */

const BASE = 'https://identitytoolkit.googleapis.com/v1';
const ADMIN_SCOPES = [
  'https://www.googleapis.com/auth/identitytoolkit',
  'https://www.googleapis.com/auth/cloud-platform',
];

export class AuthError extends HttpError {
  constructor(message, status = 401, code = null) {
    super(message, status, code);
    this.name = 'AuthError';
  }
}

const projectId = () => {
  const value = firebaseProjectId();
  if (!value) {
    throw new ConfigError('FIREBASE_PROJECT_ID is not configured.', {
      binding: 'FIREBASE_PROJECT_ID',
    });
  }
  return value;
};

const readCustomClaims = (raw) => {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const msToIso = (value) => {
  const ms = Number(value);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
};

/** Shapes a REST user the way the Admin SDK did, so callers do not change. */
export function normaliseUser(raw) {
  if (!raw) return null;
  return {
    uid: raw.localId,
    email: raw.email ?? null,
    emailVerified: Boolean(raw.emailVerified),
    displayName: raw.displayName ?? null,
    photoURL: raw.photoUrl ?? null,
    phoneNumber: raw.phoneNumber ?? null,
    disabled: Boolean(raw.disabled),
    customClaims: readCustomClaims(raw.customAttributes),
    metadata: {
      creationTime: msToIso(raw.createdAt),
      lastSignInTime: msToIso(raw.lastLoginAt),
      lastRefreshTime: msToIso(raw.lastRefreshAt),
    },
    providerData: raw.providerUserInfo ?? [],
  };
}

async function adminRequest(path, { method = 'POST', body = null, query = null } = {}) {
  const url = new URL(`${BASE}/projects/${encodeURIComponent(projectId())}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
  }

  const { response, body: parsed } = await googleFetch(url.toString(), {
    method,
    body,
    token: await googleAccessToken('FIREBASE_SERVICE_ACCOUNT_JSON', ADMIN_SCOPES),
  });

  if (!response.ok) {
    const message = parsed?.error?.message ?? `Firebase Auth responded ${response.status}.`;
    if (/NOT_FOUND|EMAIL_NOT_FOUND|USER_NOT_FOUND/i.test(message)) {
      throw new AuthError('That account was not found.', 404, 'auth/user-not-found');
    }
    throw new HttpError(`Firebase Auth: ${message}`, 502);
  }
  return parsed;
}

/**
 * Verifies a Firebase ID token. Unlike decoding the JWT locally, this lets
 * Firebase check the signature, expiry and revocation, so a deleted or revoked
 * account is rejected.
 */
export async function verifyIdToken(token) {
  const apiKey = optionalBinding('FIREBASE_API_KEY');
  if (!apiKey) {
    throw new ConfigError('FIREBASE_API_KEY is not configured, so sign-in cannot be checked.', {
      binding: 'FIREBASE_API_KEY',
    });
  }

  const response = await fetch(`${BASE}/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthError('Your session expired. Sign in again.', 401, 'auth/invalid-id-token');
  }
  const user = normaliseUser(body?.users?.[0]);
  if (!user) {
    throw new AuthError('Your session expired. Sign in again.', 401, 'auth/invalid-id-token');
  }
  return user;
}

async function lookup(query) {
  const body = await adminRequest('/accounts:lookup', { body: query });
  return normaliseUser(body?.users?.[0] ?? null);
}

export const getUser = (uid) => lookup({ localId: String(uid) });

export const getUserByEmail = (email) => lookup({ email: [String(email)] });

/** Every account, paged. Mirrors `auth.listUsers`. */
export async function listUsers(maxResults = 1000, pageToken = null) {
  const body = await adminRequest('/accounts:batchGet', {
    method: 'GET',
    query: { maxResults, ...(pageToken ? { nextPageToken: pageToken } : {}) },
  });
  return {
    users: (body?.users ?? []).map(normaliseUser),
    pageToken: body?.nextPageToken ?? undefined,
  };
}

export async function deleteUser(uid) {
  try {
    await adminRequest('/accounts:delete', { body: { localId: String(uid) } });
  } catch (error) {
    if (error?.code === 'auth/user-not-found') throw error;
    throw error;
  }
}

/** Replaces the account's custom claims with `claims`. */
export async function setCustomUserClaims(uid, claims = {}) {
  await adminRequest('/accounts:update', {
    body: { localId: String(uid), customAttributes: JSON.stringify(claims ?? {}) },
  });
}

/** Invalidates every refresh token issued before now. */
export async function revokeRefreshTokens(uid) {
  await adminRequest('/accounts:update', {
    body: { localId: String(uid), validSince: String(Math.floor(Date.now() / 1000)) },
  });
}

/** Resolves an email or uid, matching the old `findUser` helper. */
export async function findUser(identifier) {
  const value = String(identifier ?? '').trim();
  if (!value) throw new HttpError('Pass an email address or a Firebase uid.', 400);

  if (value.includes('@')) {
    const user = await getUserByEmail(value);
    if (!user) throw new AuthError('That account was not found.', 404, 'auth/user-not-found');
    return user;
  }

  try {
    const user = await getUser(value);
    if (user) return user;
  } catch (error) {
    if (error?.code !== 'auth/user-not-found') throw error;
  }
  const byEmail = await getUserByEmail(value);
  if (!byEmail) throw new AuthError('That account was not found.', 404, 'auth/user-not-found');
  return byEmail;
}
