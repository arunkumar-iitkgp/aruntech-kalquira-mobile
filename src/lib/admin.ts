import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import {
  RequestCancelledError,
  RequestTimeoutError,
  fetchWithTimeout,
} from '@/lib/network';
import type { Grade } from '@/theme';

/**
 * Owner-only access management. The server verifies the Firebase ID token and
 * checks the signed-in email against its `OWNER_EMAILS` allowlist, so these
 * calls fail for every normal parent account.
 */
/** What the owner can give or take back: Nursery or one numbered class. */
export type AdminClassTarget = Grade | 'nursery';

export type AdminUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  disabled: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
  /** The resolved plan on the account, as the app sees it. */
  plan: 'free' | 'trial' | 'single_annual' | 'family_annual' | 'lifetime';
  status: 'trial' | 'active' | 'grace' | 'expired' | 'refunded' | 'blocked';
  /** Nursery access, whether from the trial, a pass, or a single-class purchase. */
  nursery: boolean;
  /** The 3-day trial window; null once an account never had one. */
  trial: { startedAt?: string; endsAt?: string } | null;
  expiresAt: string | null;
  /** The full-access plan (Family Pass): every class, one year. */
  premium: boolean;
  fullAccess: boolean;
  fullAccessUntil: number | null;
  premiumUntil: number | null;
  premiumSince: number | null;
  premiumVia: string | null;
  /** Only classes whose one-year access is still running. */
  classAccess: Partial<Record<Grade, number>>;
  unlockedClasses: number[];
  requestStatus: 'none' | 'pending' | 'denied';
  requestedAt: number | null;
  requestedGrade: number | null;
  requestedPlan: 'full' | 'class' | null;
};

export const adminConfigured = paymentServerUrl.length > 0;

/** A failed admin call that kept the HTTP status, so screens can explain it. */
export class AdminRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AdminRequestError';
    this.status = status;
  }
}

async function adminRequest<T>(
  path: string,
  options: RequestInit = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!adminConfigured) {
    throw new Error('Set EXPO_PUBLIC_PAYMENT_SERVER_URL to manage users from the app.');
  }

  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('Please sign in again.');

  const idToken = await user.getIdToken();

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${paymentServerUrl}${path}`,
      {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(options.headers ?? {}),
        },
      },
      { endpoint: path, method: options.method ?? 'GET', screen: 'admin', signal },
    );
  } catch (error) {
    if (error instanceof RequestCancelledError || error instanceof RequestTimeoutError) throw error;
    // Browsers only say "Failed to fetch" when the request never landed: the
    // server is stopped, the address is wrong, or the page is HTTPS and the
    // server is HTTP. Say which address was tried.
    throw new Error(
      `Cannot reach the server at ${paymentServerUrl}. Check the server is running, then reopen this page.`,
    );
  }

  const data = (await response.json().catch(() => null)) as
    | ({ error?: string } & T)
    | null;

  if (!response.ok) {
    throw new AdminRequestError(
      data?.error ?? `Server error (${response.status}).`,
      response.status,
    );
  }
  return data as T;
}

/**
 * Tries the canonical `/api/admin/...` path first, then the shorter alias that
 * older Worker builds exposed. A deployment that only routes `/api/*` to the
 * Worker answered the alias with a 404, which is what made the health and
 * maintenance blocks fail while Manage Users kept working.
 */
async function adminRequestAliased<T>(
  paths: string[],
  options: RequestInit = {},
  signal?: AbortSignal,
): Promise<T> {
  let lastError: unknown;
  for (const path of paths) {
    try {
      return await adminRequest<T>(path, options, signal);
    } catch (error) {
      lastError = error;
      const missingRoute = error instanceof AdminRequestError && error.status === 404;
      if (!missingRoute || signal?.aborted) throw error;
    }
  }
  throw lastError;
}

export async function listUsers(signal?: AbortSignal): Promise<AdminUser[]> {
  const data = await adminRequest<{ users: AdminUser[] }>('/api/admin/users', {}, signal);
  return data.users ?? [];
}

/** Unlocks every class (the Family Pass) when no class is passed. */
export async function grantAccess(
  email: string,
  grade?: AdminClassTarget,
  days = 365,
  signal?: AbortSignal,
): Promise<void> {
  await adminRequest(
    '/api/admin/grant',
    {
      method: 'POST',
      body: JSON.stringify(grade ? { email, grade, days } : { email, plan: 'full', days }),
    },
    signal,
  );
}

export async function revokeAccess(
  email: string,
  grade?: AdminClassTarget,
  signal?: AbortSignal,
): Promise<void> {
  await adminRequest(
    '/api/admin/revoke',
    {
      method: 'POST',
      body: JSON.stringify(grade ? { email, grade } : { email }),
    },
    signal,
  );
}

/** Deny a user's request; the account stays on the free preview. */
export async function denyRequest(email: string, signal?: AbortSignal): Promise<void> {
  await adminRequest(
    '/api/admin/deny',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
    signal,
  );
}

/**
 * Sends a real FCM alert to every owner device registered for request alerts.
 * Reports how many deliveries FCM accepted, so the Admin screen can explain a
 * missing notification instead of pretending it worked.
 */
export type TestPushResult = { sent: number; devices: number };

