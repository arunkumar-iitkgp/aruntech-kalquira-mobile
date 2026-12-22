import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAgeMode } from '@/components/AgeGateGuard';
import { useAuth } from '@/lib/auth';
import { useChildren } from '@/lib/children';
import { useProgress } from '@/lib/progress';
import { syncAndroidWidget } from '@/lib/widgetSync';

/**
 * Keeps the Android home screen widget in step with the active child.
 *
 * It syncs on startup, whenever progress/streak/class changes, and when the app
 * is backgrounded or brought back, so a finished lesson shows up immediately.
 * It renders nothing and is a no-op outside Android.
 */
export function WidgetSync() {
  const { user } = useAuth();
  const { childSafe } = useAgeMode();
  const { activeChild } = useChildren();
  const { ready, progress, totalStars, lastActivity, day } = useProgress();
  // A child device has no account, but it still has a local profile to show.
  const signedIn = Boolean(user) || childSafe;

  useEffect(() => {
    if (!signedIn) {
      // A signed-out phone must not keep showing the previous child's card.
      void syncAndroidWidget({
        loggedIn: false,
        childId: null,
        grade: null,
        lastActivity: null,
        progress: null,
        totalStars: 0,
      });
      return;
    }

    // Progress is loaded per account; wait for it so the card is not empty.
    if (!ready) return;

    const push = () =>
      syncAndroidWidget({
        loggedIn: true,
        childId: activeChild?.id ?? null,
        grade: activeChild?.grade ?? null,
        lastActivity,
        progress,
        totalStars,
        today: day,
      });

    void push();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' || state === 'background') void push();
    });

    return () => subscription.remove();
  }, [signedIn, ready, activeChild?.id, activeChild?.grade, progress, totalStars, lastActivity, day]);

  return null;
}
