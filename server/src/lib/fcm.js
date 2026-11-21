import { firebaseProjectId } from './config.js';
import { HttpError } from './errors.js';
import { googleAccessToken, googleFetch } from './google.js';

/**
 * Firebase Cloud Messaging over its HTTP v1 API. Workers have no disk, so this
 * replaces `firebase-admin/messaging`, which also cannot run in an isolate.
 */

const SCOPE = ['https://www.googleapis.com/auth/firebase.messaging'];

// A malformed payload is also INVALID_ARGUMENT, so only treat it as a dead
// token when FCM's own message says the token is the problem.
const TOKEN_HINT = /registration[- ]token|device token/i;

/**
 * Turns an HTTP v1 error into a code the caller can log, plus `invalid`, which
 * means the token should be forgotten rather than retried. A quota or server
 * error never marks a token invalid.
 */
export function classifyFcmError(status, body) {
  const raw = body?.error?.status ?? '';
  const detail = body?.error?.message ?? '';

  let code;
  if (status === 404 || raw === 'NOT_FOUND' || raw === 'UNREGISTERED') {
    code = 'messaging/registration-token-not-registered';
  } else if (status === 400 || raw === 'INVALID_ARGUMENT') {
    code = 'messaging/invalid-argument';
  } else {
    code = `messaging/${raw || status}`;
  }

  const invalid =
    code === 'messaging/registration-token-not-registered' ||
    (code === 'messaging/invalid-argument' && TOKEN_HINT.test(detail));

  return { code, invalid, message: detail || `FCM responded ${status}.` };
}

/**
 * Sends one notification to many tokens, one request per token (the HTTP v1 API
 * has no multicast endpoint). Never throws for a single bad token; the caller
 * decides what to prune.
 */
export async function sendEach(tokens, message) {
  const projectId = firebaseProjectId();
  if (!projectId) throw new HttpError('FIREBASE_PROJECT_ID is not configured.', 503);

  const token = await googleAccessToken('FIREBASE_SERVICE_ACCOUNT_JSON', SCOPE);
  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;

  const results = [];
  const batchSize = 10;
  for (let index = 0; index < tokens.length; index += batchSize) {
    const batch = tokens.slice(index, index + batchSize);
    const settled = await Promise.all(
      batch.map(async (deviceToken) => {
        try {
          const { response, body } = await googleFetch(url, {
            method: 'POST',
            token,
            body: { message: { ...message, token: deviceToken } },
          });
          if (response.ok) return { success: true, token: deviceToken };
          return {
            success: false,
            token: deviceToken,
            error: classifyFcmError(response.status, body),
          };
        } catch (error) {
          return {
            success: false,
            token: deviceToken,
            error: { code: 'messaging/unavailable', message: error.message, invalid: false },
          };
        }
      }),
    );
    results.push(...settled);
  }
  return results;
}
