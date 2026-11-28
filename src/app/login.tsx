import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { APP_PREVIEW_ASPECT, AppPreview } from '@/components/AppPreview';
import { PageWrap, Screen } from '@/components/ui';
import { hasLegalLinks, privacyPolicyUrl, supportEmail, termsUrl } from '@/config/legal';
import { describeAuthError, useAuth } from '@/lib/auth';
import { colors, shadow } from '@/theme';

export default function LoginScreen() {
  const { signInWithGoogle, googleAvailable, accountDeleted } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { width, height } = useWindowDimensions();
  // The mockup is a phone-shaped object, not a banner: derive its width from a
  // height budget so the sign-in card still fits above the fold on a compact
  // phone, then clamp it so it never crowds the page edges on a wide screen.
  const previewWidth = Math.round(
    Math.max(170, Math.min(250, height * 0.38 * APP_PREVIEW_ASPECT, width - 96)),
  );

  // On the web the Google picker is a popup and always available; on a phone it
  // needs the native client ID, so say so instead of showing a dead button.
  const unavailable = Platform.OS !== 'web' && !googleAvailable;

  const withGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      if (!signedIn) setError('Google sign-in was closed before finishing.');
    } catch (googleError) {
      setError(describeAuthError(googleError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      {/* Lift the page above the on-screen keyboard so the sign-in card and the
          Google button stay visible while typing. Android apps are edge-to-edge
          in this SDK, so it needs `padding` there too, not just on iOS. */}
      <KeyboardAvoidingView style={styles.keyboard} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <PageWrap style={styles.page}>
            {/* The recording opens on the kalquira welcome screen, so it stands in
                for the logo and tagline, with the sign-in card below it. */}
            <View style={styles.previewArea}>
              <AppPreview width={previewWidth} />
            </View>

            {accountDeleted ? (
              <View style={styles.deletedBox}>
                <Text style={styles.deletedTitle}>Your account was deleted</Text>
                <Text style={styles.deletedText}>
                  The account and every class unlocked on it are gone for good. Sign in with Google
                  to start again with the free games.
                </Text>
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sign in</Text>
              <Text style={styles.cardSub}>
                Use your Google account. It keeps the stars and unlocked classes in one place, on
                every device.
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                disabled={busy || unavailable}
                onPress={withGoogle}
                style={({ pressed }) => [
                  styles.googleButton,
                  (pressed || busy || unavailable) && styles.pressed,
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <>
                    <Text style={styles.googleG}>G</Text>
                    <Text style={styles.googleText}>Continue with Google</Text>
                  </>
                )}
              </Pressable>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              {unavailable ? (
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>
                    Google sign-in is not set up in this build yet. Add the Google client ID and the
                    SHA-1 fingerprint of this build in Firebase, then build again.
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Parental notice: shown before any account data is collected. */}
            <View style={styles.legalBox}>
              <Text style={styles.legalText}>
                For parents and guardians. By continuing you confirm you are the parent or guardian
                of the child using this app.
              </Text>
              {hasLegalLinks ? (
                <Text style={styles.legalText}>
                  Read the{' '}
                  {termsUrl ? (
                    <Text style={styles.legalLink} onPress={() => void Linking.openURL(termsUrl)}>
                      Terms of Service
                    </Text>
                  ) : null}
                  {termsUrl && privacyPolicyUrl ? ' and ' : null}
                  {privacyPolicyUrl ? (
                    <Text
                      style={styles.legalLink}
                      onPress={() => void Linking.openURL(privacyPolicyUrl)}
                    >
                      Privacy Policy
                    </Text>
                  ) : null}
                  .
                </Text>
              ) : null}
              {supportEmail ? (
                <Text style={styles.legalText}>
                  Questions?{' '}
                  <Text
                    style={styles.legalLink}
                    onPress={() => void Linking.openURL(`mailto:${supportEmail}`)}
                  >
                    {supportEmail}
                  </Text>
                </Text>
              ) : null}
            </View>

            <View style={styles.freeNote}>
              <Text style={styles.freeText}>
                Two games in every class are free after you sign in. Nursery and every class unlock
                with one Google Play payment — buy only what your child needs.
              </Text>
            </View>
          </PageWrap>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingTop: 18,
    paddingBottom: 30,
  },
  page: {
    flexGrow: 1,
    justifyContent: 'center',
    // One rhythm for every block on the page: mockup, card, legal note, promo.
    gap: 20,
  },
  previewArea: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 20,
    ...shadow,
  },
  cardTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: colors.ink,
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 16,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 18,
    paddingVertical: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  googleG: {
    fontSize: 18,
    fontWeight: '900',
    color: '#4285F4',
  },
  googleText: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
  },
  pressed: {
    opacity: 0.75,
  },
  errorBox: {
    backgroundColor: colors.badSoft,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.bad,
    lineHeight: 19,
  },
  infoBox: {
    backgroundColor: colors.goldSoft,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.ink,
    opacity: 0.8,
  },
  deletedBox: {
    backgroundColor: colors.goodSoft,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.good,
    padding: 14,
  },
  deletedTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.good,
  },
  deletedText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.ink,
    marginTop: 4,
  },
  freeNote: {
    backgroundColor: colors.goldSoft,
    borderRadius: 20,
    padding: 14,
  },
  freeText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.ink,
    opacity: 0.8,
  },
  legalBox: {
    gap: 6,
  },
  legalText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
  legalLink: {
    color: colors.primary,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
});