export async function sendTestPush(signal?: AbortSignal): Promise<TestPushResult> {
  return adminRequest<TestPushResult>('/api/push/test', { method: 'POST' }, signal);
}

/** Who receives a composed notification. */
export type PushTarget =
  | { mode: 'all'; platform?: string; role?: 'owner' | 'user' }
  | {
      mode: 'user';
      /** Email, uid or device token; the server works out which one it is. */
      value?: string;
      uid?: string;
      email?: string;
      token?: string;
      deviceId?: string;
    }
  | { mode: 'inactive'; days?: number };

export type PushSendPayload = {
  title: string;
  body: string;
  /** In-app route opened on tap, such as /admin. Defaults to /admin. */
  url?: string;
  type?: string;
  target: PushTarget;
};

export type PushSendResult = {
  ok: boolean;
  /** Deliveries FCM accepted. */
  sent: number;
  /** Matched devices FCM rejected, for reasons other than a dead token. */
  failed: number;
  /** Dead tokens deleted during this send. */
  pruned: number;
  /** Devices the target selected before sending. */
  matchedDevices: number;
  /** Every device registered at the time of the send. */
  totalDevices: number;
  /** Devices still registered after pruning. */
  devices: number;
};

/**
 * Sends one notification to all devices, one account/device, or devices that
 * have not opened the app for a number of days. Owner-only on the server.
 */
export async function sendPushNotification(
  payload: PushSendPayload,
  signal?: AbortSignal,
): Promise<PushSendResult> {
  return adminRequest<PushSendResult>(
    '/api/push/send',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    signal,
  );
}

/* ------------------------------------------------------------------ *
 * System health + maintenance
 * ------------------------------------------------------------------ */

/** One unresolved Sentry crash group. */
export type MonitoringIssue = {
  id: string;
  shortId: string | null;
  title: string;
  level: string;
  count: number;
  userCount: number;
  lastSeen: string | null;
  firstSeen: string | null;
  /** App release that last produced this issue. */
  release: string | null;
  url: string | null;
};

export type MonitoringCounts = {
  serverErrors: number;
  authFailures: number;
  webhookFailures: number;
  total: number;
};

/** A sanitized Worker log line; never a request body or an email. */
export type MonitoringLogEvent = {
  at: string;
  level: string;
  event: string;
  route: string | null;
  method: string | null;
  status: number | null;
  summary: string | null;
};

/** Everything the System Health screen shows, from one owner-only request. */
export type MonitoringSummary = {
  ok: boolean;
  generatedAt: string;
  app: {
    version: string | null;
    versionCode: string | null;
    packageName: string | null;
    track: string;
    buildLabel: string | null;
    /** Android vitals deep link, or the console root when not configured. */
    vitalsUrl: string;
    vitalsLinkConfigured: boolean;
    consoleUrl: string;
    /** Android vitals numbers from the Play Developer Reporting API. */
    reportingApi: {
      status: 'ok' | 'not_configured' | 'unavailable';
      configured: boolean;
      /** Percentages as Google reports them: 0.08 means 0.08%. */
      crashRate: number | null;
      userPerceivedCrashRate: number | null;
      anrRate: number | null;
      userPerceivedAnrRate: number | null;
      distinctUsers: number | null;
      periodStart: string | null;
      periodEnd: string | null;
      /** One metric set answered and the other did not. */
      partial?: boolean;
      account?: 'dedicated' | 'shared';
      error?: string;
      hint?: string;
    };
  };
  sentry: {
    status: 'ok' | 'not_configured' | 'unavailable';
    unresolvedCount: number | null;
    issues: MonitoringIssue[];
    dashboardUrl: string | null;
    projectUrl?: string | null;
    missingSecrets?: string[];
    hint?: string;
    error?: string;
    checkedAt: string;
  };
  logs: {
    configured: boolean;
    degraded: boolean;
    source: string;
    windowHours: number;
    counts: { last24h: MonitoringCounts; last7d: MonitoringCounts };
    events: MonitoringLogEvent[];
  };
  maintenance: { enabled: boolean; source: string; canToggle: boolean };
};

/**
 * Sentry counts, the Play vitals link and the Worker error log in one read.
 * Owner-only on the server; no secret or child data travels to the device.
 */
export async function getMonitoringSummary(signal?: AbortSignal): Promise<MonitoringSummary> {
  return adminRequestAliased<MonitoringSummary>(
    ['/api/admin/monitoring-summary', '/admin/monitoring-summary'],
    {},
    signal,
  );
}

/** Whether traffic is currently halted, and whether this Worker can toggle it. */
export type MaintenanceState = {
  maintenance: boolean;
  source: string;
  canToggle: boolean;
  storeAvailable: boolean;
  message: string;
  retryAfterSeconds: number;
};

export async function getMaintenanceState(signal?: AbortSignal): Promise<MaintenanceState> {
  return adminRequestAliased<MaintenanceState>(
    ['/api/admin/maintenance', '/admin/maintenance'],
    {},
    signal,
  );
}

/** Emergency switch: ON refuses every non-admin API call with a 503. */
export async function setMaintenanceMode(
  enabled: boolean,
  signal?: AbortSignal,
): Promise<MaintenanceState> {
  return adminRequestAliased<MaintenanceState>(
    ['/api/admin/maintenance', '/admin/maintenance'],
    { method: 'POST', body: JSON.stringify({ enabled }) },
    signal,
  );
}
