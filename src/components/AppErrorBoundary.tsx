import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { reportError } from '@/lib/monitoring';
import { colors, shadow } from '@/theme';

/**
 * Last line of defence for a render-time crash. Expo Router renders this in
 * place of the failed route tree, so the app shows a recoverable screen instead
 * of a blank frame, and the error is reported as a fatal event (with PII
 * scrubbed by the reporter). `retry` re-mounts the failed route.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, {
      severity: 'fatal',
      source: 'error-boundary',
      tags: { boundary: 'app' },
    });
  }, [error]);

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.body}>
          The app hit an unexpected problem. Your stars and purchases are safe. Try again, and if
          it keeps happening, close and reopen kalquira.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Try the screen again"
          onPress={() => {
            void retry();
          }}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
  },
  button: {
    marginTop: 18,
    borderRadius: 16,
    backgroundColor: colors.ink,
    paddingVertical: 14,
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
});
