import {
  DEFAULT_TIMEOUT_MS,
  RequestCancelledError,
  RequestNetworkError,
  RequestTimeoutError,
  TIMEOUT_MESSAGE,
  endpointLabel,
  fetchWithTimeout,
  isRequestCancelled,
  requestErrorMessage,
} from './network';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

describe('endpoint labels', () => {
  it('keeps the path and drops the host and signed query string', () => {
    expect(endpointLabel('https://server.test/api/play/verify?token=secret')).toBe(
      '/api/play/verify',
    );
    expect(DEFAULT_TIMEOUT_MS).toBe(30_000);
  });
});

describe('fetchWithTimeout', () => {
  it('clears its timer when the request succeeds', async () => {
    jest.useFakeTimers();
    globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200 }) as Response);

    await fetchWithTimeout('https://server.test/health', {}, { report: false });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('aborts a hanging request after the deadline and clears the timer', async () => {
    jest.useFakeTimers();
    globalThis.fetch = jest.fn(
      (_input: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    ) as unknown as typeof fetch;

    const request = fetchWithTimeout(
      'https://server.test/api/content/papers',
      {},
      { timeoutMs: 50, report: false },
    );
    jest.advanceTimersByTime(51);

    await expect(request).rejects.toBeInstanceOf(RequestTimeoutError);
    await expect(request).rejects.toThrow(TIMEOUT_MESSAGE);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('turns a caller abort into a cancellation, not a crash', async () => {
    const controller = new AbortController();
    globalThis.fetch = jest.fn(
      (_input: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    ) as unknown as typeof fetch;

    const request = fetchWithTimeout(
      'https://server.test/api/content/papers',
      {},
      { signal: controller.signal, report: false },
    );
    controller.abort();

    await expect(request).rejects.toBeInstanceOf(RequestCancelledError);
    expect(isRequestCancelled(new RequestCancelledError())).toBe(true);
    expect(requestErrorMessage(new RequestCancelledError())).toBe('Request cancelled.');
  });

  it('reports a connection failure as a friendly network error', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;

    const request = fetchWithTimeout('https://server.test/api/entitlement', {}, { report: false });
    await expect(request).rejects.toBeInstanceOf(RequestNetworkError);
    await expect(request).rejects.toThrow(/Could not reach the server/i);
  });
});
