import assert from 'node:assert/strict';
import test from 'node:test';
import { recordConsent } from '../src/consent.js';
import { securityEventFor } from '../src/lib/security.js';

test('a consent receipt needs a dated notice version', async () => {
  await assert.rejects(
    () => recordConsent('user-1', { noticeVersion: 'latest', scope: ['account-setup'] }),
    /notice version/,
  );
});

test('a consent receipt needs a known scope', async () => {
  await assert.rejects(
    () => recordConsent('user-1', { noticeVersion: '2026-11-29', scope: ['advertising'] }),
    /consent scope/,
  );
});

test('failed requests map to the audit event incident response expects', () => {
  assert.equal(securityEventFor(401, null), 'authentication_failed');
  assert.equal(securityEventFor(403, null), 'authorization_failed');
  assert.equal(securityEventFor(429, null), 'rate_limited');
  assert.equal(securityEventFor(400, 'invalid_signature'), 'invalid_signature');
  assert.equal(securityEventFor(500, null), 'server_error');
  // A normal validation error is not a security event.
  assert.equal(securityEventFor(400, null), null);
});
