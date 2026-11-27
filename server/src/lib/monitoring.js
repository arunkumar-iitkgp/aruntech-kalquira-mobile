import { optionalBinding } from './config.js';

/**
 * Structured error logging and optional Sentry reporting for the Worker.
 *
 * Every failure is written as one JSON line (Cloudflare's `wrangler tail`
 * renders it as fields, and it is easy to grep). When `SENTRY_DSN` is set the
 * same event is sent to Sentry's Envelope API through `fetch` — Workers have no
 * Node HTTP stack, and the official SDK does not run in an isolate.
 *
 * Nothing here reads a secret from source; the DSN is a Worker secret.
 */

const MAX_EVENTS_PER_ISOLATE = 25;
const MAX_SCRUB_DEPTH = 6;
const REDACTED = '[redacted]';
const captured = { events: 0, suppressed: 0 };

/**
 * Removes personal data and credentials before an event reaches Sentry or a
 * log line. The Worker should never transmit a parent's email, a bearer token
 * or a Razorpay key to diagnose a 5xx.
 */
export function scrubText(value) {
  return String(value)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, `$1${REDACTED}`)
    .replace(/\b(rzp_(?:test|live)_)[A-Za-z0-9]+/gi, `$1${REDACTED}`)
    .replace(/\b(AIza)[A-Za-z0-9_-]{10,}/g, `$1${REDACTED}`)
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[token]')
    .replace(
      /([?&](?:token|key|secret|signature|password|api_key)=)[^&\s]+/gi,
      `$1${REDACTED}`,
    );
}

const SENSITIVE_KEY =
  /email|phone|mobile|token|secret|password|passwd|authorization|cookie|otp|pin|dsn|api[_-]?key|private[_-]?key/i;

/** Recursively scrubs an event payload with depth and size caps. */
export function scrubValue(value, depth = 0) {
  if (depth > MAX_SCRUB_DEPTH) return '[truncated]';
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) => scrubValue(entry, depth + 1));
  }
  if (value && typeof value === 'object') {
    const safe = {};
    for (const [key, entry] of Object.entries(value).slice(0, 100)) {
      safe[key] = SENSITIVE_KEY.test(key) ? REDACTED : scrubValue(entry, depth + 1);
    }
    return safe;
  }
  return value;
}

const dsnConfig = () => {
  let raw = '';
  try {
    raw = optionalBinding('SENTRY_DSN');
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const projectId = url.pathname.replace(/^\/+/, '').split('/').pop();
    const publicKey = url.username;
    if (!projectId || !publicKey) return null;
    return {
      url,
      dsn: raw,
      projectId,
      publicKey,
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
};

const release = () => {
  try {
    return optionalBinding('APP_RELEASE') || null;
  } catch {
    return null;
  }
};

const environment = () => {
  try {
    return optionalBinding('ENVIRONMENT') || 'production';
  } catch {
    return 'production';
  }
};

const randomId = () => {
  let id = '';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  for (const byte of bytes) id += byte.toString(16).padStart(2, '0');
  return id;
};

const normalise = (error) => {
  if (error instanceof Error) {
    return {
      type: error.name || 'Error',
      value: error.message || String(error),
      stack: typeof error.stack === 'string' ? error.stack : null,
    };
  }
  return {
    type: 'NonError',
    value: typeof error === 'string' ? error : JSON.stringify(error ?? null),
    stack: null,
  };
};

const describe = (context = {}) => ({
  route: context.route ?? null,
  method: context.method ?? null,
  status: context.status ?? null,
  uid: context.uid ?? null,
  durationMs: typeof context.durationMs === 'number' ? context.durationMs : null,
  ...(context.tags ?? {}),
});

async function sendToSentry(event, error) {
  const config = dsnConfig();
  if (!config) return;
  if (captured.events >= MAX_EVENTS_PER_ISOLATE) {
    captured.suppressed += 1;
    return;
  }
  captured.events += 1;

  const detail = normalise(error);
  const payload = {
    event_id: event.eventId,
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: event.level,
    message: scrubText(event.message),
    logger: 'kalquira-worker',
    environment: environment(),
    release: release(),
    tags: scrubValue(event.context),
    extra: scrubValue({ ...event.context, stack: detail.stack }),
    exception: {
      values: [
        {
          type: detail.type,
          value: scrubText(detail.value),
        },
      ],
    },
  };

  const envelope = [
    JSON.stringify({ event_id: event.eventId, dsn: config.dsn, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: 'event', content_type: 'application/json' }),
    JSON.stringify(payload),
  ].join('\n');

  try {
    await fetch(config.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${config.publicKey}, sentry_client=kalquira-worker/1.0`,
      },
      body: envelope,
    });
  } catch (sendError) {
    console.error(
      JSON.stringify({
        level: 'warn',
        message: 'sentry send failed',
        error: sendError?.message ?? String(sendError),
      }),
    );
  }
}

/**
 * Records one exception: a structured log line plus a Sentry event (when
 * configured). Always returns the event id so a caller can echo it to a client.
 */
export function captureException(error, context = {}) {
  const eventId = randomId();
  const detail = normalise(error);
  const event = {
    eventId,
    level: context.level ?? 'error',
    message: detail.value,
    context: describe(context),
  };

  console.error(
    JSON.stringify({
      level: event.level,
      message: scrubText(detail.value),
      type: detail.type,
      eventId,
      ...scrubValue(event.context),
    }),
  );

  void sendToSentry(event, error);
  return eventId;
}

/** Records a non-throwing anomaly (a slow dependency, a rejected webhook). */
export function captureMessage(message, context = {}) {
  const eventId = randomId();
  const level = context.level ?? 'warning';
  console.warn(
    JSON.stringify({ level, message: scrubText(message), eventId, ...scrubValue(describe(context)) }),
  );
  void sendToSentry(
    { eventId, level: level === 'warning' ? 'warning' : 'info', message, context: describe(context) },
    new Error(message),
  );
  return eventId;
}

/**
 * Heap figures when the runtime exposes them (Node, and the Workers runtime's
 * nodejs_compat build where supported). Cloudflare's own observability remains
 * the source for isolate memory, so a missing sample is not an error.
 */
function memorySample() {
  try {
    if (typeof process !== 'undefined' && typeof process.memoryUsage === 'function') {
      const used = process.memoryUsage();
      return {
        heapUsedMb: Math.round((Number(used.heapUsed) / 1048576) * 10) / 10,
        rssMb: Math.round((Number(used.rss) / 1048576) * 10) / 10,
      };
    }
  } catch {
    // Not exposed in this isolate.
  }
  return {};
}

/** One structured line per request, so slow routes are visible in `tail`. */
export function logRequest({ method, path, status, durationMs, cache }) {
  const slow = durationMs > 1000;
  const line = JSON.stringify({
    level: slow ? 'warn' : 'info',
    message: 'request',
    method,
    path,
    status,
    durationMs: Math.round(durationMs),
    slow: slow || undefined,
    cache: cache ?? undefined,
    ...memorySample(),
  });
  if (slow) console.warn(line);
  else console.log(line);
}

/** Counters exposed by `/health`, useful for spotting an isolate that is full. */
export const monitoringStats = () => ({
  sentry: Boolean(dsnConfig()),
  captured: captured.events,
  suppressed: captured.suppressed,
});
