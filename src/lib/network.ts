import { detectMaintenanceResponse } from '@/lib/maintenance';
import { reportError } from '@/lib/monitoring';

/**
 * One place for every outbound app request.
 *
 * A hung request must never leave a spinner running forever, so every call gets
 * a default 30-second AbortController deadline. Callers that own a Cancel button
 * pass their own signal; it is combined with the deadline and the timer/listener
 * are always removed when the request settles.
 *
 * Unexpected failures (5xx responses, no connection, a timeout) are reported to
 * Sentry with the endpoint, method, screen and status only. Request bodies,
 * tokens and user identifiers are never attached, and expected 4xx answers are
 * left to the screen that knows what they mean.
 */

export const DEFAULT_TIMEOUT_MS = 30_000;
export const TIMEOUT_MESSAGE =
  'Request took too long. Please check your connection and try again.';
export const OFFLINE_MESSAGE =
  'Could not reach the server. Please check your connection and try again.';

export class RequestTimeoutError extends Error {
  readonly code = 'timeout';

  constructor(message = TIMEOUT_MESSAGE) {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

export class RequestCancelledError extends Error {
  readonly code = 'cancelled';

  constructor(message = 'Request cancelled.') {
    super(message);
    this.name = 'RequestCancelledError';
  }
}

export class RequestNetworkError extends Error {
  readonly code = 'network';
  override readonly cause?: unknown;

  constructor(message = OFFLINE_MESSAGE, cause?: unknown) {
    super(message);
    this.name = 'RequestNetworkError';
    this.cause = cause;
  }
}

export const isRequestCancelled = (error: unknown): boolean =>
  error instanceof RequestCancelledError ||
  // A bare AbortError is treated as a cancellation; timeout/network failures
  // are converted before they reach callers.
  (typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    String((error as { name?: unknown }).name) === 'AbortError');

export const isRequestTimeout = (error: unknown): boolean =>
  error instanceof RequestTimeoutError;

/** A parent-readable message; cancellation is never shown as a crash. */
export function requestErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (error instanceof RequestTimeoutError) return TIMEOUT_MESSAGE;
  if (error instanceof RequestCancelledError) return 'Request cancelled.';
  if (error instanceof RequestNetworkError) return OFFLINE_MESSAGE;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Path only: never log the host or a signed query string. */
export function endpointLabel(input: string): string {
  try {
    return new URL(input).pathname;
  } catch {
    return input.split('?')[0];
  }
}

type ReportingContext = {
  endpoint: string;
  method: string;
  screen?: string;
  status?: number;
};

function reportFailure(
  error: unknown,
  context: ReportingContext,
  severity: 'error' | 'warning',
) {
  const tags: Record<string, string | number> = {
    endpoint: context.endpoint,
    method: context.method,
  };
  if (context.screen) tags.screen = context.screen;
  if (typeof context.status === 'number') tags.status = context.status;

  reportError(error, {
    severity,
    source: 'api',
    tags,
    extra: { endpoint: context.endpoint, method: context.method, status: context.status },
  });
}

export type FetchWithTimeoutOptions = {
  /** Defaults to 30 seconds. */
  timeoutMs?: number;
  /** Caller-owned signal, wired to a Cancel button. */
  signal?: AbortSignal | null;
  endpoint?: string;
  method?: string;
  /** Screen name for Sentry context, e.g. "test-paper". */
  screen?: string;
  /** Set false for best-effort background calls (push registration). */
  report?: boolean;
};

/**
 * `fetch` with a hard deadline, optional cancellation and automatic reporting.
 *
 * Throws `RequestCancelledError` for an intentional abort, `RequestTimeoutError`
 * when the deadline passes, and `RequestNetworkError` when the request never
 * reached the server. HTTP errors are returned to the caller as usual.
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  options: FetchWithTimeoutOptions = {},
): Promise<Response> {
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const endpoint = options.endpoint ?? endpointLabel(input);
  const method = options.method ?? init.method ?? 'GET';
  const externalSignal = options.signal ?? init.signal ?? null;
  const shouldReport = options.report !== false;

  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) onExternalAbort();
    else externalSignal.addEventListener('abort', onExternalAbort);
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });

    // A 503 that says `maintenance: true` is the Worker's maintenance window:
    // the gate needs to know even on a screen that never checks `/config`.
    detectMaintenanceResponse(response);

    // 5xx and throttling/upstream timeouts are unexpected; 4xx is a normal
    // answer the caller already handles (sign-in needed, validation, missing).
    if (response.status >= 500 || response.status === 408 || response.status === 429) {
      if (shouldReport) {
        reportFailure(
          new Error(`API responded ${response.status} at ${endpoint}`),
          { endpoint, method, screen: options.screen, status: response.status },
          response.status >= 500 ? 'error' : 'warning',
        );
      }
    }
    return response;
  } catch (error) {
    if (timedOut) {
      const timeout = new RequestTimeoutError();
      if (shouldReport) {
        reportFailure(timeout, { endpoint, method, screen: options.screen }, 'warning');
      }
      throw timeout;
    }

    if (externallyAborted || controller.signal.aborted) {
      // A user pressing Cancel is not an application error and is not reported.
      throw new RequestCancelledError();
    }

    const network = new RequestNetworkError(OFFLINE_MESSAGE, error);
    if (shouldReport) {
      reportFailure(network, { endpoint, method, screen: options.screen }, 'warning');
    }
    throw network;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
