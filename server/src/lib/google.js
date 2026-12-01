import crypto from 'node:crypto';
import { serviceAccount } from './config.js';
import { HttpError } from './errors.js';

/**
 * Google service-account OAuth, implemented with the same signed-JWT flow as
 * `google-auth-library` so no Node-only SDK is needed inside the Worker.
 *
 * Tokens are cached per service account and scope. A Worker isolate is reused
 * for many requests, so this keeps token minting off the hot path.
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const cache = new Map();

const base64url = (value) => Buffer.from(value).toString('base64url');

async function mintAccessToken(account, scopes, signal) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: scopes.join(' '),
      aud: TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  );

  let signature;
  try {
    signature = crypto
      .sign('RSA-SHA256', Buffer.from(`${header}.${claims}`), account.private_key)
      .toString('base64url');
  } catch (error) {
    throw new HttpError(
      `The private key for ${account.client_email} could not be used: ${error.message}`,
      503,
    );
  }

  let response;
  try {
    response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${header}.${claims}.${signature}`,
      }),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    throw new HttpError(`Could not reach Google's token endpoint: ${error.message}`, 502);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.access_token) {
    throw new HttpError(
      body?.error_description ??
        `Google rejected the service account (${response.status}). Check the key and its project access.`,
      502,
    );
  }

  return {
    value: body.access_token,
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  };
}

/**
 * An OAuth access token for one of the service accounts.
 *
 * @param {string} accountName binding name, e.g. FIREBASE_SERVICE_ACCOUNT_JSON
 * @param {string[]} scopes OAuth scopes to request
 * @param {{ signal?: AbortSignal }} [options] optional deadline for a cold mint
 */
export async function googleAccessToken(accountName, scopes, { signal } = {}) {
  const key = `${accountName}|${scopes.join(' ')}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;

  const account = serviceAccount(accountName);
  const token = await mintAccessToken(account, scopes, signal);
  cache.set(key, token);
  return token.value;
}

/** Authenticated JSON request against a Google API. */
export async function googleFetch(
  url,
  { method = 'GET', body = null, token, headers = {}, signal } = {},
) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === null ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === null ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    throw new HttpError(`Could not reach Google: ${error.message}`, 502);
  }

  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  return { response, body: parsed, text };
}
