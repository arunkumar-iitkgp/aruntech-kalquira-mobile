import crypto from 'node:crypto';
import { firestore } from './lib/firestore.js';
import { sendEach } from './lib/fcm.js';

/**
 * Registered app devices.
 *
 * A Worker has no filesystem, so devices live in the `pushDevices` Firestore
 * collection, one document per token (id = sha256 of the token, which keeps the
 * document id short and avoids putting the token in a path). Each document also
 * records which account registered it, whether that account is an owner, the
 * app version, and when the device last opened the app, so the owner can target
 * all devices, one account/device, or accounts that have gone quiet. Tokens are
 * removed when FCM reports them invalid.
 */
const COLLECTION = 'pushDevices';
const MAX_CHUNK = 500;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_INACTIVE_DAYS = 7;

export const deviceId = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

const devices = () => firestore().collection(COLLECTION);

const text = (value) => String(value ?? '').trim();
const lower = (value) => text(value).toLowerCase();

async function allDevices(collection = devices()) {
  const snapshot = await collection.get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

/**
 * Remembers this device for the signed-in account. Registering the same token
 * twice (every launch) only refreshes its metadata, including `lastOpenedAt`.
 * Returns true when the write was accepted; it deliberately does not count the
 * collection, because a client can register on every launch and that scan is
 * the most expensive part of this route.
 */
export async function addPushToken(
  token,
  {
    platform = 'unknown',
    uid = null,
    email = null,
    isOwner = false,
    appVersion = null,
    lastOpenedAt = Date.now(),
    collection = devices(),
  } = {},
) {
  const value = text(token);
  if (!value) return 0;

  const now = Date.now();
  const openedAt = Number.isFinite(Number(lastOpenedAt)) ? Number(lastOpenedAt) : now;
  const record = {
    token: value,
    platform,
    at: now,
    isOwner: Boolean(isOwner),
    updatedAt: now,
    lastOpenedAt: openedAt,
  };
  if (uid) record.uid = String(uid);
  if (email) record.email = lower(email);
  if (appVersion) record.appVersion = text(appVersion);

  await collection.doc(deviceId(value)).set(record, { merge: true });

  return true;
}

export async function removePushToken(token, { collection = devices() } = {}) {
  const value = text(token);
  if (value) await collection.doc(deviceId(value)).delete().catch(() => {});
  return (await allDevices(collection)).length;
}

/**
 * Removes a device only when the caller's own account registered it, so
 * signing out stops alerts without letting one account delete another's
 * device record mid-session.
 */
export async function removePushTokenForUser(token, uid, { collection = devices() } = {}) {
  const value = text(token);
  if (!value) return (await allDevices(collection)).length;

  const id = deviceId(value);
  const snapshot = await collection.doc(id).get();
  if (snapshot.exists && String(snapshot.data()?.uid ?? '') === String(uid)) {
    await collection.doc(id).delete().catch(() => {});
  }
  return (await allDevices(collection)).length;
}

/** Deletes every token registered by an account (used on account deletion). */
export async function removePushTokensForUser(uid, { collection = devices() } = {}) {
  const value = text(uid);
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
 * Narrows the registered devices to one audience.
 *
 * - `all`      every device, optionally filtered by `platform` or `role`
 *              (`owner` / `user`).
 * - `user`     one account or device, matched by uid, email, token or device id.
 *              A plain `value` is inferred: an email contains `@`, a device id
 *              is 64 hex characters, a long token is the FCM token, otherwise
 *              it is treated as a uid.
 * - `inactive` devices whose `lastOpenedAt` is older than `days`, including
 *              devices with a missing or malformed timestamp.
 */
export function filterPushTargets(devices, target = { mode: 'all' }, { now = Date.now() } = {}) {
  const mode = lower(target?.mode) || 'all';
  const list = Array.isArray(devices) ? devices : [];

  if (mode === 'all') {
    return list.filter((device) => {
      if (target.platform && lower(device.platform) !== lower(target.platform)) return false;
      // Devices registered before `isOwner` existed were owner-only devices.
      if (target.role === 'owner' && device.isOwner === false) return false;
      if (target.role === 'user' && device.isOwner !== false) return false;
      return true;
    });
  }

  if (mode === 'user') {
    let { uid, email, token, deviceId: id, value } = target;
    uid = text(uid);
    email = lower(email);
    token = text(token);
    id = lower(id);

    if (!uid && !email && !token && !id) {
      const raw = text(value);
      if (!raw) return [];
      if (/^[a-f0-9]{64}$/i.test(raw)) id = lower(raw);
      else if (raw.includes('@')) email = lower(raw);
      else if (raw.length >= 40) token = raw;
      else uid = raw;
    }

    return list.filter(
      (device) =>
        (uid && device.uid === uid) ||
        (email && lower(device.email) === email) ||
        (token && device.token === token) ||
        (id && lower(device.id) === id),
    );
  }

  if (mode === 'inactive') {
    const days = Number(target.days);
    const window = Number.isFinite(days) && days > 0 ? days : DEFAULT_INACTIVE_DAYS;
    const cutoff = now - window * DAY_MS;
    return list.filter((device) => {
      const openedAt = Number(device.lastOpenedAt);
      return !Number.isFinite(openedAt) || openedAt <= cutoff;
    });
  }

  return [];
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

/** A message the owner composed in the Admin screen. */
export function buildAdminNotification({
  title,
  body,
  url = '/admin',
  type = 'admin_broadcast',
}) {
  return {
    notification: { title: String(title), body: String(body) },
    data: { url: String(url), type: String(type) },
    android: {
      priority: 'high',
      notification: { channelId: 'owner-requests', sound: 'default' },
    },
  };
}

/**
 * Delivers one message to every token, deleting only the tokens FCM reports as
 * dead. Returns delivery, failure and prune counts.
 */
async function deliver(tokens, message, collection, send) {
  let sent = 0;
  let failed = 0;
  let pruned = 0;

  for (let index = 0; index < tokens.length; index += MAX_CHUNK) {
    const batch = tokens.slice(index, index + MAX_CHUNK);
    const responses = await send(batch, message);

    for (const response of responses) {
      if (response.success) {
        sent += 1;
        continue;
      }
      failed += 1;
      if (response.error?.invalid) {
        try {
          await collection.doc(deviceId(response.token)).delete();
          pruned += 1;
        } catch {
          // The next send retries the same dead token.
        }
      } else {
        console.error(
          'push send failed',
          response.error?.code ?? 'unknown',
          response.error?.message ?? '',
        );
      }
    }
  }

  return { sent, failed, pruned };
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
    const owners = filterPushTargets(registered, { mode: 'all', role: 'owner' });
    if (owners.length === 0) return { sent: 0, devices: 0, requestedAt };

    const tokens = owners.map((device) => device.token).filter(Boolean);
    const { sent, failed, pruned } = await deliver(
      tokens,
      buildRequestNotification({ email, grade, plan }),
      collection,
      send,
    );

    return { sent, failed, pruned, devices: (await allDevices(collection)).length, requestedAt };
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
  const owners = filterPushTargets(registered, { mode: 'all', role: 'owner' });
  if (owners.length === 0) return { sent: 0, devices: 0, failed: 0, pruned: 0 };

  const message = buildAdminNotification({
    title: 'Test alert from Kalquira',
    body: 'Push delivery reaches this device. Request alerts will arrive here too.',
    url: '/admin',
    type: 'test',
  });

  const tokens = owners.map((device) => device.token).filter(Boolean);
  const { sent, failed, pruned } = await deliver(tokens, message, collection, send);

  return { sent, failed, pruned, devices: (await allDevices(collection)).length };
}

/**
 * Sends an owner-composed notification to the chosen audience and reports what
 * happened: `matchedDevices` were selected, `sent` deliveries were accepted by
 * FCM, `failed` were not, and `pruned` dead tokens were deleted.
 */
export async function sendPushNotification(
  { title, body, url, type, target } = {},
  { collection = devices(), send = sendEach, now = Date.now() } = {},
) {
  const registered = await allDevices(collection);
  const matched = filterPushTargets(registered, target, { now });
  const tokens = [...new Set(matched.map((device) => device.token).filter(Boolean))];

  if (tokens.length === 0) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      pruned: 0,
      matchedDevices: 0,
      totalDevices: registered.length,
      devices: registered.length,
    };
  }

  const { sent, failed, pruned } = await deliver(
    tokens,
    buildAdminNotification({ title, body, url, type }),
    collection,
    send,
  );

  return {
    ok: sent > 0,
    sent,
    failed,
    pruned,
    matchedDevices: matched.length,
    totalDevices: registered.length,
    devices: (await allDevices(collection)).length,
  };
}
