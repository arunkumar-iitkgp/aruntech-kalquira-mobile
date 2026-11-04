import {
  GoogleSignin,
  isSuccessResponse,
} from '@react-native-google-signin/google-signin';
import { googleWebClientId } from '@/config/firebase';

export const googleSignInAvailable = googleWebClientId.length > 0;

/** Status code Google Play services reports for a signing-key mismatch. */
const DEVELOPER_ERROR = '10';

/**
 * Google matches the installed app by package name + signing certificate, so
 * `DEVELOPER_ERROR` always means that pair is not registered as an Android
 * client in the Firebase project behind the web client ID — normally because
 * `android.package` changed or the APK was signed with a keystore whose SHA-1
 * was never added. Replace the library's troubleshooting link with that.
 */
function describeSignInError(error: unknown): Error {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  if (code !== DEVELOPER_ERROR) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return new Error(
    "Google rejected this build's signing key. Add the SHA-1 fingerprint of the installed APK to the Android app for this package in Firebase (Project settings → Your apps), then sign in again.",
  );
}

let configured = false;

function configure() {
  if (configured || !googleSignInAvailable) return;
  GoogleSignin.configure({
    webClientId: googleWebClientId,
    scopes: ['email', 'profile'],
  });
  configured = true;
}

/** Opens the native Google account picker and returns a Firebase ID token. */
export async function requestGoogleIdToken(): Promise<string | null> {
  if (!googleSignInAvailable) return null;
  configure();

  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  let response;
  try {
    response = await GoogleSignin.signIn();
  } catch (error) {
    throw describeSignInError(error);
  }
  if (!isSuccessResponse(response)) return null;

  const idToken = response.data.idToken;
  if (!idToken) {
    throw new Error(
      'Google sign-in needs the SHA-1 fingerprint of this build in Firebase. Ask the owner to add it.',
    );
  }
  return idToken;
}

export async function forgetGoogleAccount(): Promise<void> {
  if (!googleSignInAvailable) return;
  try {
    await GoogleSignin.signOut();
  } catch {
    // Nothing cached — fine.
  }
}
