import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyFcmError } from '../src/lib/fcm.js';
import {
  addPushToken,
  buildRequestNotification,
  deviceId,
  notifyOwnersOfRequest,
  removePushTokensForUser,
  sendTestNotification,
} from '../src/push.js';

/** A Firestore-shaped collection that records writes and deletions. */
function fakeStore(initial = []) {
  const docs = new Map(initial.map((device) => [device.id ?? deviceId(device.token), device]));
  const state = { deleted: [], writes: [] };

  const collection = {
    get: async () => ({
      docs: [...docs.entries()].map(([id, device]) => ({ id, data: () => device })),
    }),
    doc: (id) => ({
      set: async (data, options) => {
        state.writes.push({ id, data, options });
        docs.set(id, { ...docs.get(id), ...data });
      },
      delete: async () => {
        state.deleted.push(id);
        docs.delete(id);
      },
    }),
  };

  return { collection, state, docs };
}

/** Runs a block with `console.error` silenced, for the expected-failure cases. */
async function quietly(work) {
  const original = console.error;
  console.error = () => {};
  try {
    return await work();
  } finally {
    console.error = original;
  }
}

test('the request message carries only string data fields', () => {
  const message = buildRequestNotification({ email: 'parent@example.com', grade: 3, plan: 'class' });

  assert.equal(message.notification.title, 'New Class 3 access request');
  assert.equal(
    message.notification.body,
    'parent@example.com asked for Class 3 access. Tap to review.',
  );
  assert.equal(message.data.url, '/requests');
  assert.equal(message.data.type, 'access_request');
  assert.equal(message.data.grade, '3');
  assert.equal(message.android.notification.channelId, 'owner-requests');

  for (const value of Object.values(message.data)) {
    assert.equal(typeof value, 'string');
  }
});

test('a full-access request omits the grade and names the sender fallback', () => {
  const message = buildRequestNotification({ email: null, grade: null, plan: 'full' });

  assert.equal(message.notification.body, 'A user asked for full access. Tap to review.');
  assert.equal(message.data.grade, undefined);
  assert.equal(message.data.plan, 'full');
});

test('only tokens FCM reports as dead are deleted', async () => {
  const store = fakeStore([{ token: 'tok-a' }, { token: 'tok-b' }, { token: 'tok-c' }]);
  let delivered = null;

  const send = async (tokens, message) => {
    delivered = message;
    return tokens.map((token) => {
      if (token === 'tok-a') return { success: true, token };
      if (token === 'tok-b') {
        return {
          success: false,
          token,
          error: {
            code: 'messaging/registration-token-not-registered',
            message: 'Requested entity was not found.',
            invalid: true,
          },
        };
      }
      return {
        success: false,
        token,
        error: { code: 'messaging/UNAVAILABLE', message: 'Try again.', invalid: false },
      };
    });
  };

  const result = await quietly(() =>
    notifyOwnersOfRequest(
      { email: 'parent@example.com', grade: 2, plan: 'class', requestedAt: 123 },
      { collection: store.collection, send },
    ),
  );

  assert.equal(result.sent, 1);
  assert.equal(result.requestedAt, 123);
  assert.deepEqual(store.state.deleted, [deviceId('tok-b')]);
  assert.equal(store.docs.has(deviceId('tok-a')), true);
  assert.equal(store.docs.has(deviceId('tok-c')), true);
  assert.deepEqual(delivered.data, {
    url: '/requests',
    type: 'access_request',
    plan: 'class',
    grade: '2',
  });
});

test('a sender that throws never escapes to the caller', async () => {
  const store = fakeStore([{ token: 'tok-a' }]);

  const result = await quietly(() =>
    notifyOwnersOfRequest(
      { email: 'parent@example.com', plan: 'full' },
      {
        collection: store.collection,
        send: async () => {
          throw new Error('token endpoint down');
        },
      },
    ),
  );

  assert.equal(result.sent, 0);
  assert.equal(result.devices, 0);
  assert.match(result.error, /token endpoint down/);
  assert.deepEqual(store.state.deleted, []);
});

test('a test notification reports delivery and prunes dead tokens', async () => {
  const store = fakeStore([{ token: 'tok-a' }, { token: 'tok-b' }]);
  let delivered = null;

  const result = await quietly(() =>
    sendTestNotification({
      collection: store.collection,
      send: async (tokens, message) => {
        delivered = message;
        return tokens.map((token) =>
          token === 'tok-a'
            ? { success: true, token }
            : {
                success: false,
                token,
                error: {
                  code: 'messaging/registration-token-not-registered',
                  message: 'Requested entity was not found.',
                  invalid: true,
                },
              },
        );
      },
    }),
  );

  assert.equal(result.sent, 1);
  assert.equal(result.devices, 1);
  assert.deepEqual(store.state.deleted, [deviceId('tok-b')]);
  assert.equal(delivered.data.type, 'test');
  assert.equal(delivered.data.url, '/admin');
});

test('a test notification with no registered devices sends nothing', async () => {
  let called = false;

  const result = await sendTestNotification({
    collection: fakeStore().collection,
    send: async () => {
      called = true;
      return [];
    },
  });

  assert.deepEqual(result, { sent: 0, devices: 0 });
  assert.equal(called, false);
});

test('FCM error classification prunes dead tokens but not bad payloads', () => {
  const missing = classifyFcmError(404, {
    error: { status: 'NOT_FOUND', message: 'Requested entity was not found.' },
  });
  assert.equal(missing.code, 'messaging/registration-token-not-registered');
  assert.equal(missing.invalid, true);

  const badToken = classifyFcmError(400, {
    error: {
      status: 'INVALID_ARGUMENT',
      message: 'The registration token is not a valid FCM registration token',
    },
  });
  assert.equal(badToken.code, 'messaging/invalid-argument');
  assert.equal(badToken.invalid, true);

  const badPayload = classifyFcmError(400, {
    error: { status: 'INVALID_ARGUMENT', message: 'Invalid JSON payload received.' },
  });
  assert.equal(badPayload.invalid, false);

  const outage = classifyFcmError(503, {
    error: { status: 'UNAVAILABLE', message: 'The service is currently unavailable.' },
  });
  assert.equal(outage.code, 'messaging/UNAVAILABLE');
  assert.equal(outage.invalid, false);
});

test('a token is stored with the account and platform that registered it', async () => {
  const store = fakeStore();

  const count = await addPushToken('tok-a', {
    platform: 'android',
    uid: 'owner-1',
    email: 'Owner@Example.com',
    collection: store.collection,
  });

  assert.equal(count, 1);
  const [write] = store.state.writes;
  assert.equal(write.id, deviceId('tok-a'));
  assert.deepEqual(write.options, { merge: true });
  assert.equal(write.data.token, 'tok-a');
  assert.equal(write.data.platform, 'android');
  assert.equal(write.data.uid, 'owner-1');
  assert.equal(write.data.email, 'owner@example.com');
});

test('deleting an account removes every device it registered', async () => {
  const store = fakeStore([
    { token: 'tok-a', uid: 'user-1' },
    { token: 'tok-b', uid: 'user-2' },
    { token: 'tok-c' },
  ]);

  const remaining = await removePushTokensForUser('user-1', { collection: store.collection });

  assert.equal(remaining, 2);
  assert.equal(store.docs.has(deviceId('tok-a')), false);
  assert.equal(store.docs.has(deviceId('tok-b')), true);
  assert.equal(store.docs.has(deviceId('tok-c')), true);
});
