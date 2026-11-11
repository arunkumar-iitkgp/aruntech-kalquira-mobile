import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { paymentServerUrl } from '@/config/firebase';
import { isOwnerEmail } from '@/config/owner';
import { firebaseAuth } from '@/lib/firebase';

/**
 * Owner push alerts for new full-access requests.
 *
 * The device's native FCM token (Android) is registered with the payment
 * server, which sends the alert through Firebase Cloud Messaging with the
 * service account. Nothing secret ships in the app, and the server only sends
 * to tokens registered by an owner account.
 *
 * Push is native-only: the web build keeps using the in-app request count.
 */
export const pushSupported = Platform.OS === 'android' && paymentServerUrl.length > 0;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function post(
  path: string,
  body: Record<string, unknown>,
  idToken?: string,
): Promise<void> {
  const user = firebaseAuth.currentUser;
  const token = idToken ?? (user ? await user.getIdToken() : '');
  if (!token) return;

  // Never let a slow or unreachable server hold up sign-out.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(`${paymentServerUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks for notification permission (once) and registers this phone so the
 * owner hears about a request even when the app is closed. Safe to call on
 * every sign-in; the server de-duplicates the token.
 */
export async function registerOwnerPush(): Promise<void> {
  if (!pushSupported) return;

  const user = firebaseAuth.currentUser;
  if (!user || !isOwnerEmail(user.email)) return;

  try {
    await Notifications.setNotificationChannelAsync('owner-requests', {
      name: 'Access requests',
      description: 'Someone asked for full access',
      importance: AndroidImportance.HIGH,
      sound: 'default',
    });

    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted && existing.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) return;

    const device = await Notifications.getDevicePushTokenAsync();
    if (!device.data) return;

    await post('/api/push/register', { token: String(device.data), platform: Platform.OS });
  } catch {
    // A missing FCM setup or denied permission only costs the alert; the
    // request still reaches the owner's in-app request list.
  }
}

/**
 * Stops alerts for this device when the owner signs out. Pass the ID token when
 * calling this after Firebase has already signed out, so the request can still
 * authenticate. Always best effort and time-limited.
 */
export async function unregisterOwnerPush(idToken?: string): Promise<void> {
  if (!pushSupported) return;

  try {
    const device = await Notifications.getDevicePushTokenAsync();
    if (!device.data) return;
    await post('/api/push/unregister', { token: String(device.data) }, idToken);
  } catch {
    // Best effort: the server drops tokens FCM reports as unregistered.
  }
}
