import assert from 'node:assert/strict';
import test from 'node:test';
import { configure } from '../src/lib/config.js';
import { readEventStore, recordServerEvent } from '../src/lib/eventStore.js';
import { appReleaseInfo, sentrySummary } from '../src/lib/health.js';
import {
  MAINTENANCE_MESSAGE,
  maintenanceResponse,
  readMaintenance,
  RETRY_AFTER_SECONDS,
  setMaintenance,
} from '../src/lib/maintenance.js';
import { logSecurityEvent } from '../src/lib/security.js';

/** Minimal in-memory stand-in for a KV namespace binding. */
function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    async get(key, type) {
      const raw = values.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) {
      values.set(key, value);
    },
  };
}

test('maintenance mode defaults to off', async () => {
  configure({});
  const status = await readMaintenance();
  assert.equal(status.enabled, false);
  assert.equal(status.source, 'default');
  assert.equal(status.canToggle, false);
});

test('MAINTENANCE_MODE="true" closes the API without KV', async () => {
  configure({ MAINTENANCE_MODE: 'true' });
  const status = await readMaintenance();
  assert.equal(status.enabled, true);
  assert.equal(status.source, 'environment');
});

test('a KV value overrides the environment flag, in both directions', async () => {
  const ADMIN_KV = memoryKv({ 'maintenance-mode': 'true' });
  configure({ ADMIN_KV, MAINTENANCE_MODE: 'false' });
  assert.equal((await readMaintenance()).enabled, true);

  // Turning it ON through the Admin toggle when the env var says false.
  await setMaintenance(true);
  assert.equal((await readMaintenance()).source, 'kv');

  // And OFF again while the env var says true.
  configure({ ADMIN_KV, MAINTENANCE_MODE: 'true' });
  await setMaintenance(false);
  const off = await readMaintenance();
  assert.equal(off.enabled, false);
  assert.equal(off.canToggle, true);
});

test('a toggle reports the saved state even when a KV read is stale', async () => {
  // KV reads can lag behind a write by up to a minute; the switch must not
  // bounce back to the old state after the owner changes it.
  const ADMIN_KV = {
    async get() {
      return 'false';
    },
    async put() {},
  };
  configure({ ADMIN_KV });

  const enabled = await setMaintenance(true);
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.source, 'kv');
  assert.equal(enabled.canToggle, true);

  const disabled = await setMaintenance(false);
  assert.equal(disabled.enabled, false);
});

test('a toggle closes traffic immediately, before KV stops returning the old value', async () => {
  // KV reads can lag behind the write for up to a minute. The emergency switch
  // must block traffic on the Worker that handled it straight away.
  const ADMIN_KV = {
    async get() {
      return 'false';
    },
    async put() {},
  };
  configure({ ADMIN_KV });

  await setMaintenance(true);
  assert.equal((await readMaintenance()).enabled, true);

  await setMaintenance(false);
  assert.equal((await readMaintenance()).enabled, false);
});

test('toggling without the ADMIN_KV namespace explains what to bind', async () => {
  configure({});
  await assert.rejects(() => setMaintenance(true), (error) => {
    assert.equal(error.status, 503);
    assert.equal(error.code, 'not_configured');
    assert.equal(error.binding, 'ADMIN_KV');
    return true;
  });
});

test('the refusal is a 503 the app can recognise', async () => {
  const response = maintenanceResponse();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), String(RETRY_AFTER_SECONDS));
  const body = await response.json();
  assert.deepEqual(body, { maintenance: true, message: MAINTENANCE_MESSAGE });
});

test('the event store counts 5xx, auth and webhook failures', async () => {
  configure({});

  logSecurityEvent('authentication_failed', {
    route: '/api/play/verify',
    method: 'POST',
    status: 401,
  });
  logSecurityEvent('webhook_rejected', {
    route: '/api/webhooks/razorpay',
    method: 'POST',
    status: 401,
    detail: { webhook: 'razorpay' },
  });
  recordServerEvent({
    level: 'error',
    event: 'server_error',
    route: '/api/entitlement',
    method: 'GET',
    status: 500,
    message: 'Firestore answered 500 for parent@example.com',
  });

  const store = await readEventStore();
  assert.equal(store.configured, false);
  assert.equal(store.counts.last24h.authFailures >= 1, true);
  assert.equal(store.counts.last24h.webhookFailures >= 1, true);
  assert.equal(store.counts.last24h.serverErrors >= 1, true);
  assert.equal(store.events.length >= 3, true);

  // Stored entries never carry an email or a request body.
  assert.equal(JSON.stringify(store.events).includes('parent@example.com'), false);
  assert.equal(JSON.stringify(store.events).includes('[email]'), true);
});

test('events persist in KV when the namespace is bound', async () => {
  const ADMIN_KV = memoryKv();
  configure({ ADMIN_KV });
  recordServerEvent({
    event: 'server_error',
    route: '/api/admin/users',
    method: 'GET',
    status: 500,
    message: 'boom',
  });
  // The write is scheduled, not awaited by the caller.
  await new Promise((resolve) => setTimeout(resolve, 20));

  const raw = await ADMIN_KV.get('monitoring:log-store', 'json');
  assert.equal(Array.isArray(raw.events), true);
  assert.equal(raw.events[0].event, 'server_error');

  const store = await readEventStore();
  assert.equal(store.configured, true);
  assert.equal(store.source, 'kv');
  assert.equal(store.counts.last24h.serverErrors >= 1, true);
});

test('Sentry stays not_configured until all three secrets exist', async () => {
  configure({ SENTRY_AUTH_TOKEN: 'token', SENTRY_ORG: 'org' });
  const partial = await sentrySummary();
  assert.equal(partial.status, 'not_configured');
  assert.deepEqual(partial.missingSecrets, ['SENTRY_PROJECT']);
  assert.equal(partial.unresolvedCount, null);
});

test('Sentry falls back to the listed count when x-hits is missing', async () => {
  const originalFetch = globalThis.fetch;
  configure({ SENTRY_AUTH_TOKEN: 'token', SENTRY_ORG: 'org', SENTRY_PROJECT: 'project' });
  globalThis.fetch = async () =>
    new Response(JSON.stringify([{ id: '1', title: 'Boom', count: 3 }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  try {
    const summary = await sentrySummary();
    assert.equal(summary.status, 'ok');
    assert.equal(summary.unresolvedCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
    configure({});
  }
});

test('the Play vitals link is built only from configured ids', () => {
  configure({});
  const bare = appReleaseInfo();
  assert.equal(bare.vitalsLinkConfigured, false);

  configure({
    PLAY_CONSOLE_DEVELOPER_ID: '123456',
    PLAY_CONSOLE_APP_ID: '7890',
    APP_RELEASE: '2.1.0',
    APP_VERSION_CODE: '21',
  });
  const configured = appReleaseInfo();
  assert.equal(configured.vitalsLinkConfigured, true);
  assert.equal(
    configured.vitalsUrl,
    'https://play.google.com/console/u/0/developers/123456/app/7890/vitals-overview',
  );
  assert.equal(configured.buildLabel, '2.1.0 (21)');
});
