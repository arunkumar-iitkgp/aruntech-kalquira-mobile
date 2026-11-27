import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/network';

/**
 * Device registration for owner-sent notifications.
 *
 * Any signed-in account registers its native FCM token (Android) with the
 * payment server, which sends alerts through Firebase Cloud Messaging with the
 * service account. Nothing secret ships in the app. The server records the
 * account, whether it is an owner, the app version, and when the device last
 * opened the app, so the owner can target everyone, one account/device, or
 * devices that have gone quiet.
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

const appVersion = (): string | undefined => {
  try {
    return Constants.expoConfig?.version ?? undefined;
  } catch {
    return undefined;
  }
};

async function post(
  path: string,
  body: Record<string, unknown>,
  idToken?: string,
): Promise<void> {
  const user = firebaseAuth.currentUser;
  const token = idToken ?? (user ? await user.getIdToken() : '');
  if (!token) return;

  // Never let a slow or unreachable server hold up sign-out. Push registration
  // is best effort, so its failures are not sent to Sentry.
  await fetchWithTimeout(
    `${paymentServerUrl}${path}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    },
    {
      timeoutMs: 5000,
      endpoint: path,
      method: 'POST',
      screen: 'push',
      report: false,
    },
  );
}

const currentUser = () => firebaseAuth.currentUser;

const saveToken = (token: string) =>
  post('/api/push/register', { token, platform: Platform.OS, appVersion: appVersion() });

// Android 13 asks for the permission only after a channel exists, and it will
// not show the prompt twice in one session. Remember that we asked so returning
// to the foreground (or re-rendering) never nags the user again.
let promptedThisSession = false;

// Re-registering refreshes `lastOpenedAt` on the server. Foreground transitions
// can happen every few seconds, so skip them when the token was saved recently.
const OPENED_INTERVAL_MS = 5 * 60 * 1000;
let lastSavedAt = 0;

/**
 * Registers this phone when permission is already granted. With `prompt`, asks
 * once per session. A refused prompt is not an error: the in-app experience
 * still works, and the next launch offers the prompt again.
 */
async function ensureRegistered(prompt: boolean): Promise<void> {
  if (!pushSupported) return;

  const user = currentUser();
  if (!user) return;

  try {
    await Notifications.setNotificationChannelAsync('owner-requests', {
      name: 'Access requests',
      description: 'Access requests and announcements',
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
    lastSavedAt = Date.now();
  } catch {
    // A missing FCM setup or denied permission only costs the alert; the app
    // keeps working without push.
  }
}

/**
 * Asks for notification permission (once) and registers this phone. Safe to
 * call on every sign-in; the server de-duplicates the token and refreshes the
 * account, app version and last-opened time on the same record.
 */
export async function registerPush(): Promise<void> {
  await ensureRegistered(true);
}

/**
 * Refreshes the device record when the app returns to the foreground, without
 * prompting for permission. Throttled so ordinary back-and-forth navigation
 * does not write to the backend every few seconds; the first foreground after
 * a launch (or after granting permission in system settings) always goes
 * through because nothing has been saved yet in this session.
 */
export async function refreshPush(): Promise<void> {
  if (Date.now() - lastSavedAt < OPENED_INTERVAL_MS) return;
  await ensureRegistered(false);
}

/**
 * FCM may rotate a device token while the app is running; the old token then
 * stops delivering. Subscribe once at the root so the server always holds the
 * current one.
 */
export function listenForPushTokenRefresh(): () => void {
  if (!pushSupported) return () => {};

  const subscription = Notifications.addPushTokenListener((device) => {
    const token = String(device.data ?? '');
    if (!token) return;

    // Ignore a rotation that lands after sign-out: re-registering it would
    // revive alerts for a device nobody is signed in on.
    void (async () => {
      if (!currentUser()) return;
      try {
        await saveToken(token);
        lastSavedAt = Date.now();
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
 * Stops alerts for this device when the account signs out. Pass the ID token
 * when calling this after Firebase has already signed out, so the request can
 * still authenticate. Always best effort and time-limited.
 */
export async function unregisterPush(idToken?: string): Promise<void> {
  if (!pushSupported) return;

  try {
    const device = await Notifications.getDevicePushTokenAsync();
    if (!device.data) return;
    await post('/api/push/unregister', { token: String(device.data) }, idToken);
    lastSavedAt = 0;
  } catch {
    // Best effort: the server drops tokens FCM reports as unregistered.
  }
}
