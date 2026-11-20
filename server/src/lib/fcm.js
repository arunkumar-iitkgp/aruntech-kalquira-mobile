import { firebaseProjectId } from './config.js';
import { HttpError } from './errors.js';
import { googleAccessToken, googleFetch } from './google.js';

/**
 * Firebase Cloud Messaging over its HTTP v1 API. Workers have no disk, so this
 * replaces `firebase-admin/messaging`, which also cannot run in an isolate.
 */

const SCOPE = ['https://www.googleapis.com/auth/firebase.messaging'];

const INVALID_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

const mapErrorCode = (status, body) => {
  const raw = body?.error?.status ?? '';
  if (status === 404 || raw === 'NOT_FOUND' || raw === 'UNREGISTERED') {
    return 'messaging/registration-token-not-registered';
  }
  if (status === 400 || raw === 'INVALID_ARGUMENT') return 'messaging/invalid-argument';
  return `messaging/${raw || status}`;
};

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
            error: {
              code: mapErrorCode(response.status, body),
              message: body?.error?.message ?? `FCM responded ${response.status}.`,
              invalid: INVALID_CODES.has(mapErrorCode(response.status, body)),
            },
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
