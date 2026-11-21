import crypto from 'node:crypto';
import { firestore } from './lib/firestore.js';
import { sendEach } from './lib/fcm.js';

/**
 * Owner device tokens for request alerts.
 *
 * A Worker has no filesystem, so tokens live in the `pushDevices` Firestore
 * collection, one document per token (id = sha256 of the token, which keeps the
 * document id short and avoids putting the token in a path). Each document also
 * records which owner account registered it, so a deleted account can take its
 * devices with it. Tokens are removed when FCM reports them invalid.
 */
const COLLECTION = 'pushDevices';
const MAX_CHUNK = 500;

export const deviceId = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

const devices = () => firestore().collection(COLLECTION);

async function allDevices(collection = devices()) {
  const snapshot = await collection.get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

/**
 * Remembers this device for the signed-in owner. Registering the same token
 * twice (every launch) only refreshes its metadata.
 */
export async function addPushToken(
  token,
  { platform = 'unknown', uid = null, email = null, collection = devices() } = {},
) {
  const value = String(token ?? '').trim();
  if (!value) return 0;

  const record = { token: value, platform, at: Date.now() };
  if (uid) record.uid = String(uid);
  if (email) record.email = String(email).toLowerCase();

  await collection.doc(deviceId(value)).set(record, { merge: true });

  return (await allDevices(collection)).length;
}

export async function removePushToken(token, { collection = devices() } = {}) {
  const value = String(token ?? '').trim();
  if (value) await collection.doc(deviceId(value)).delete().catch(() => {});
  return (await allDevices(collection)).length;
}

/** Deletes every token registered by an account (used on account deletion). */
export async function removePushTokensForUser(uid, { collection = devices() } = {}) {
  const value = String(uid ?? '').trim();
  if (!value) return 0;

  const owned = (await allDevices(collection)).filter((device) => device.uid === value);
  await Promise.all(
    owned.map((device) => collection.doc(device.id).delete().catch(() => {})),
  );

  return (await allDevices(collection)).length;
}

export async function pushTokenCount({ collection = devices() } = {}) {
  return (await allDevices(collection)).length;
}

/**
 * The FCM message for a new access request. Every `data` value is a string:
 * the HTTP v1 API rejects numbers and nested objects there.
 */
export function buildRequestNotification({ email, grade, plan = 'class' }) {
  const label = plan === 'full' || !grade ? 'full access' : `Class ${grade} access`;
  const data = { url: '/requests', type: 'access_request', plan: String(plan) };
  if (grade !== null && grade !== undefined && grade !== '') data.grade = String(grade);

  return {
    notification: {
      title: `New ${label} request`,
      body: `${email ?? 'A user'} asked for ${label}. Tap to review.`,
    },
    data,
    android: {
      priority: 'high',
      notification: { channelId: 'owner-requests', sound: 'default' },
    },
  };
}

/**
 * Delivers one message to every token, deleting only the tokens FCM reports as
 * dead. Returns how many deliveries succeeded.
 */
async function deliver(tokens, message, collection, send) {
  let sent = 0;

  for (let index = 0; index < tokens.length; index += MAX_CHUNK) {
    const batch = tokens.slice(index, index + MAX_CHUNK);
    const responses = await send(batch, message);

    for (const response of responses) {
      if (response.success) {
        sent += 1;
        continue;
      }
      if (response.error?.invalid) {
        await collection.doc(deviceId(response.token)).delete().catch(() => {});
      } else {
        console.error(
          'push send failed',
          response.error?.code ?? 'unknown',
          response.error?.message ?? '',
        );
      }
    }
  }

  return sent;
}

/**
 * Tells every registered owner device that someone asked for a class.
 * Never throws: a push failure must not fail the user's request. Tokens FCM
 * reports as unregistered or invalid are deleted; transient failures keep the
 * token for the next request.
 */
export async function notifyOwnersOfRequest(
  { email, grade, plan = 'class', requestedAt },
  { collection = devices(), send = sendEach } = {},
) {
  try {
    const registered = await allDevices(collection);
    if (registered.length === 0) return { sent: 0, devices: 0 };

    const tokens = registered.map((device) => device.token).filter(Boolean);
    const sent = await deliver(
      tokens,
      buildRequestNotification({ email, grade, plan }),
      collection,
      send,
    );

    return { sent, devices: (await allDevices(collection)).length, requestedAt };
  } catch (error) {
    console.error('push notification failed', error.message);
    return { sent: 0, devices: 0, error: error.message };
  }
}

/**
 * A deliberately obvious alert for the owner's Admin screen. Unlike the request
 * alert this one reports configuration failures to the caller, so the button
 * can show what went wrong instead of silently succeeding.
 */
export async function sendTestNotification({ collection = devices(), send = sendEach } = {}) {
  const registered = await allDevices(collection);
  if (registered.length === 0) return { sent: 0, devices: 0 };

  const message = {
    notification: {
      title: 'Test alert from Kalquira',
      body: 'Push delivery reaches this device. Request alerts will arrive here too.',
    },
    data: { url: '/admin', type: 'test' },
    android: {
      priority: 'high',
      notification: { channelId: 'owner-requests', sound: 'default' },
    },
  };

  const tokens = registered.map((device) => device.token).filter(Boolean);
  const sent = await deliver(tokens, message, collection, send);

  return { sent, devices: (await allDevices(collection)).length };
}
