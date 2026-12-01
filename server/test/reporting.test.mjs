import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { configure } from '../src/lib/config.js';
import {
  fallbackMonitoringSummary,
  getMonitoringSummary,
  latestMetricsRow,
  metricRowValues,
  playReportingSummary,
} from '../src/lib/health.js';

/** A real RSA key so the service-account JWT minting can run in the test. */
const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const serviceAccount = JSON.stringify({
  type: 'service_account',
  client_email: 'reporting@example.iam.gserviceaccount.com',
  private_key: privateKey,
});

const row = (date, metrics) => ({
  aggregationPeriod: 'DAILY',
  startTime: {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    timeZone: { id: 'America/Los_Angeles' },
  },
  metrics: metrics.map(([name, value]) => ({
    metric: name,
    decimalValue: { value: String(value) },
  })),
});

test('metric rows map decimal strings and the newest day wins', () => {
  const older = row(new Date(Date.UTC(2026, 10, 28)), [
    ['crashRate', '0.2'],
    ['distinctUsers', '900'],
  ]);
  const newer = row(new Date(Date.UTC(2026, 10, 29)), [
    ['crashRate', '0.08'],
    ['userPerceivedCrashRate', '0.05'],
    ['distinctUsers', '1240'],
  ]);

  assert.deepEqual(metricRowValues(newer), {
    crashRate: 0.08,
    userPerceivedCrashRate: 0.05,
    distinctUsers: 1240,
  });
  assert.equal(latestMetricsRow([older, newer]), newer);
  assert.equal(latestMetricsRow([]), null);
});

test('the Reporting API reports not_configured without a service account', async () => {
  configure({ GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app' });
  const summary = await playReportingSummary();
  assert.equal(summary.status, 'not_configured');
  assert.equal(summary.configured, false);
  assert.equal(summary.crashRate, null);
  assert.match(summary.hint, /service account/i);
});

test('crash and ANR rates are queried with the required timeline', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const crashRow = row(new Date(Date.UTC(2026, 10, 29)), [
    ['crashRate', '0.08'],
    ['userPerceivedCrashRate', '0.05'],
    ['distinctUsers', '1240'],
  ]);
  const anrRow = row(new Date(Date.UTC(2026, 10, 29)), [
    ['anrRate', '0.004'],
    ['userPerceivedAnrRate', '0.002'],
  ]);

  configure({
    GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app',
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: serviceAccount,
  });

  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    calls.push({ href, init });
    if (href.includes('oauth2.googleapis.com')) {
      return new Response(JSON.stringify({ access_token: 'test-token', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({ rows: [href.includes('crashRateMetricSet') ? crashRow : anrRow] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const summary = await playReportingSummary('com.example.app');
    assert.equal(summary.status, 'ok');
    assert.equal(summary.crashRate, 0.08);
    assert.equal(summary.userPerceivedCrashRate, 0.05);
    assert.equal(summary.anrRate, 0.004);
    assert.equal(summary.userPerceivedAnrRate, 0.002);
    assert.equal(summary.distinctUsers, 1240);
    assert.equal(summary.periodStart, '2026-11-29');
    assert.equal(summary.account, 'shared');

    const crashCall = calls.find((call) => call.href.includes('crashRateMetricSet'));
    assert.ok(crashCall, 'the crash metric set was queried');
    assert.match(crashCall.href, /apps\/com\.example\.app\/crashRateMetricSet:query/);
    assert.equal(crashCall.init.method, 'POST');
    const body = JSON.parse(crashCall.init.body);
    assert.equal(body.timelineSpec.aggregationPeriod, 'DAILY');
    assert.equal(body.timelineSpec.startTime.timeZone.id, 'America/Los_Angeles');
    assert.deepEqual(body.metrics, ['crashRate', 'userPerceivedCrashRate', 'distinctUsers']);
    assert.equal(String(crashCall.init.headers.Authorization), 'Bearer test-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the summary still answers when every source is unconfigured', async () => {
  configure({});
  const summary = await getMonitoringSummary();
  assert.equal(summary.ok, true);
  assert.equal(summary.sentry.status, 'not_configured');
  assert.equal(summary.app.reportingApi.status, 'not_configured');
  assert.equal(summary.logs.configured, false);
  assert.equal(summary.maintenance.enabled, false);
});

test('the emergency fallback is still a complete, explainable summary', () => {
  const summary = fallbackMonitoringSummary();
  assert.equal(summary.ok, true);
  assert.equal(summary.sentry.status, 'unavailable');
  assert.equal(summary.app.reportingApi.status, 'unavailable');
  assert.equal(summary.logs.configured, false);
  assert.equal(summary.maintenance.enabled, false);
  assert.deepEqual(summary.logs.counts.last24h, {
    serverErrors: 0,
    authFailures: 0,
    webhookFailures: 0,
    total: 0,
  });
});

test('a broken Play service account only degrades the vitals card', async () => {
  configure({
    GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app',
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: 'not-json',
  });

  const summary = await getMonitoringSummary();
  assert.equal(summary.ok, true);
  assert.equal(summary.app.reportingApi.status, 'unavailable');
  assert.equal(summary.sentry.status, 'not_configured');
  assert.equal(Array.isArray(summary.logs.events), true);
});

test('a refused Reporting API call becomes an explained unavailable status', async () => {
  const originalFetch = globalThis.fetch;
  configure({
    GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app',
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: serviceAccount,
  });

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        error: {
          code: 403,
          message: 'The caller does not have permission to read app information.',
        },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );

  try {
    const summary = await playReportingSummary('com.example.app');
    assert.equal(summary.status, 'unavailable');
    assert.match(summary.error, /permission/i);
    assert.equal(summary.crashRate, null);
  } finally {
    globalThis.fetch = originalFetch;
    configure({});
  }
});
