import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, shadow } from '@/theme';

type MaintenanceScreenProps = {
  message: string;
  checking: boolean;
  onRetry: () => void;
  onSignOut: () => void;
};

/**
 * Full-screen block shown to everyone except the owner while the kill switch is
 * on. It sits above the navigator, so no route, game or back gesture can get
 * past it; only the owner's bypass in the root layout removes it.
 */
export function MaintenanceScreen({
  message,
  checking,
  onRetry,
  onSignOut,
}: MaintenanceScreenProps) {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.confetti} pointerEvents="none" accessibilityElementsHidden>
        <Text style={styles.confettiText}>✏️ 🧩 ⭐ 🔤 🔢 🎈</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.emojiBubble}>
          <Text style={styles.emoji}>🛠️</Text>
        </View>
        <Text style={styles.kicker}>SHORT BREAK</Text>
        <Text style={styles.title}>We&apos;ll be right back</Text>
        <Text style={styles.message}>{message}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Check again"
          disabled={checking}
          onPress={onRetry}
          style={({ pressed }) => [
            styles.retry,
            (pressed || checking) && styles.pressed,
          ]}
        >
          {checking ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.retryText}>Check again</Text>
          )}
        </Pressable>

        <Text style={styles.hint}>
          Your stars and games are safe. Nothing is lost while the app is having a rest.
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={onSignOut}
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
        >
          <Text style={styles.signOutText}>Sign out</Text>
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
  confetti: {
    position: 'absolute',
    top: 40,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  confettiText: {
    fontSize: 30,
    letterSpacing: 10,
    opacity: 0.25,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 26,
    alignItems: 'center',
    ...shadow,
  },
  emojiBubble: {
    width: 86,
    height: 86,
    borderRadius: 26,
    backgroundColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 44,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.6,
    color: colors.gold,
    marginTop: 18,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 4,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 10,
  },
  retry: {
    width: '100%',
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  retryText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 14,
  },
  signOut: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  signOutText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
  },
  pressed: {
    opacity: 0.65,
  },
});
