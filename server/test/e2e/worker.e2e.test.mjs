import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';
import worker from '../../src/index.js';

/**
 * End-to-end smoke tests for the real Worker fetch handler.
 *
 * The handler is imported and invoked in-process with test bindings, so the
 * suite needs no emulator, Firebase project, Razorpay account, network or
 * wrangler process. It covers routing, CORS, the auth guard and the signed
 * Razorpay webhook path end to end. Authenticated Firestore flows stay in the
 * unit/integration suites, which use fake stores.
 */

const WEBHOOK_SECRET = 'whsec_e2e_test';
const ALLOWED_ORIGIN = 'https://app.example.test';

const env = {
  FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
    type: 'service_account',
    project_id: 'kalquira-test',
    client_email: 'test@kalquira-test.iam.gserviceaccount.com',
    private_key: 'test-only',
  }),
  FIREBASE_API_KEY: 'test-api-key',
  RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
  ALLOWED_ORIGINS: ALLOWED_ORIGIN,
  ENVIRONMENT: 'test',
  APP_RELEASE: 'e2e',
};

const ctx = { waitUntil() {} };

/** The Worker logs a structured line per request; keep the test output clean. */
let restoreConsole;
before(() => {
  restoreConsole = { log: console.log, warn: console.warn, error: console.error };
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
});
after(() => {
  Object.assign(console, restoreConsole);
});

const call = (path, init = {}) =>
  worker.fetch(new Request(`https://worker.test${path}`, init), env, ctx);

test('health is public and reports the runtime without leaking a secret', async () => {
  const response = await call('/health');
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.runtime, 'cloudflare-workers');
  assert.equal(body.store, 'google-play');
  // Operational counters stay behind the owner-only details route.
  assert.equal(body.monitoring, undefined);
  assert.equal(JSON.stringify(body).includes(WEBHOOK_SECRET), false);
});

test('the owner dashboard is served as HTML', async () => {
  const response = await call('/admin');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/);

  const body = await response.text();
  assert.match(body, /kalquira/i);
});

test('an unknown route is a JSON 404', async () => {
  const response = await call('/definitely-not-a-route');
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Not found.' });
});

test('CORS echoes only an allowlisted origin', async () => {
  const allowed = await call('/health', {
    method: 'OPTIONS',
    headers: { Origin: ALLOWED_ORIGIN },
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);

  const blocked = await call('/health', {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example.test' },
  });
  assert.equal(blocked.status, 204);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
});

test('authenticated and owner routes reject a missing bearer token', async () => {
  for (const path of ['/api/admin/users', '/api/payments/razorpay/catalog']) {
    const response = await call(path);
    assert.equal(response.status, 401, path);
    const body = await response.json();
    assert.equal(body.code, 'unauthorized');
    assert.match(body.error, /sign in/i);
  }
});

test('the Razorpay webhook rejects a missing or wrong signature', async () => {
  const missing = await call('/api/webhooks/razorpay', { method: 'POST', body: '{}' });
  assert.equal(missing.status, 400);

  const wrong = await call('/api/webhooks/razorpay', {
    method: 'POST',
    headers: { 'x-razorpay-signature': 'not-the-signature' },
    body: '{}',
  });
  assert.equal(wrong.status, 401);
});

test('a correctly signed, unrecognised webhook is acknowledged and ignored', async () => {
  const rawBody = JSON.stringify({ event: 'order.unknown', payload: {} });
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');

  const response = await call('/api/webhooks/razorpay', {
    method: 'POST',
    headers: { 'x-razorpay-signature': signature },
    body: rawBody,
  });
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.handled, false);
  assert.equal(body.reason, 'ignored_event');
});

test('a signed but malformed webhook body is a 400, not a crash', async () => {
  const rawBody = '{not json';
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');

  const response = await call('/api/webhooks/razorpay', {
    method: 'POST',
    headers: { 'x-razorpay-signature': signature },
    body: rawBody,
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /not JSON/i);
});
