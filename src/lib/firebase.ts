import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  getReactNativePersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { Platform } from 'react-native';
import { firebaseConfig } from '@/config/firebase';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createAuth(): Auth {
  if (Platform.OS === 'web') return getAuth(app);

  try {
    // Keeps the parent signed in between app launches.
    return initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    // Fast Refresh re-evaluates this module; reuse the existing instance.
    return getAuth(app);
  }
}

export const firebaseAuth = createAuth();

/**
 * Firestore holds the server-written entitlement record. The app reads its own
 * `entitlements/{uid}` document directly (see `firestore.rules`); it never
 * writes it. Test papers still come through the payment server.
 */
export const firebaseDb = getFirestore(app);
