/**
 * Public Firebase client configuration for the Kids Play project (`kidsplay-a7433`).
 * That project lives entirely on the Google/Firebase side and is what the user
 * actually signs in with. The app's display name, payment server and Razorpay
 * branding are all Kalquira — they sit on top of this Kids Play project.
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

/** Base URL of the payment server in `server/` (no trailing slash). */
export const paymentServerUrl = (process.env.EXPO_PUBLIC_PAYMENT_SERVER_URL ?? '').replace(/\/+$/, '');

/** Shown on the paywall. Keep in sync with the server's PRICE_PAISE. */
export const priceLabel = process.env.EXPO_PUBLIC_PRICE_LABEL ?? '₹499';

/** Deep link the checkout browser returns to when it is done. */
export const purchaseReturnUrl = 'kalquira://purchase';

/** Games every signed-in account can play for free, per class. */
export const freeActivitiesPerClass = 2;
