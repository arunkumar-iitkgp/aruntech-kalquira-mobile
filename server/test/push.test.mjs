import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyFcmError } from '../src/lib/fcm.js';
import {
  addPushToken,
  buildRequestNotification,
  deviceId,
  filterPushTargets,
  notifyOwnersOfRequest,
  removePushTokensForUser,
  sendPushNotification,
  sendTestNotification,
} from '../src/push.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-11-22T12:00:00Z');

/** A Firestore-shaped collection that records writes and deletions. */
function fakeStore(initial = []) {
  const docs = new Map(initial.map((device) => [device.id ?? deviceId(device.token), device]));
  const state = { deleted: [], writes: [], reads: 0 };

  const collection = {
    get: async () => {
      state.reads += 1;
      return {
        docs: [...docs.entries()].map(([id, device]) => ({ id, data: () => device })),
      };
    },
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

  assert.equal(result.sent, 0);
  assert.equal(result.devices, 0);
  assert.equal(result.pruned, 0);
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

  const saved = await addPushToken('tok-a', {
    platform: 'android',
    uid: 'owner-1',
    email: 'Owner@Example.com',
    collection: store.collection,
  });

  assert.equal(saved, true);
  // Registration must not scan the whole device collection.
  assert.equal(store.state.reads, 0);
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

test('a registration records the account, role, version and last open time', async () => {
  const store = fakeStore();

  await addPushToken('tok-a', {
    platform: 'android',
    uid: 'user-1',
    email: 'Parent@Example.com',
    isOwner: false,
    appVersion: '1.0.4',
    lastOpenedAt: NOW,
    collection: store.collection,
  });

  const [write] = store.state.writes;
  assert.equal(write.data.isOwner, false);
  assert.equal(write.data.appVersion, '1.0.4');
  assert.equal(write.data.lastOpenedAt, NOW);
  assert.equal(typeof write.data.updatedAt, 'number');
  assert.equal(write.data.email, 'parent@example.com');
  assert.equal(write.data.uid, 'user-1');
});

test('all targeting sends to every device, optionally by platform or role', () => {
  const devices = [
    { id: deviceId('tok-owner'), token: 'tok-owner', platform: 'android', isOwner: true },
    { id: deviceId('tok-parent'), token: 'tok-parent', platform: 'android', isOwner: false },
    { id: deviceId('tok-legacy'), token: 'tok-legacy', platform: 'web' },
  ];

  assert.equal(filterPushTargets(devices, { mode: 'all' }).length, 3);
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'all', platform: 'android' }).map((d) => d.token),
    ['tok-owner', 'tok-parent'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'all', role: 'owner' }).map((d) => d.token),
    ['tok-owner', 'tok-legacy'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'all', role: 'user' }).map((d) => d.token),
    ['tok-parent'],
  );
});

test('user targeting matches by uid, email, token or device id', () => {
  const devices = [
    {
      id: deviceId('tok-a'),
      token: 'tok-a',
      uid: 'user-1',
      email: 'parent@example.com',
      isOwner: false,
    },
    {
      id: deviceId('tok-b'),
      token: 'tok-b',
      uid: 'user-2',
      email: 'other@example.com',
      isOwner: false,
    },
  ];

  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', uid: 'user-1' }).map((d) => d.token),
    ['tok-a'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', email: 'OTHER@example.com' }).map((d) => d.token),
    ['tok-b'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', token: 'tok-b' }).map((d) => d.token),
    ['tok-b'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', deviceId: deviceId('tok-a') }).map((d) => d.token),
    ['tok-a'],
  );

  // One free-text value: an email, a 64-hex device id, a long FCM token or a uid.
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', value: 'parent@example.com' }).map((d) => d.token),
    ['tok-a'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', value: deviceId('tok-b') }).map((d) => d.token),
    ['tok-b'],
  );
  const longToken = 'f'.repeat(152);
  assert.deepEqual(
    filterPushTargets(
      [...devices, { id: deviceId(longToken), token: longToken, uid: 'user-3' }],
      { mode: 'user', value: longToken },
    ).map((d) => d.token),
    [longToken],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'user', value: 'user-2' }).map((d) => d.token),
    ['tok-b'],
  );
  assert.deepEqual(filterPushTargets(devices, { mode: 'user', value: 'nobody' }), []);
});

