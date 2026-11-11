import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMessaging } from 'firebase-admin/messaging';
import { adminApp } from './firebase.mjs';

/**
 * Owner device tokens for request alerts.
 *
 * Tokens are registered by an owner account, sent through Firebase Cloud
 * Messaging with the same service account used for the premium claims, and kept
 * in a small JSON file so they survive a server restart. A host with an
 * ephemeral disk loses the file, but the owner's app re-registers its token the
 * next time it opens.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const TOKENS_FILE = process.env.PUSH_TOKENS_FILE
  ? path.resolve(process.env.PUSH_TOKENS_FILE)
  : path.join(here, 'data', 'push-tokens.json');

const MAX_CHUNK = 500;
const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

let tokens = null;

function load() {
  if (tokens) return tokens;
  try {
    const raw = JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));
    tokens = new Map(Object.entries(raw));
  } catch {
    tokens = new Map();
  }
  return tokens;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(TOKENS_FILE), { recursive: true });
    fs.writeFileSync(TOKENS_FILE, JSON.stringify(Object.fromEntries(load()), null, 2));
  } catch (error) {
    console.error('push token save failed', error.message);
  }
}

export function addPushToken(token, platform = 'unknown') {
  const value = String(token ?? '').trim();
  if (!value) return 0;
  const all = load();
  all.set(value, { platform, at: Date.now() });
  save();
  return all.size;
}

export function removePushToken(token) {
  const all = load();
  if (all.delete(String(token ?? '').trim())) save();
  return all.size;
}

export function pushTokenCount() {
  return load().size;
}

/**
 * Tells every registered owner device that someone asked for a class.
 * Never throws: a push failure must not fail the user's request.
 */
export async function notifyOwnersOfRequest({ email, grade, plan = 'class', requestedAt }) {
  const all = load();
  if (all.size === 0) return { sent: 0, devices: 0 };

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

  const tokens = [...all.keys()];
  let sent = 0;

  try {
    for (let index = 0; index < tokens.length; index += MAX_CHUNK) {
      const batch = tokens.slice(index, index + MAX_CHUNK);
      const result = await getMessaging(adminApp()).sendEachForMulticast({
        ...message,
        tokens: batch,
      });

      result.responses.forEach((response, position) => {
        if (response.success) {
          sent += 1;
          return;
        }
        if (INVALID_TOKEN_CODES.has(response.error?.code)) {
          all.delete(batch[position]);
        } else {
          console.error(
            'push send failed',
            response.error?.code ?? 'unknown',
            response.error?.message ?? '',
          );
        }
      });
    }
    save();
    return { sent, devices: all.size, requestedAt };
  } catch (error) {
    console.error('push notification failed', error.message);
    return { sent, devices: all.size, error: error.message };
  }
}
