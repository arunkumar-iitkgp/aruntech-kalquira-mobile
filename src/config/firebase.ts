/**
 * Public Firebase client configuration for the Kids Play project (`kidsplay-a7433`).
 * That project lives entirely on the Google/Firebase side and is what the user
 * actually signs in with. The app's display name, purchase server and Kalquira
 * branding sit on top of this Kids Play project.
 *
 * These identifiers are not secrets, but they are no longer hardcoded: like
 * `google-services.json` itself, they are supplied at build time instead of
 * living in the repository. Security comes from Firebase Authentication and from
 * server-signed custom claims, never from hiding these strings.
 *
 * NEVER put a service-account key (`*-firebase-adminsdk-*.json`) in here, in the
 * bundle, or anywhere else inside the app. That key bypasses every Firebase rule
 * and can take over the whole project. It belongs on the payment server only.
 */

/**
 * Firebase console → Project settings → General → Your apps → Web API key
 * (`apiKey` / `current_key` in google-services.json). Set it in `.env` for local
 * builds and in the EAS environment for cloud builds. There is deliberately no
 * fallback: a value baked into source is a value nobody can rotate.
 */
const firebaseApiKey = (process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '').trim();

if (!firebaseApiKey) {
  // Not fatal at import time — the app still renders, and screens that need
  // Firebase report their own error — but make the cause unmistakable.
  console.error(
    'EXPO_PUBLIC_FIREBASE_API_KEY is not set. Copy the Web API key from Firebase ' +
      'console (or `current_key` in google-services.json) into .env and into the ' +
      'EAS environment; until then sign-in and cloud data will fail.',
  );
}

export const firebaseConfig = {
  apiKey: firebaseApiKey,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? 'kidsplay-a7433.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? 'kidsplay-a7433',
  storageBucket:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? 'kidsplay-a7433.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '630725657065',
  appId:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '1:630725657065:android:541a1181a066c208b1cb78',
};

/** Whether the app was configured with a Firebase API key at build time. */
export const firebaseConfigured = Boolean(firebaseApiKey);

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