test('inactive targeting uses the last-opened cutoff and keeps malformed timestamps', () => {
  const devices = [
    { id: 'a', token: 'tok-just-opened', lastOpenedAt: NOW - 60 * 1000 },
    { id: 'b', token: 'tok-two-days', lastOpenedAt: NOW - 2 * DAY_MS },
    { id: 'c', token: 'tok-eight-days', lastOpenedAt: NOW - 8 * DAY_MS },
    { id: 'd', token: 'tok-never' },
    { id: 'e', token: 'tok-garbage', lastOpenedAt: 'not a date' },
  ];

  assert.deepEqual(
    filterPushTargets(devices, { mode: 'inactive', days: 7 }, { now: NOW }).map((d) => d.token),
    ['tok-eight-days', 'tok-never', 'tok-garbage'],
  );
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'inactive', days: 1 }, { now: NOW }).map((d) => d.token),
    ['tok-two-days', 'tok-eight-days', 'tok-never', 'tok-garbage'],
  );
  // A missing or nonsense window falls back to a week rather than sending to everyone.
  assert.deepEqual(
    filterPushTargets(devices, { mode: 'inactive' }, { now: NOW }).map((d) => d.token),
    ['tok-eight-days', 'tok-never', 'tok-garbage'],
  );
});

test('a composed send reports delivery, failures and pruned tokens', async () => {
  const store = fakeStore([
    {
      token: 'tok-owner',
      uid: 'owner-1',
      email: 'owner@example.com',
      isOwner: true,
      lastOpenedAt: NOW - 1000,
    },
    {
      token: 'tok-parent',
      uid: 'user-1',
      email: 'parent@example.com',
      isOwner: false,
      lastOpenedAt: NOW - 10 * DAY_MS,
    },
    {
      token: 'tok-dead',
      uid: 'user-2',
      email: 'gone@example.com',
      isOwner: false,
      lastOpenedAt: NOW - 30 * DAY_MS,
    },
  ]);
  let delivered = null;

  const result = await quietly(() =>
    sendPushNotification(
      {
        title: 'New papers are ready',
        body: 'Open Kalquira to try this week\'s practice papers.',
        url: '/requests',
        type: 'announcement',
        target: { mode: 'all' },
      },
      {
        collection: store.collection,
        now: NOW,
        send: async (tokens, message) => {
          delivered = message;
          return tokens.map((token) =>
            token === 'tok-dead'
              ? {
                  success: false,
                  token,
                  error: {
                    code: 'messaging/registration-token-not-registered',
                    message: 'Requested entity was not found.',
                    invalid: true,
                  },
                }
              : { success: true, token },
          );
        },
      },
    ),
  );

  assert.deepEqual(result, {
    ok: true,
    sent: 2,
    failed: 1,
    pruned: 1,
    matchedDevices: 3,
    totalDevices: 3,
    devices: 2,
  });
  assert.deepEqual(store.state.deleted, [deviceId('tok-dead')]);
  assert.equal(delivered.notification.title, 'New papers are ready');
  assert.deepEqual(delivered.data, { url: '/requests', type: 'announcement' });
});

test('a composed send to one account reaches only that device', async () => {
  const store = fakeStore([
    { token: 'tok-a', uid: 'user-1', email: 'one@example.com', isOwner: false },
    { token: 'tok-b', uid: 'user-2', email: 'two@example.com', isOwner: false },
  ]);
  const attempted = [];

  const result = await quietly(() =>
    sendPushNotification(
      { title: 'Hi', body: 'Just for you.', target: { mode: 'user', email: 'two@example.com' } },
      {
        collection: store.collection,
        now: NOW,
        send: async (tokens) => {
          attempted.push(...tokens);
          return tokens.map((token) => ({ success: true, token }));
        },
      },
    ),
  );

  assert.deepEqual(attempted, ['tok-b']);
  assert.equal(result.sent, 1);
  assert.equal(result.matchedDevices, 1);
  assert.deepEqual(store.state.deleted, []);
});

test('a composed send with no matching device never calls FCM', async () => {
  const store = fakeStore([{ token: 'tok-a', uid: 'user-1', email: 'one@example.com' }]);
  let called = false;

  const result = await sendPushNotification(
    { title: 'Hi', body: 'Nobody?', target: { mode: 'user', email: 'missing@example.com' } },
    {
      collection: store.collection,
      now: NOW,
      send: async () => {
        called = true;
        return [];
      },
    },
  );

  assert.equal(called, false);
  assert.equal(result.ok, false);
  assert.equal(result.sent, 0);
  assert.equal(result.matchedDevices, 0);
  assert.equal(result.totalDevices, 1);
});
