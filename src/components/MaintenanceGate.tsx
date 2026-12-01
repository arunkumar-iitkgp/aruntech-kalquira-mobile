import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isOwnerEmail } from '@/config/owner';
import { useAuth } from '@/lib/auth';
import {
  MAINTENANCE_MESSAGE,
  fetchMaintenanceStatus,
  isMaintenanceActive,
  subscribeMaintenance,
} from '@/lib/maintenance';
import { colors, shadow } from '@/theme';

/**
 * Full-screen cover for a maintenance window.
 *
 * It wraps the whole signed-in tree, so while the Worker is closed every
 * screen (and its 30-second polling) is unmounted instead of hammering the
 * server during a patch. The owner is never covered: the server lets verified
 * admin routes through, and this bypass keeps the Admin page usable so a patch
 * can be checked before traffic reopens.
 *
 * Nothing here retries on a timer. Only the Retry button asks again.
 */
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  const owner = isOwnerEmail(user?.email);
  const [active, setActive] = useState(isMaintenanceActive());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = subscribeMaintenance(setActive);
    return () => {
      mounted.current = false;
      unsubscribe();
      controller.current?.abort();
      controller.current = null;
    };
  }, []);

  const check = useCallback(async () => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setChecking(true);
    setError(null);
    try {
      await fetchMaintenanceStatus(next.signal);
      if (mounted.current) setError(null);
    } catch (checkError) {
      if (!mounted.current) return;
      if (next.signal.aborted) return;
      setError(
        checkError instanceof Error && checkError.message
          ? checkError.message
          : 'Could not check the app status. Please try again.',
      );
    } finally {
      if (mounted.current && controller.current === next) {
        controller.current = null;
        setChecking(false);
      }
    }
  }, []);

  /** Startup check. A failure leaves the app open rather than blocking it. */
  useEffect(() => {
    if (owner) return;
    const next = new AbortController();
    controller.current = next;
    void (async () => {
      try {
        await fetchMaintenanceStatus(next.signal);
        if (mounted.current) setError(null);
      } catch {
        // Offline at launch: keep the app usable and let the next API answer
        // (or the Retry button) decide whether a window is open.
      }
    })();
    return () => {
      next.abort();
      if (controller.current === next) controller.current = null;
    };
  }, [owner]);

  // The owner always sees the app; the server allowlists verified admin routes
  // so the Admin page can verify a patch. Leaving the flag set would otherwise
  // bounce an owner who signs out later.
  // The splash covers the first frame, when a restored session has not landed
  // yet; showing the cover then would flash for an owner opening the app.
  //
  // A signed-out device is left on the sign-in screen: it has no normal traffic
  // to halt, and covering it would lock the owner out of signing in to verify a
  // patch. Sign-in itself is Firebase, not the Worker.
  if (!active || owner || initializing || !user) return <>{children}</>;

  const onRetry = () => {
    void check();
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.card}>
        <Text style={styles.emoji}>🛠️</Text>
        <Text style={styles.title}>Scheduled update</Text>
        <Text style={styles.message}>{MAINTENANCE_MESSAGE}</Text>
        <Text style={styles.note}>
          The app is being updated for a short while. Your stars and progress stay on this
          device, and nothing is lost.
        </Text>

        {error ? (
          <View style={styles.errorBox} accessibilityRole="alert">
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Check whether the app is available again"
          accessibilityState={{ disabled: checking }}
          disabled={checking}
          onPress={onRetry}
          style={({ pressed }) => [styles.button, (pressed || checking) && styles.pressed]}
        >
          {checking ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>Try again</Text>
          )}
        </Pressable>

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    alignItems: 'center',
    ...shadow,
  },
  emoji: {
    fontSize: 44,
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  message: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.primary,
    textAlign: 'center',
    marginTop: 8,
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 18,
  },
  errorBox: {
    width: '100%',
    backgroundColor: colors.badSoft,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  error: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.bad,
    textAlign: 'center',
  },
  button: {
    width: '100%',
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.65,
  },
});
