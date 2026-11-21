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

const currentOwner = () => {
  const user = firebaseAuth.currentUser;
  return user && isOwnerEmail(user.email) ? user : null;
};

const saveToken = (token: string) =>
  post('/api/push/register', { token, platform: Platform.OS });

// Android 13 asks for the permission only after a channel exists, and it will
// not show the prompt twice in one session. Remember that we asked so returning
// to the foreground (or re-rendering) never nags the owner again.
let promptedThisSession = false;

/**
 * Registers this phone when permission is already granted. With `prompt`, asks
 * once per session. A refused prompt is not an error: the in-app request count
 * still works, and the next launch offers the prompt again.
 */
async function ensureRegistered(prompt: boolean): Promise<void> {
  if (!pushSupported) return;

  const user = currentOwner();
  if (!user) return;

  try {
    await Notifications.setNotificationChannelAsync('owner-requests', {
      name: 'Access requests',
      description: 'Someone asked for full access',
      importance: AndroidImportance.HIGH,
      sound: 'default',
    });

    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted && prompt && !promptedThisSession && existing.canAskAgain) {
      promptedThisSession = true;
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) return;

    const device = await Notifications.getDevicePushTokenAsync();
    if (!device.data) return;

    await saveToken(String(device.data));
  } catch {
    // A missing FCM setup or denied permission only costs the alert; the
    // request still reaches the owner's in-app request list.
  }
}

/**
 * Asks for notification permission (once) and registers this phone so the
 * owner hears about a request even when the app is closed. Safe to call on
 * every sign-in; the server de-duplicates the token.
 */
export async function registerOwnerPush(): Promise<void> {
  await ensureRegistered(true);
}

/**
 * Re-registers without prompting, for when the owner returns from the system
 * settings after granting permission or turns notifications back on.
 */
export async function refreshOwnerPush(): Promise<void> {
  await ensureRegistered(false);
}

/**
 * FCM may rotate a device token while the app is running; the old token then
 * stops delivering. Subscribe once at the root so the server always holds the
 * current one.
 */
export function listenForOwnerPushTokenRefresh(): () => void {
  if (!pushSupported) return () => {};

  const subscription = Notifications.addPushTokenListener((device) => {
    const token = String(device.data ?? '');
    if (!token) return;

    // Ignore a rotation that lands after sign-out: re-registering it would
    // revive alerts for a device nobody is signed in on.
    void (async () => {
      if (!currentOwner()) return;
      try {
        await saveToken(token);
      } catch {
        // The listener fires again on the next rotation; nothing to surface.
      }
    })();
  });

  return () => subscription.remove();
}

const foregroundListeners = new Set<() => void>();

/**
 * Screens subscribe here to reload their data when a push arrives while the
 * app is open, so the request count updates without waiting for the poll.
 */
export function subscribeToPushEvents(listener: () => void): () => void {
  foregroundListeners.add(listener);
  return () => {
    foregroundListeners.delete(listener);
  };
}

/**
 * One native foreground listener for the whole app. Call from the root layout
 * and clean up on unmount to avoid duplicate handlers.
 */
export function listenForForegroundPush(): () => void {
  if (Platform.OS === 'web') return () => {};

  const subscription = Notifications.addNotificationReceivedListener(() => {
    for (const listener of foregroundListeners) listener();
  });

  return () => subscription.remove();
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
