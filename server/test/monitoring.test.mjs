import assert from 'node:assert/strict';
import test from 'node:test';
import { captureException, scrubText, scrubValue } from '../src/lib/monitoring.js';
import { configure } from '../src/lib/config.js';

test('scrubText removes emails, bearers, payment keys and signed URLs', () => {
  const scrubbed = scrubText(
    'parent@example.com failed with Bearer abc.def.ghi, rzp_live_FAKE, ' +
      'and https://x.test/verify?token=secret-value&ok=1',
  );

  assert.equal(scrubbed.includes('parent@example.com'), false);
  assert.equal(scrubbed.includes('abc.def.ghi'), false);
  assert.equal(scrubbed.includes('FAKE'), false);
  assert.equal(scrubbed.includes('secret-value'), false);
  assert.match(scrubbed, /\[email\]/);
  assert.match(scrubbed, /Bearer \[redacted\]/);
  assert.match(scrubbed, /token=\[redacted\]/);
});

test('scrubValue redacts sensitive keys at every depth', () => {
  const safe = scrubValue({
    route: '/api/play/verify',
    uid: 'user-1',
    email: 'parent@example.com',
    header: { authorization: 'Bearer abc', accept: 'application/json' },
    nested: [{ password: 'hunter2', note: 'call +91 99999 99999' }],
  });

  assert.equal(safe.route, '/api/play/verify');
  assert.equal(safe.uid, 'user-1');
  assert.equal(safe.email, '[redacted]');
  assert.equal(safe.header.authorization, '[redacted]');
  assert.equal(safe.header.accept, 'application/json');
  assert.equal(safe.nested[0].password, '[redacted]');
});

test('no DSN means no outbound request', async () => {
  let calls = 0;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('', { status: 200 });
  };
  console.error = () => {};
  configure({});

  try {
    captureException(new Error('local only'), { route: '/health' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});

test('captureException sends a scrubbed event with environment and release', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response('', { status: 200 });
  };
  console.error = () => {};
  configure({
    SENTRY_DSN: 'https://public@example.sentry.test/42',
    ENVIRONMENT: 'production',
    APP_RELEASE: '1.2.3',
  });

  try {
    const eventId = captureException(new Error('payment for parent@example.com failed'), {
      route: '/api/play/verify',
      tags: { email: 'parent@example.com', plan: 'family_annual' },
      uid: 'user-1',
    });
    assert.equal(typeof eventId, 'string');

    // The reporter is intentionally fire-and-forget; let its promise settle.
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(calls.length, 1);
    assert.match(String(calls[0].url), /example\.sentry\.test\/api\/42\/envelope/);
    const payload = JSON.parse(String(calls[0].init.body).split('\n')[2]);
    assert.equal(payload.environment, 'production');
    assert.equal(payload.release, '1.2.3');
    assert.equal(payload.message.includes('parent@example.com'), false);
    assert.equal(payload.tags.email, '[redacted]');
    assert.equal(payload.tags.plan, 'family_annual');
    assert.equal(JSON.stringify(payload).includes('parent@example.com'), false);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    configure({});
  }
});
