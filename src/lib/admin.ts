import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import type { MaintenanceConfig } from '@/lib/maintenance';
import type { Grade } from '@/theme';

/**
 * Owner-only access management. The server verifies the Firebase ID token and
 * checks the signed-in email against its `OWNER_EMAILS` allowlist, so these
 * calls fail for every normal parent account.
 */
export type AdminUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  disabled: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
  /** The ₹499 full-access plan: every class, one year. */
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

async function adminRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!adminConfigured) {
    throw new Error('Set EXPO_PUBLIC_PAYMENT_SERVER_URL to manage users from the app.');
  }

  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('Please sign in again.');

  const idToken = await user.getIdToken();

  let response: Response;
  try {
    response = await fetch(`${paymentServerUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        ...(options.headers ?? {}),
      },
    });
  } catch {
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

export async function listUsers(): Promise<AdminUser[]> {
  const data = await adminRequest<{ users: AdminUser[] }>('/api/admin/users');
  return data.users ?? [];
}

/** Unlocks every class (the ₹499 plan) when no class is passed. */
export async function grantAccess(email: string, grade?: Grade, days = 365): Promise<void> {
  await adminRequest('/api/admin/grant', {
    method: 'POST',
    body: JSON.stringify(grade ? { email, grade, days } : { email, plan: 'full', days }),
  });
}

export async function revokeAccess(email: string, grade?: Grade): Promise<void> {
  await adminRequest('/api/admin/revoke', {
    method: 'POST',
    body: JSON.stringify(grade ? { email, grade } : { email }),
  });
}

/** Deny a user's request; the account stays on the free preview. */
export async function denyRequest(email: string): Promise<void> {
  await adminRequest('/api/admin/deny', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/**
 * Global kill switch. The server checks the signed-in owner email again before
 * storing the flag, so a normal account can never take the app down.
 */
export async function setMaintenanceMode(
  enabled: boolean,
  message?: string,
): Promise<MaintenanceConfig> {
  try {
    const data = await adminRequest<{ maintenance: MaintenanceConfig }>(
      '/api/admin/maintenance',
      {
        method: 'POST',
        body: JSON.stringify({ enabled, message }),
      },
    );
    return data.maintenance;
  } catch (error) {
    // An old deployment has no maintenance route, so Express answers 404.
    // "Server error (404)" is not something an owner can act on.
    if (error instanceof Error && error.message.includes('(404)')) {
      throw new Error(
        'The connected server is out of date and has no maintenance endpoint (404). Deploy the latest server/ code, then try again.',
      );
    }
    throw error;
  }
}
