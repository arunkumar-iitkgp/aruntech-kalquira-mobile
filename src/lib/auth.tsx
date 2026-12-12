import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/network';
import {
  forgetGoogleAccount,
  googleSignInAvailable,
  requestGoogleIdToken,
} from '@/lib/google-signin';
import { lockParentSession } from '@/lib/parentPin';
import { unregisterPush } from '@/lib/push';
import { ENTITLEMENT_CACHE_KEY } from '@/lib/storageKeys';

const AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/invalid-login-credentials': 'Email or password is incorrect.',
  'auth/user-not-found': 'No account found for this email. Create one first.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/missing-password': 'Please enter a password.',
  'auth/missing-email': 'Please enter your email address.',
  'auth/weak-password': 'Use at least 6 characters for the password.',
  'auth/email-already-in-use': 'This email already has an account. Sign in instead.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/network-request-failed': 'No internet connection. Check your network and retry.',
  'auth/operation-not-allowed': 'Email sign-in is turned off in Firebase for this project.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before finishing.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
  'auth/unauthorized-domain': 'This domain is not authorised in Firebase Authentication.',
  'auth/account-exists-with-different-credential':
    'This email already uses password sign-in. Sign in with your password.',
  'auth/requires-recent-login': 'For your security, sign out and sign in again, then try once more.',
  'auth/no-current-user': 'Please sign in again.',
  'auth/user-disabled': 'This account has been disabled. Contact the app owner.',
  'auth/user-token-expired': 'Your session expired. Please sign in again.',
};

export function describeAuthError(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  if (code && AUTH_ERRORS[code]) return AUTH_ERRORS[code];
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}

const isCancelled = (error: unknown) => {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  return code === 'SIGN_IN_CANCELLED' || code === '12501';
};

/**
 * Removes the Firebase user for good. The server does it with the admin SDK
 * because Firebase asks the client for a fresh sign-in first; a build without
 * the server falls back to the client call.
 */
async function deleteRemoteAccount(user: User): Promise<void> {
  if (!paymentServerUrl) {
    await deleteUser(user);
    return;
  }

  const idToken = await user.getIdToken();
  const response = await fetchWithTimeout(
    `${paymentServerUrl}/api/account/delete`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    },
    { endpoint: '/api/account/delete', method: 'POST', screen: 'account-delete' },
  );

  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(detail?.error ?? `Server error (${response.status}).`);
  }
}

type AuthContextValue = {
  user: User | null;
  initializing: boolean;
  googleAvailable: boolean;
  /** A deletion just finished on this device; the login screen says so once. */
  accountDeleted: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  /** Deletes the account and everything it owns. Cannot be undone. */
  deleteAccount: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [accountDeleted, setAccountDeleted] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (nextUser) => {
      setUser(nextUser);
      setInitializing(false);
    });
    return unsubscribe;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setAccountDeleted(false);
    await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    setAccountDeleted(false);
    await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      if (Platform.OS === 'web') {
        await signInWithPopup(firebaseAuth, new GoogleAuthProvider());
        setAccountDeleted(false);
        return true;
      }

      const idToken = await requestGoogleIdToken();
      if (!idToken) return false;
      await signInWithCredential(firebaseAuth, GoogleAuthProvider.credential(idToken));
      setAccountDeleted(false);
      return true;
    } catch (error) {
      if (isCancelled(error)) return false;
      throw error;
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  }, []);

  /** Lets anyone who signed in (including the owner) pick their own password. */
  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const current = firebaseAuth.currentUser;
    if (!current?.email) throw new Error('Please sign in again.');
    // Firebase requires a recent sign-in before it will change a password.
    await reauthenticateWithCredential(
      current,
      EmailAuthProvider.credential(current.email, currentPassword),
    );
    await updatePassword(current, newPassword);
  }, []);

  /**
   * Permanent account deletion: the Firebase user (and with it every paid
   * class, the pending request and the sign-in itself), the owner push
   * registration, and the access cached on this device.
   */
  const deleteAccount = useCallback(async () => {
    const current = firebaseAuth.currentUser;
    if (!current) throw new Error('Please sign in again.');

    // Drop the push registration while the ID token still works.
    await unregisterPush();
    await deleteRemoteAccount(current);
    // The trial and the stars belong to the device, not the account, so only
    // the account's cache is removed here.
    await AsyncStorage.removeItem(ENTITLEMENT_CACHE_KEY).catch(() => {});
    lockParentSession();
    setAccountDeleted(true);
    await forgetGoogleAccount();
    await firebaseSignOut(firebaseAuth);
    setUser(null);
    setInitializing(false);
  }, []);

  const signOut = useCallback(async () => {
    const current = firebaseAuth.currentUser;

    // Clean up Google and owner push registration in the background. Signing
    // out must never wait on a phone with a slow or missing connection, so
    // Firebase sign-out is the only call this awaits.
    void forgetGoogleAccount();
    if (current) {
      void current
        .getIdToken()
        .then((idToken) => unregisterPush(idToken))
        .catch(() => {
          // A push token that lives a little longer only costs one stale alert.
        });
    }

    await firebaseSignOut(firebaseAuth);
    // A new sign-in must pass the parent gate again.
    lockParentSession();
    // Firebase has cleared the session; update the app state directly too, so
    // the login screen appears even if a delayed listener event is missed.
    setUser(null);
    setInitializing(false);
  }, []);

  const value = useMemo(
    () => ({
      user,
      initializing,
      googleAvailable: googleSignInAvailable,
      accountDeleted,
      signIn,
      signUp,
      signInWithGoogle,
      resetPassword,
      changePassword,
      deleteAccount,
      signOut,
    }),
    [
      user,
      initializing,
      accountDeleted,
      signIn,
      signUp,
      signInWithGoogle,
      resetPassword,
      changePassword,
      deleteAccount,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * A stand-in for `AuthProvider` in child-safe mode.
 *
 * An under-13 device never loads Firebase, so no account exists and no auth
 * listener runs. Screens still call `useAuth()`, and must see a signed-out
 * account instead of crashing. Every sign-in action refuses, because only the
 * adult tree (behind the neutral age answer) can sign in.
 */
export function ChildModeAuthProvider({ children }: { children: ReactNode }) {
  const value = useMemo<AuthContextValue>(() => {
    const refuse = async (): Promise<never> => {
      throw new Error('A parent or guardian can set up an account.');
    };
    return {
      user: null,
      initializing: false,
      googleAvailable: false,
      accountDeleted: false,
      signIn: refuse,
      signUp: refuse,
      signInWithGoogle: refuse,
      resetPassword: refuse,
      changePassword: refuse,
      deleteAccount: refuse,
      signOut: async () => {},
    };
  }, []);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
