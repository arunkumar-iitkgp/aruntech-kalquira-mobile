import type { Persistence } from 'firebase/auth';

/**
 * `firebase/auth` ships a React Native build that adds
 * `getReactNativePersistence`. Metro resolves that build for Android/iOS, but
 * the package's published types only describe the browser entry, so declare the
 * runtime export here instead of casting at the call site.
 */
declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  }): Persistence;
}
