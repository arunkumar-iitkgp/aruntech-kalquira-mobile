/**
 * Public Firebase client configuration for the Kids Play project (`kidsplay-a7433`).
 * That project lives entirely on the Google/Firebase side and is what the user
 * actually signs in with. The app's display name, purchase server and Kalquira
 * branding sit on top of this Kids Play project.
 *
 * These identifiers are not secrets: they are the same values that live inside
 * `google-services.json`, which ships in every copy of the APK. Security comes
 * from Firebase Authentication and from server-signed custom claims, never from
 * hiding these strings.
 *
 * NEVER put a service-account key (`*-firebase-adminsdk-*.json`) in here, in the
 * bundle, or anywhere else inside the app. That key bypasses every Firebase rule
 * and can take over the whole project. It belongs on the payment server only.
 */
export const firebaseConfig = {
  apiKey: 'REDACTED-FIREBASE-API-KEY',
  authDomain: 'kidsplay-a7433.firebaseapp.com',
  projectId: 'kidsplay-a7433',
  storageBucket: 'kidsplay-a7433.firebasestorage.app',
  messagingSenderId: '630725657065',
  appId: '1:630725657065:android:541a1181a066c208b1cb78',
};

/**
 * Web client ID from Firebase Console → Authentication → Google → Web SDK
 * configuration. Google Sign-In stays hidden while this is empty, because the
 * native SDK cannot mint a credential without it.
 */
export const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

/**
 * Base URL of the server in `server/` (no trailing slash). It verifies Google
 * Play purchase tokens and writes the signed entitlement claims; prices are
 * fetched from Play on the device, never from here.
 */
const rawPaymentServerUrl = (process.env.EXPO_PUBLIC_PAYMENT_SERVER_URL ?? '').replace(/\/+$/, '');

/**
 * A production build must never talk to the payment server over cleartext:
 * Firebase ID tokens and purchase tokens travel to it. A non-HTTPS value is
 * ignored (cloud features stay hidden) instead of silently leaking traffic,
 * while development still allows a local HTTP server for testing.
 */
export const paymentServerUrl = (() => {
  if (!rawPaymentServerUrl) return '';
  if (/^https:\/\//i.test(rawPaymentServerUrl)) return rawPaymentServerUrl;
  if (__DEV__) {
    console.warn('Ignoring non-HTTPS EXPO_PUBLIC_PAYMENT_SERVER_URL:', rawPaymentServerUrl);
    return rawPaymentServerUrl;
  }
  console.error('EXPO_PUBLIC_PAYMENT_SERVER_URL must use HTTPS; cloud features are disabled.');
  return '';
})();

/** Activity starts the three-day trial gets per day, across the whole app. */
export const freeActivitiesPerDay = 3;
