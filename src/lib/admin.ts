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
    throw new Error(data?.error ?? `Server error (${response.status}).`);
  }
  return data as T;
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
