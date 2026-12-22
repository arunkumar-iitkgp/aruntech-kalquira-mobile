import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AdultChallenge } from '@/components/AdultChallenge';
import { useAgeMode } from '@/components/AgeGateGuard';
import { Screen } from '@/components/ui';
import { colors, shadow } from '@/theme';

/**
 * A grown-up takes the phone back from a child device.
 *
 * The child-safe tree has no account, so parent setup needs a deliberate hand
 * over. The arithmetic parental gate comes first; only then does the device
 * return to the parent tree, where the neutral answer is the adult one and the
 * normal sign-in screen follows.
 */
export default function ParentSignInScreen() {
  const router = useRouter();
  const { band, childSafe, setBand } = useAgeMode();
  const [passed, setPassed] = useState(false);
  const [busy, setBusy] = useState(false);

  // This screen belongs to a child device only; the parent tree has its own
  // sign-in route.
  if (!childSafe) return <Redirect href="/login" />;

  const confirmAdult = async () => {
    setBusy(true);
    try {
      // Recording the adult answer remounts the root tree as the parent tree,
      // which then shows the sign-in screen. No child data is touched.
      await setBand('adult');
    } finally {
      setBusy(false);
    }
  };

  if (!passed) {
    return (
      <AdultChallenge
        visible
        onPass={() => setPassed(true)}
        onCancel={() => router.back()}
        reason="Hand the phone to a parent or guardian to set up the account."
      />
    );
  }

  return (
    <Screen>
      <View style={styles.wrap}>
        <View style={styles.card}>
          <Text style={styles.emoji}>👨‍👩‍👧</Text>
          <Text style={styles.title}>Parent setup</Text>
          <Text style={styles.body}>
            This device is set up for a child. Continuing changes it to a parent device, where you
            can sign in, manage profiles and choose a plan. The child profiles and their stars stay
            on this device.
          </Text>
          <Text style={styles.note}>Age group on this device: {band}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Continue to parent sign-in"
            onPress={() => void confirmAdult()}
            disabled={busy}
            style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressed]}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Continue</Text>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to the child screen"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>Back</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    alignItems: 'center',
    ...shadow,
  },
  emoji: {
    fontSize: 40,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 8,
    textAlign: 'center',
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  note: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 10,
  },
  primary: {
    width: '100%',
    marginTop: 16,
    backgroundColor: colors.ink,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  link: {
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
});
