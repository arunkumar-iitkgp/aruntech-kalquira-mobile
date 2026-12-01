import { optionalBinding } from './config.js';
import { readEventStore } from './eventStore.js';
import { googleAccessToken, googleFetch } from './google.js';
import { readMaintenance } from './maintenance.js';
import { scrubText } from './monitoring.js';

/**
 * Server-side monitoring summary for the Admin dashboard.
 *
 * Everything external is fetched here, on the Worker, never on the phone: the
 * Sentry auth token stays a Worker secret and the app only ever sees counts,
 * titles and links. Each source fails independently, so Sentry being down does
 * not hide the Worker error log or the Play Console link.
 *
 * Every outbound call has a hard 30-second deadline.
 */

export const OUTBOUND_TIMEOUT_MS = 30_000;

const text = (name) => {
  try {
    return String(optionalBinding(name) ?? '').trim();
  } catch {
    return '';
  }
};

/** `fetch` with a deadline (30 seconds unless the caller asks for less). */
async function fetchWithDeadline(url, init = {}, timeoutMs = OUTBOUND_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { response };
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    return {
      error: timedOut
        ? `The request timed out after ${Math.round(timeoutMs / 1000)} seconds.`
        : 'The request could not be completed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ *
 * Sentry issues
 * ------------------------------------------------------------------ */

const SENTRY_SECRETS = ['SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT'];

const short = (value, limit = 200) =>
  typeof value === 'string' && value ? value.slice(0, limit) : null;

/**
 * Latest unresolved crash groups. Returns `not_configured` when any of the
 * three secrets is missing, and `unavailable` (never a thrown error) when
 * Sentry cannot answer.
 */
export async function sentrySummary({ timeoutMs = OUTBOUND_TIMEOUT_MS } = {}) {
  const missing = SENTRY_SECRETS.filter((name) => !text(name));
  if (missing.length > 0) {
    return {
      status: 'not_configured',
      missingSecrets: missing,
      hint:
        'Set every one of SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT on the Worker ' +
        '(`wrangler secret put <NAME>`) to see live crash counts here.',
      unresolvedCount: null,
      issues: [],
      dashboardUrl: null,
      checkedAt: new Date().toISOString(),
    };
  }

  const base = (text('SENTRY_URL') || 'https://sentry.io').replace(/\/+$/, '');
  const org = encodeURIComponent(text('SENTRY_ORG'));
  const project = encodeURIComponent(text('SENTRY_PROJECT'));
  const url =
    `${base}/api/0/projects/${org}/${project}/issues/` +
    '?query=is%3Aunresolved&sort=date&limit=10&statsPeriod=24h';

  const result = await fetchWithDeadline(
    url,
    {
      headers: {
        Authorization: `Bearer ${text('SENTRY_AUTH_TOKEN')}`,
        Accept: 'application/json',
      },
    },
    timeoutMs,
  );

  if (result.error) {
    return {
      status: 'unavailable',
      error: result.error,
      unresolvedCount: null,
      issues: [],
      dashboardUrl: `${base}/organizations/${org}/issues/?query=is%3Aunresolved`,
      checkedAt: new Date().toISOString(),
    };
  }

  const { response } = result;
  if (!response.ok) {
    return {
      status: 'unavailable',
      error:
        response.status === 401 || response.status === 403
          ? 'Sentry refused the token. Check SENTRY_AUTH_TOKEN and its project access.'
          : `Sentry answered ${response.status}.`,
      unresolvedCount: null,
      issues: [],
      dashboardUrl: `${base}/organizations/${org}/issues/?query=is%3Aunresolved`,
      checkedAt: new Date().toISOString(),
    };
  }

  const list = await response.json().catch(() => null);
  if (!Array.isArray(list)) {
    return {
      status: 'unavailable',
      error: 'Sentry returned an unexpected response.',
      unresolvedCount: null,
      issues: [],
      dashboardUrl: `${base}/organizations/${org}/issues/?query=is%3Aunresolved`,
      checkedAt: new Date().toISOString(),
    };
  }

  const issues = list.slice(0, 10).map((issue) => ({
    id: String(issue?.id ?? ''),
    shortId: short(issue?.shortId, 40),
    title: short(
      scrubText(String(issue?.title ?? issue?.metadata?.value ?? 'Unknown error')),
      200,
    ),
    level: short(issue?.level, 20) ?? 'error',
    count: Number(issue?.count) || 0,
    userCount: Number(issue?.userCount) || 0,
    lastSeen: short(issue?.lastSeen, 40),
    firstSeen: short(issue?.firstSeen, 40),
    // The release that last produced the event, which is what the Admin needs
    // to know before deciding whether to halt traffic.
    release:
      short(issue?.lastRelease?.version, 60) ??
      short(issue?.firstRelease?.version, 60),
    url: short(issue?.permalink, 500),
  }));

  // Sentry includes the total in `x-hits`; a missing header must fall back to
  // the listed count (Number(null) is 0, which would report “no crashes”).
  const hitsHeader = response.headers.get('x-hits');
  const hits = hitsHeader === null ? Number.NaN : Number(hitsHeader);
  return {
    status: 'ok',
    unresolvedCount: Number.isFinite(hits) && hits >= 0 ? hits : issues.length,
    issues,
    dashboardUrl: `${base}/organizations/${org}/issues/?query=is%3Aunresolved`,
    projectUrl: `${base}/organizations/${org}/projects/${project}/`,
    checkedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ *
 * Google Play release + Android vitals link
 * ------------------------------------------------------------------ */

/**
 * The current build label and a direct Android vitals link.
 *
 * Play Console's app URLs need numeric ids, so the link is exactly what the
 * operator configured (`PLAY_CONSOLE_VITALS_URL`) or is built from
 * `PLAY_CONSOLE_DEVELOPER_ID` + `PLAY_CONSOLE_APP_ID`. With neither set the
 * card falls back to the console root and says the deep link is not configured.
 */
export function appReleaseInfo() {
  const version = text('APP_RELEASE') || null;
  const versionCode = text('APP_VERSION_CODE') || null;
  const packageName = text('GOOGLE_PLAY_PACKAGE_NAME') || null;
  const track = text('APP_RELEASE_TRACK') || 'production';

  const direct = text('PLAY_CONSOLE_VITALS_URL');
  const developerId = text('PLAY_CONSOLE_DEVELOPER_ID');
  const appId = text('PLAY_CONSOLE_APP_ID') || packageName;

  let vitalsUrl = direct || null;
  if (!vitalsUrl && developerId && appId) {
    vitalsUrl =
      'https://play.google.com/console/u/0/developers/' +
      `${encodeURIComponent(developerId)}/app/${encodeURIComponent(appId)}/vitals-overview`;
  }

  return {
    version,
    versionCode,
    packageName,
    track,
    // Which production/closed-testing build this Worker is configured for.
    buildLabel: version ? (versionCode ? `${version} (${versionCode})` : version) : null,
    vitalsUrl: vitalsUrl || 'https://play.google.com/console/u/0/developers',
    vitalsLinkConfigured: Boolean(vitalsUrl),
    consoleUrl: 'https://play.google.com/console',
  };
}

/* ------------------------------------------------------------------ *
 * Google Play Developer Reporting API (Android vitals summary)
 * ------------------------------------------------------------------ *
 *
 * Queries the same crash/ANR metric sets Play Console shows. The service
 * account needs the Play Developer Reporting API enabled in its Google Cloud
 * project and "View app information (read-only)" access in Play Console; the
 * existing Play verification key usually already has it, and
 * `PLAY_REPORTING_SERVICE_ACCOUNT_JSON` can supply a dedicated read-only key
 * instead.
 *
 * The response is percentages as a decimal string (`0.08` means 0.08%) and
 * counts as a decimal string. Only the newest day in the window is returned,
 * because that is the number the owner acts on.
 */

const REPORTING_SCOPE = 'https://www.googleapis.com/auth/playdeveloperreporting';
const REPORTING_BASE = 'https://playdeveloperreporting.googleapis.com/v1beta1';
const CRASH_METRICS = ['crashRate', 'userPerceivedCrashRate', 'distinctUsers'];
const ANR_METRICS = ['anrRate', 'userPerceivedAnrRate'];

const reportingAccountName = () =>
  text('PLAY_REPORTING_SERVICE_ACCOUNT_JSON')
    ? 'PLAY_REPORTING_SERVICE_ACCOUNT_JSON'
    : 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON';

const pad2 = (value) => String(value).padStart(2, '0');
const isoDate = (date) =>
  `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;

/**
 * The daily rows to ask for: the eight days up to yesterday in Play's required
 * `America/Los_Angeles` calendar. The final day or two may still be missing
 * while Google finishes aggregation, so a wider window keeps a row available.
 */
function reportingWindow(now = Date.now()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
  const [year, month, day] = today.split('-').map(Number);
  const end = new Date(Date.UTC(year, month - 1, day));
  const start = new Date(end.getTime() - 8 * 86_400_000);
  const at = (date) => ({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    timeZone: { id: 'America/Los_Angeles' },
  });
  return {
    startTime: at(start),
    endTime: at(end),
    startLabel: isoDate(start),
    endLabel: isoDate(end),
  };
}

/** `{ crashRate: 0.08, distinctUsers: 1240 }` from one response row. */
export function metricRowValues(row) {
  const values = {};
  for (const entry of row?.metrics ?? []) {
    const name = entry?.metric;
    if (!name) continue;
    const raw = entry?.decimalValue?.value ?? entry?.int64Value ?? entry?.intValue;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) values[name] = parsed;
  }
  return values;
}

const rowDate = (row) => {
  const time = row?.startTime;
  if (!time || !time.year) return '';
  return `${time.year}-${pad2(time.month ?? 1)}-${pad2(time.day ?? 1)}`;
};

/** The newest row in a metric-set response. */
export function latestMetricsRow(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return [...rows].sort((a, b) => rowDate(b).localeCompare(rowDate(a)))[0];
}

async function queryMetricSet(packageName, metricSet, metrics, window, signal) {
  const token = await googleAccessToken(reportingAccountName(), [REPORTING_SCOPE], {
    signal,
  });
  const { response, body } = await googleFetch(
    `${REPORTING_BASE}/apps/${encodeURIComponent(packageName)}/${metricSet}:query`,
    {
      method: 'POST',
      token,
      signal,
      body: {
        timelineSpec: {
          aggregationPeriod: 'DAILY',
          startTime: window.startTime,
          endTime: window.endTime,
        },
        metrics,
      },
    },
  );

  if (!response.ok) {
    const detail = body?.error?.message ?? `Google answered ${response.status}.`;
    throw new Error(
      scrubText(String(detail)).replace(/\s+/g, ' ').trim().slice(0, 200) ||
        `Google answered ${response.status}.`,
    );
  }
  return latestMetricsRow(body?.rows);
}

const emptyReporting = () => ({
  crashRate: null,
  userPerceivedCrashRate: null,
  anrRate: null,
  userPerceivedAnrRate: null,
  distinctUsers: null,
  periodStart: null,
  periodEnd: null,
});

/**
 * Crash and ANR metrics for the Play vitals card. Never throws: a missing key,
 * an API that is not enabled, or a 30-second timeout each become a status the
 * card can explain while the link and the rest of the page keep working.
 */
export async function playReportingSummary(
  packageName = text('GOOGLE_PLAY_PACKAGE_NAME') || null,
  { timeoutMs = OUTBOUND_TIMEOUT_MS } = {},
) {
  const account = reportingAccountName();
  const accountConfigured = Boolean(
    text('PLAY_REPORTING_SERVICE_ACCOUNT_JSON') || text('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'),
  );

  if (!packageName || !accountConfigured) {
    return {
      status: 'not_configured',
      configured: false,
      ...emptyReporting(),
      hint: !packageName
        ? 'Set GOOGLE_PLAY_PACKAGE_NAME on the Worker to read Android vitals.'
        : 'Add a Play service account (GOOGLE_PLAY_SERVICE_ACCOUNT_JSON or ' +
          'PLAY_REPORTING_SERVICE_ACCOUNT_JSON) with “View app information (read-only)” access.',
    };
  }

  const window = reportingWindow();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const [crash, anr] = await Promise.allSettled([
      queryMetricSet(packageName, 'crashRateMetricSet', CRASH_METRICS, window, controller.signal),
      queryMetricSet(packageName, 'anrRateMetricSet', ANR_METRICS, window, controller.signal),
    ]);

    const crashRow = crash.status === 'fulfilled' ? crash.value : null;
    const anrRow = anr.status === 'fulfilled' ? anr.value : null;

    if (!crashRow && !anrRow) {
      const failure = crash.status === 'rejected' ? crash.reason : anr.reason;
      return {
        status: 'unavailable',
        configured: true,
        ...emptyReporting(),
        error: controller.signal.aborted
          ? `The request timed out after ${Math.round(timeoutMs / 1000)} seconds.`
          : scrubText(String(failure?.message ?? failure ?? 'The Reporting API request failed.'))
              .slice(0, 220),
      };
    }

    const crashValues = metricRowValues(crashRow);
    const anrValues = metricRowValues(anrRow);
    return {
      status: 'ok',
      configured: true,
      crashRate: crashValues.crashRate ?? null,
      userPerceivedCrashRate: crashValues.userPerceivedCrashRate ?? null,
      anrRate: anrValues.anrRate ?? null,
      userPerceivedAnrRate: anrValues.userPerceivedAnrRate ?? null,
      distinctUsers: crashValues.distinctUsers ?? null,
      periodStart: rowDate(crashRow) || rowDate(anrRow) || window.startLabel,
      periodEnd: rowDate(crashRow) || rowDate(anrRow) || window.endLabel,
      partial:
        crash.status === 'rejected' || anr.status === 'rejected' || undefined,
      account: account === 'PLAY_REPORTING_SERVICE_ACCOUNT_JSON' ? 'dedicated' : 'shared',
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ *
 * Summary
 * ------------------------------------------------------------------ */

/**
 * Each source gets a shorter budget than the app's 30-second request deadline,
 * so a hanging third party becomes a status on one card instead of a request
 * timeout for the whole screen.
 */
const SOURCE_TIMEOUT_MS = 12_000;

const emptyCounts = () => ({
  serverErrors: 0,
  authFailures: 0,
  webhookFailures: 0,
  total: 0,
});

/**
 * Never-throwing fallbacks. `getMonitoringSummary` must answer 200 for an owner
 * even if every external source is unavailable; the UI explains each card.
 */
const failedSentry = () => ({
  status: 'unavailable',
  unresolvedCount: null,
  issues: [],
  dashboardUrl: null,
  error: 'The Sentry summary could not be read.',
  checkedAt: new Date().toISOString(),
});

const failedLogs = () => ({
  configured: false,
  degraded: true,
  source: 'unavailable',
  windowHours: 24,
  counts: { last24h: emptyCounts(), last7d: emptyCounts() },
  events: [],
});

const failedMaintenance = () => ({
  enabled: false,
  source: 'unavailable',
  canToggle: false,
  storeAvailable: false,
});

const failedReporting = () => ({
  status: 'unavailable',
  configured: false,
  crashRate: null,
  userPerceivedCrashRate: null,
  anrRate: null,
  userPerceivedAnrRate: null,
  distinctUsers: null,
  periodStart: null,
  periodEnd: null,
  error: 'The Android vitals summary could not be read.',
});

const failedApp = () => ({
  version: null,
  versionCode: null,
  packageName: null,
  track: 'production',
  buildLabel: null,
  vitalsUrl: 'https://play.google.com/console/u/0/developers',
  vitalsLinkConfigured: false,
  consoleUrl: 'https://play.google.com/console',
});

/**
 * A complete, always-valid payload. The route returns this instead of a 500 if
 * the summary itself ever fails, so the Admin screen can still explain which
 * sources are down.
 */
export function fallbackMonitoringSummary() {
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    app: { ...failedApp(), reportingApi: failedReporting() },
    sentry: failedSentry(),
    logs: failedLogs(),
    maintenance: failedMaintenance(),
  };
}

/** One payload for the Admin's System Health screen. */
export async function getMonitoringSummary() {
  let app;
  try {
    app = appReleaseInfo();
  } catch {
    app = failedApp();
  }

  const [sentry, logs, maintenance, reportingApi] = await Promise.all([
    sentrySummary({ timeoutMs: SOURCE_TIMEOUT_MS }).catch(failedSentry),
    readEventStore().catch(failedLogs),
    readMaintenance().catch(failedMaintenance),
    playReportingSummary(app.packageName, { timeoutMs: SOURCE_TIMEOUT_MS }).catch(
      failedReporting,
    ),
  ]);

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    app: { ...app, reportingApi },
    sentry,
    logs,
    maintenance: {
      enabled: Boolean(maintenance?.enabled),
      source: maintenance?.source ?? 'unavailable',
      canToggle: Boolean(maintenance?.canToggle),
    },
  };
}
