import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { AdultChallenge } from '@/components/AdultChallenge';
import { useAgeMode } from '@/components/AgeGateGuard';
import { APP_PREVIEW_ASPECT, AppPreview } from '@/components/AppPreview';
import { NeutralAgeScreen, childHandoffText } from '@/components/NeutralAgeScreen';
import { PageWrap, Screen } from '@/components/ui';
import { privacyNoticeVersion, supportEmail } from '@/config/legal';
import { readAgeGate, recordAgeBand, recordAdultConfirmation, type AgeBand } from '@/lib/ageGate';
import { describeAuthError, useAuth } from '@/lib/auth';
import { colors, shadow } from '@/theme';

/**
 * `loading` — reading the local age-gate record.
 * `ask`     — the neutral age screen; nothing has been collected yet.
 * `child`   — the answer was not an adult, so a grown-up must set up the account.
 * `adult`   — the answer was 18 or over; the sign-in card is shown.
 */
type AgeStep = 'loading' | 'ask' | 'child' | 'adult';

type ChallengeIntent = { kind: 'adult-confirm' } | { kind: 'link'; url: string };

export default function LoginScreen() {
  const router = useRouter();
  const { setBand } = useAgeMode();
  const { signInWithGoogle, googleAvailable, accountDeleted } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ageStep, setAgeStep] = useState<AgeStep>('loading');
  const [challengeFor, setChallengeFor] = useState<ChallengeIntent | null>(null);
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

  // The gate is read before the sign-in card is painted: an unreadable store
  // falls back to asking, never to letting someone through.
  useEffect(() => {
    let alive = true;
    readAgeGate()
      .then((record) => {
        if (!alive) return;
        setAgeStep(!record ? 'ask' : record.ageBand === 'adult' ? 'adult' : 'child');
      })
      .catch(() => {
        if (alive) setAgeStep('ask');
      });
    return () => {
      alive = false;
    };
  }, []);

  const confirmAdult = async () => {
    await recordAdultConfirmation();
    setAgeStep('adult');
  };

  /**
   * The neutral screen only reports the age group. The birth date itself is
   * thrown away here, so nothing more specific is ever stored.
   */
  const onAgeResult = async (band: AgeBand) => {
    // A child answer moves the whole device to the child-safe tree: no account,
    // no purchases and no outside links. An adult answer stays on this screen.
    if (band === 'adult') {
      await recordAgeBand(band);
      setAgeStep('adult');
      return;
    }
    await setBand(band);
  };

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

  /**
   * Support opens the device's mail app, which leaves kalquira, so it sits
   * behind the adult challenge. The Privacy Policy and Terms now open as
   * native screens and need no gate.
   */
  const openSupportEmail = (email?: string) => {
    if (!email) return;
    setError(null);
    setChallengeFor({ kind: 'link', url: `mailto:${email}` });
  };

  const onChallengePassed = async () => {
    const intent = challengeFor;
    setChallengeFor(null);
    if (!intent) return;
    if (intent.kind === 'adult-confirm') {
      await confirmAdult();
      return;
    }
    try {
      await Linking.openURL(intent.url);
    } catch {
      setError('That link could not be opened on this device.');
    }
  };

  const ageContent =
    ageStep === 'loading' ? (
      <View style={styles.ageCenter}>
        <ActivityIndicator color={colors.ink} />
      </View>
    ) : ageStep === 'child' ? (
      <View style={styles.agePage}>
        <View style={styles.card}>
          <Text style={styles.ageEmoji}>🙋</Text>
          <Text style={styles.cardTitle}>Ask a grown-up</Text>
          <Text style={styles.cardSub}>{childHandoffText()}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Parent or guardian: continue"
            onPress={() => setChallengeFor({ kind: 'adult-confirm' })}
            style={({ pressed }) => [styles.googleButton, pressed && styles.pressed]}
          >
            <Text style={styles.googleText}>I’m the parent or guardian</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => setAgeStep('ask')}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Back</Text>
          </Pressable>
        </View>
      </View>
    ) : (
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
                Use your Google account. It keeps the unlocked classes and plan in one place, on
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
                For parents and guardians. By continuing you confirm you are 18 or older and the
                parent or guardian of the child using this app. We collect your Google sign-in
                email, your plan and purchase status, a consent receipt, and this device’s
                notification token — nothing about your child.
              </Text>
              <Text style={styles.legalText}>
                Read the{' '}
                <Text
                  style={styles.legalLink}
                  onPress={() => router.push('/terms')}
                  accessibilityRole="link"
                >
                  Terms of Service
                </Text>{' '}
                and{' '}
                <Text
                  style={styles.legalLink}
                  onPress={() => router.push('/privacy')}
                  accessibilityRole="link"
                >
                  Privacy Policy
                </Text>
                .
              </Text>
              {supportEmail ? (
                <Text style={styles.legalText}>
                  Questions or data requests?{' '}
                  <Text
                    style={styles.legalLink}
                    onPress={() => openSupportEmail(supportEmail)}
                    accessibilityRole="link"
                  >
                    {supportEmail}
                  </Text>
                </Text>
              ) : null}
              <Text style={styles.noticeVersion}>Privacy notice {privacyNoticeVersion}</Text>
            </View>

            <View style={styles.freeNote}>
              <Text style={styles.freeText}>
                Two games in every class are free after you sign in. Nursery and every class unlock
                with one Google Play payment — buy only what your child needs.
              </Text>
            </View>

            {/* Returns this phone to the child-safe tree without an account. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Use this phone for a child instead"
              onPress={() => setAgeStep('ask')}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Use this phone for a child</Text>
            </Pressable>
          </PageWrap>
        </ScrollView>
      </KeyboardAvoidingView>
    );

  // The neutral age screen paints its own Screen; it is shown on its own so
  // that the sign-in card cannot appear behind it.
  if (ageStep === 'ask') {
    return (
      <>
        <NeutralAgeScreen onResult={(band) => void onAgeResult(band)} />
        {challengeFor ? (
          <AdultChallenge
            visible
            onPass={() => void onChallengePassed()}
            onCancel={() => setChallengeFor(null)}
            reason="Only a parent or guardian aged 18 or over can set up an account."
          />
        ) : null}
      </>
    );
  }

  return (
    <Screen>
      {ageContent}
      {challengeFor ? (
        <AdultChallenge
          visible
          onPass={() => void onChallengePassed()}
          onCancel={() => setChallengeFor(null)}
          reason={
            challengeFor.kind === 'adult-confirm'
              ? 'Only a parent or guardian aged 18 or over can set up an account.'
              : 'External links are for parents. Confirm you are an adult to continue.'
          }
        />
      ) : null}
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
  agePage: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  ageCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ageEmoji: {
    fontSize: 44,
    textAlign: 'center',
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
    marginTop: 6,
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
  secondaryButton: {
    marginTop: 10,
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.muted,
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
    textAlign: 'center',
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
  noticeVersion: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    opacity: 0.8,
  },
});
