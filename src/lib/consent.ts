import AsyncStorage from '@react-native-async-storage/async-storage';
import { paymentServerUrl } from '@/config/firebase';
import { readAgeGate } from '@/lib/ageGate';
import { firebaseAuth } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/network';

/**
 * Sends the parent's consent receipt to the server once per notice version.
 *
 * The gate itself is local: the adult confirms before an account exists. This
 * call is the verifiable record behind that confirmation (DPDP Section 6), and
 * it carries only the notice version, the scope and the confirmation time — no
 * email, no child details. The marker in AsyncStorage keeps the app from
 * re-posting on every launch; the server write is an idempotent upsert.
 */
const sentMarker = (uid: string, version: string) =>
  `kalquira.consentSent.v1.${uid}.${version}`;

export async function syncConsent(uid: string): Promise<void> {
  if (!paymentServerUrl) return;

  const gate = await readAgeGate();
  if (!gate) return;

  const marker = sentMarker(uid, gate.noticeVersion);
  const alreadySent = await AsyncStorage.getItem(marker).catch(() => null);
  if (alreadySent) return;

  const user = firebaseAuth.currentUser;
  if (!user || user.uid !== uid) return;

  try {
    const idToken = await user.getIdToken();
    const response = await fetchWithTimeout(
      `${paymentServerUrl}/api/consent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          noticeVersion: gate.noticeVersion,
          scope: gate.scope,
          acceptedAt: Date.parse(gate.adultConfirmedAt),
        }),
      },
      {
        endpoint: '/api/consent',
        method: 'POST',
        screen: 'consent',
        // Best effort: a failed receipt is retried on the next launch.
        report: false,
      },
    );
    if (!response.ok) return;
    await AsyncStorage.setItem(marker, '1').catch(() => {});
  } catch {
    // Offline or signed out; the local receipt still exists.
  }
}
