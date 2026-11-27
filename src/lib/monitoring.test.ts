import { monitoringStatus, scrubText, scrubValue } from './monitoring';

describe('sensitive data redaction', () => {
  it('removes emails, bearer tokens, payment keys and signed query values', () => {
    const scrubbed = scrubText(
      'parent@example.com sent Bearer abc.def.ghi with rzp_live_FAKE to ' +
        'https://server.test/verify?token=secret-value&plan=family',
    );

    expect(scrubbed).not.toContain('parent@example.com');
    expect(scrubbed).not.toContain('abc.def.ghi');
    expect(scrubbed).not.toContain('FAKE');
    expect(scrubbed).not.toContain('secret-value');
    expect(scrubbed).toContain('[email]');
    expect(scrubbed).toContain('Bearer [redacted]');
    expect(scrubbed).toContain('plan=family');
  });

  it('redacts sensitive object keys but keeps diagnostic context', () => {
    const safe = scrubValue({
      route: '/api/play/verify',
      uid: 'user-1',
      email: 'parent@example.com',
      headers: { authorization: 'Bearer abc', accept: 'application/json' },
      values: [{ password: 'hunter2', grade: 3 }],
    });

    expect(safe).toMatchObject({
      route: '/api/play/verify',
      uid: 'user-1',
      email: '[redacted]',
      headers: { authorization: '[redacted]', accept: 'application/json' },
      values: [{ password: '[redacted]', grade: 3 }],
    });
  });

  it('caps depth so a cyclic payload cannot stall the reporter', () => {
    const cyclic: Record<string, unknown> = { route: '/x' };
    cyclic.self = cyclic;

    const safe = scrubValue(cyclic) as Record<string, unknown>;
    expect(safe.route).toBe('/x');
    expect(JSON.stringify(safe)).toContain('[truncated]');
  });
});

describe('Sentry no-op behaviour', () => {
  it('reports Sentry as inactive when no DSN is configured', () => {
    // jest runs without EXPO_PUBLIC_SENTRY_DSN, the same as local and CI.
    expect(monitoringStatus().sentry).toBe(false);
  });
});
