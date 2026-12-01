/**
 * Structured error logging and crash reporting for the app.
 *
 * Three things happen for every captured failure:
 *
 *   1. one JSON line on the console (visible in Metro and in a device log),
 *   2. a small in-memory breadcrumb trail so the next report has context,
 *   3. a Sentry event through the Envelope API when `EXPO_PUBLIC_SENTRY_DSN`
 *      is set. That endpoint is plain HTTPS, so no native module and no extra
 *      dependency are needed — the same code runs on Android, iOS and web.
 *
 * `initMonitoring()` installs the global handlers once; the root layout calls
 * it on mount. Transmission is separately consent-gated by
 * `setReportingEnabled()` after sign-in, so a crash is logged but nothing is
 * sent before then. Calling it more than once is safe.
 */

import Constants from 'expo-constants';

const MAX_BREADCRUMBS = 20;
const MAX_EVENTS_PER_SESSION = 40;
const DUPLICATE_WINDOW_MS = 10_000;
const MAX_SCRUB_DEPTH = 6;
const REDACTED = '[redacted]';

type Severity = 'fatal' | 'error' | 'warning' | 'info';

type ReportContext = {
  severity?: Severity;
  source?: string;
  tags?: Record<string, string | number | boolean | null | undefined>;
  extra?: Record<string, unknown>;
};

type Breadcrumb = {
  at: string;
  category: string;
  message: string;
  data?: Record<string, unknown>;
};

const breadcrumbs: Breadcrumb[] = [];
const seen = new Map<string, number>();
let installed = false;
let capturedCount = 0;
/**
 * Sending is consent-gated: handlers are installed at launch so a crash is
 * seen, but no event leaves the device until the parent has signed in.
 */
let reportingEnabled = false;

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN ?? '';

/**
 * A release label is only useful if it identifies the build. Prefer the
 * explicit `EXPO_PUBLIC_APP_RELEASE` (set by EAS/release builds), then fall
 * back to the version and Android version code that Expo already knows.
 */
const configuredRelease = process.env.EXPO_PUBLIC_APP_RELEASE ?? '';
const nativeVersion = Constants.expoConfig?.version ?? '';
const nativeBuild = Constants.expoConfig?.android?.versionCode;
const release =
  configuredRelease ||
  (nativeVersion ? `${nativeVersion}${nativeBuild ? ` (${nativeBuild})` : ''}` : '');
const environment = process.env.EXPO_PUBLIC_ENVIRONMENT ?? (__DEV__ ? 'development' : 'production');

const randomId = () => {
  let id = '';
  for (let index = 0; index < 32; index += 1) {
    id += Math.floor(Math.random() * 16).toString(16);
  }
  return id;
};

function parseDsn() {
  if (!dsn) return null;
  try {
    const url = /^https?:\/\//.test(dsn) ? new URL(dsn) : new URL(`https://${dsn}`);
    const projectId = url.pathname.replace(/^\/+/, '').split('/').pop();
    if (!projectId || !url.username) return null;
    return {
      dsn,
      publicKey: url.username,
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

const parsed = parseDsn();

/**
 * Removes personal data and credentials from a string before it reaches a log
 * or Sentry. The app never needs to transmit an email, a bearer token or a
 * payment key to diagnose a crash.
 */
export function scrubText(value: string): string {
  return value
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

/** Keys whose values are personal data or a credential. */
const SENSITIVE_KEY =
  /email|phone|mobile|token|secret|password|passwd|authorization|cookie|otp|pin|dsn|api[_-]?key|private[_-]?key/i;

/**
 * Recursively scrubs an event payload without walking an unbounded object. The
 * depth and collection caps keep a hostile or cyclic value from stalling the
 * reporter; a cycle simply becomes a string at the depth limit.
 */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_SCRUB_DEPTH) return '[truncated]';
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) => scrubValue(entry, depth + 1));
  }
  if (value && typeof value === 'object') {
    const safe: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value).slice(0, 100)) {
      safe[key] = SENSITIVE_KEY.test(key) ? REDACTED : scrubValue(entry, depth + 1);
    }
    return safe;
  }
  return value;
}

const normalise = (error: unknown) => {
  if (error instanceof Error) {
    return { type: error.name || 'Error', value: error.message || String(error), stack: error.stack ?? null };
  }
  if (typeof error === 'string') return { type: 'Message', value: error, stack: null };
  try {
    return { type: 'Object', value: JSON.stringify(error), stack: null };
  } catch {
    return { type: 'Object', value: String(error), stack: null };
  }
};

