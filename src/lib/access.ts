import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/network';

/**
 * A normal account can ask the owner for the full-access plan. The alert lives
 * as an `accessRequest` custom claim that only the server can write, so the app
 * cannot approve itself; the owner decides from the Manage users screen.
 */
export const requestsConfigured = paymentServerUrl.length > 0;

export async function requestFullAccess(signal?: AbortSignal): Promise<void> {
  if (!requestsConfigured) {
    throw new Error('Ask the app owner to activate this account.');
  }

  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('Please sign in again.');

  const idToken = await user.getIdToken();
  const response = await fetchWithTimeout(
    `${paymentServerUrl}/api/access/request`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({}),
    },
    { endpoint: '/api/access/request', method: 'POST', screen: 'access', signal },
  );

  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(detail?.error ?? `Server error (${response.status}).`);
  }
}
