import crypto from 'node:crypto';
import { firestore } from './lib/firestore.js';
import { sendEach } from './lib/fcm.js';

/**
 * Owner device tokens for request alerts.
 *
 * A Worker has no filesystem, so tokens live in the `pushDevices` Firestore
 * collection, one document per token (id = sha256 of the token, which keeps the
 * document id short and avoids putting the token in a path). Tokens are
 * registered by an owner account and removed when FCM reports them invalid.
 */
const COLLECTION = 'pushDevices';
const MAX_CHUNK = 500;

const deviceId = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

const devices = () => firestore().collection(COLLECTION);

async function allDevices() {
  const snapshot = await devices().get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

export async function addPushToken(token, platform = 'unknown') {
  const value = String(token ?? '').trim();
  if (!value) return 0;

  await devices()
    .doc(deviceId(value))
    .set({ token: value, platform, at: Date.now() }, { merge: true });

  return (await allDevices()).length;
}

export async function removePushToken(token) {
  const value = String(token ?? '').trim();
  if (value) await devices().doc(deviceId(value)).delete().catch(() => {});
  return (await allDevices()).length;
}

export async function pushTokenCount() {
  return (await allDevices()).length;
}

/**
 * Tells every registered owner device that someone asked for a class.
 * Never throws: a push failure must not fail the user's request.
 */
export async function notifyOwnersOfRequest({ email, grade, plan = 'class', requestedAt }) {
  try {
    const registered = await allDevices();
    if (registered.length === 0) return { sent: 0, devices: 0 };

    const label = plan === 'full' || !grade ? 'full access' : `Class ${grade} access`;
    const message = {
      notification: {
        title: `New ${label} request`,
        body: `${email ?? 'A user'} asked for ${label}. Tap to review.`,
      },
      data: { url: '/requests' },
      android: {
        priority: 'high',
        notification: { channelId: 'owner-requests', sound: 'default' },
      },
    };

    const tokens = registered.map((device) => device.token).filter(Boolean);
    let sent = 0;

    for (let index = 0; index < tokens.length; index += MAX_CHUNK) {
      const batch = tokens.slice(index, index + MAX_CHUNK);
      const responses = await sendEach(batch, message);

      for (const response of responses) {
        if (response.success) {
          sent += 1;
          continue;
        }
        if (response.error?.invalid) {
          await devices().doc(deviceId(response.token)).delete().catch(() => {});
        } else {
          console.error(
            'push send failed',
            response.error?.code ?? 'unknown',
            response.error?.message ?? '',
          );
        }
      }
    }

    return { sent, devices: (await allDevices()).length, requestedAt };
  } catch (error) {
    console.error('push notification failed', error.message);
    return { sent: 0, devices: 0, error: error.message };
  }
}