async function sendToSentry(
  eventId: string,
  severity: Severity,
  message: string,
  detail: ReturnType<typeof normalise>,
  context: ReportContext,
) {
  if (!parsed || !reportingEnabled) return;
  if (capturedCount >= MAX_EVENTS_PER_SESSION) return;
  capturedCount += 1;

  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: severity === 'fatal' ? 'fatal' : severity,
    message: scrubText(message),
    logger: 'kalquira-app',
    environment,
    release: release || undefined,
    sdk: { name: 'kalquira-app', version: '1.0' },
    tags: scrubValue({ ...(context.tags ?? {}), source: context.source ?? 'app' }),
    extra: scrubValue({
      ...(context.extra ?? {}),
      stack: detail.stack,
      breadcrumbs,
    }),
    exception: { values: [{ type: detail.type, value: scrubText(detail.value) }] },
  };

  const envelope = [
    JSON.stringify({ event_id: eventId, dsn: parsed.dsn, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: 'event', content_type: 'application/json' }),
    JSON.stringify(event),
  ].join('\n');

  try {
    await fetch(parsed.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=kalquira-app/1.0`,
      },
      body: envelope,
    });
  } catch {
    // Reporting must never break the app it is reporting on.
  }
}

/** Adds context to the next report (a screen name, a purchase step, …). */
export function addBreadcrumb(category: string, message: string, data?: Record<string, unknown>) {
  breadcrumbs.push({ at: new Date().toISOString(), category, message, data });
  if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs.shift();
}

/**
 * Records one error. Repeated identical errors inside ten seconds are logged
 * once, so a double-tapped button cannot flood the reporter.
 */
export function reportError(error: unknown, context: ReportContext = {}) {
  const severity = context.severity ?? 'error';
  const detail = normalise(error);
  const signature = `${detail.type}:${detail.value}:${context.source ?? ''}`;
  const now = Date.now();
  const last = seen.get(signature);

  if (last !== undefined && now - last < DUPLICATE_WINDOW_MS) return null;
  seen.set(signature, now);
  if (seen.size > 100) {
    for (const [key, at] of seen) {
      if (now - at > DUPLICATE_WINDOW_MS) seen.delete(key);
    }
  }

  const eventId = randomId();
  const line = JSON.stringify({
    level: severity,
    message: scrubText(detail.value),
    type: detail.type,
    eventId,
    source: context.source ?? 'app',
    ...(scrubValue(context.tags ?? {}) as Record<string, unknown>),
    ...(release ? { release } : {}),
  });
  if (severity === 'warning' || severity === 'info') console.warn(line);
  else console.error(line);

  void sendToSentry(eventId, severity, detail.value, detail, context);
  return eventId;
}

/** Enables or disables transmission (console logging stays on either way). */
export function setReportingEnabled(enabled: boolean) {
  reportingEnabled = Boolean(enabled);
}

/** A non-throwing anomaly worth seeing in the dashboard. */
export const reportMessage = (message: string, context: ReportContext = {}) =>
  reportError(new Error(message), { ...context, severity: context.severity ?? 'warning' });

type ErrorUtilsLike = {
  getGlobalHandler?: () => (error: Error, isFatal?: boolean) => void;
  setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
};

type HermesRejectionOptions = {
  allRejections?: boolean;
  onUnhandled?: (id: number, rejection: unknown) => void;
  onHandled?: (id: number) => void;
};

type HermesLike = {
  enablePromiseRejectionTracker?: (options: HermesRejectionOptions) => void;
};

/** Windows outside the app, such as a browser extension's content script. */
const EXTENSION_ORIGIN = /(?:chrome|moz|safari-web|ms-browser)-extension:\/\//i;

/**
 * A page's global handlers also see failures thrown by browser extensions that
 * inject scripts into it. Those are not app bugs, so they stay out of the
 * console and the error dashboard instead of drowning the real events.
 */
const fromExtension = (value: unknown) => {
  const text = value instanceof Error ? `${value.stack ?? ''}\n${value.message}` : String(value ?? '');
  return EXTENSION_ORIGIN.test(text);
};

/**
 * Installs the app-wide handlers. Exceptions still reach the previous handler,
 * so the red box in development and the native crash path are unchanged.
 */
export function initMonitoring() {
  if (installed) return;
  installed = true;

  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (errorUtils?.setGlobalHandler) {
    const previous = errorUtils.getGlobalHandler?.();
    errorUtils.setGlobalHandler((error, isFatal) => {
      reportError(error, {
        severity: isFatal ? 'fatal' : 'error',
        source: 'global-handler',
        extra: { isFatal: Boolean(isFatal) },
      });
      if (previous) previous(error, isFatal);
    });
  }

  const target = globalThis as {
    addEventListener?: (type: string, handler: (event: unknown) => void) => void;
  };
  if (target.addEventListener) {
    target.addEventListener('unhandledrejection', (event) => {
      const reason = (event as { reason?: unknown })?.reason;
      if (fromExtension(reason)) return;
      reportError(reason ?? 'Unhandled promise rejection', {
        severity: 'error',
        source: 'unhandled-rejection',
      });
    });
  }

  // Hermes does not implement `addEventListener('unhandledrejection')` on every
  // React Native version. Its own tracker is what makes a forgotten promise
  // visible in production builds, including release builds with no red box.
  const hermes = (globalThis as { HermesInternal?: HermesLike }).HermesInternal;
  hermes?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (id, rejection) => {
      reportError(rejection, {
        severity: 'error',
        source: 'unhandled-rejection',
        tags: { rejectionId: id },
      });
    },
    onHandled: () => {},
  });

  if (release) addBreadcrumb('app', 'session started', { release, environment });
  else addBreadcrumb('app', 'session started', { environment });
}

/** Counters for a diagnostics screen or a support log. */
export const monitoringStatus = () => ({
  sentry: Boolean(parsed),
  captured: capturedCount,
  breadcrumbs: breadcrumbs.length,
});
