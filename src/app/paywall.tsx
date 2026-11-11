import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import { freeActivitiesPerClass, priceLabel } from '@/config/firebase';
import { requestsConfigured } from '@/lib/access';
import { describeAuthError, useAuth } from '@/lib/auth';
import { CLASS_GRADES, useEntitlement } from '@/lib/entitlement';
import { CheckoutError, paymentsConfigured, startCheckout } from '@/lib/purchase';
import { classInfo, colors, shadow } from '@/theme';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const formatUntil = (value: number | null) =>
  value ? new Date(value).toLocaleDateString() : 'active';

export default function PaywallScreen() {
  const router = useRouter();
  const { user, signOut, deleteAccount } = useAuth();
  const {
    owner,
    refresh,
    checking,
    fullAccess,
    fullAccessUntil,
    requestStatus,
  } = useEntitlement();

  const [busy, setBusy] = useState<'pay' | 'check' | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const working = busy !== null || checking;

  const perks = [
    `Every game in Classes 1 to 5 (${CLASS_GRADES.length} classes)`,
    'All cloud test papers, including offline downloads',
    'Access for one full year',
    'No subscription and no ads',
    `${freeActivitiesPerClass} free games stay free in every class`,
    'Stars and progress stay on the device',
  ];

  /** Claims are updated by the server; give it a few seconds to land. */
  const checkUntilUnlocked = async (attempts: number) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const unlocked = await refresh(true);
      if (unlocked.length === CLASS_GRADES.length) return true;
      await wait(2000);
    }
    return false;
  };

  const pay = async () => {
    if (fullAccess) return;
    setError(null);
    setMessage(null);
    setBusy('pay');
    try {
      const outcome = await startCheckout();
      if (outcome === 'cancelled') {
        setMessage('Checkout closed. If the payment went through, tap “I have paid”.');
        return;
      }

      setMessage('Payment received. Confirming your full access…');
      if (await checkUntilUnlocked(8)) {
        Alert.alert(
          'Full access unlocked 🎉',
          'Every class, every game and every test paper is open for one year.',
        );
        router.replace('/');
      } else {
        setMessage(
          'Payment is still confirming. This normally takes under a minute — tap “I have paid” again shortly.',
        );
      }
    } catch (checkoutError) {
      setError(
        checkoutError instanceof CheckoutError
          ? checkoutError.message
          : 'Could not start the payment. Please try again.',
      );
    } finally {
      setBusy(null);
    }
  };

  const checkAgain = async () => {
    setError(null);
    setMessage(null);
    setBusy('check');
    try {
      if (await checkUntilUnlocked(3)) {
        Alert.alert('Full access unlocked 🎉', 'Enjoy every class for one year.');
        router.replace('/');
      } else {
        setMessage(
          'Still locked. Use the same email you paid with, or ask the owner — approvals can take a little while.',
        );
      }
    } finally {
      setBusy(null);
    }
  };

  const logOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (signOutError) {
      setSigningOut(false);
      Alert.alert('Could not sign out', describeAuthError(signOutError));
    }
  };

  const confirmDelete = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      // On success the account is gone and this screen is replaced by login.
      await deleteAccount();
    } catch (deleteAccountError) {
      setDeleteError(describeAuthError(deleteAccountError));
      setDeleting(false);
    }
  };

  return (
    <Screen>
      <TopBar
        title="Full access"
        subtitle={`${priceLabel} · all classes · one year`}
        accent="#7048E8"
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          {owner ? (
            <View style={[styles.card, styles.activeCard]}>
              <Text style={styles.emoji}>👑</Text>
              <Text style={styles.title}>Owner access</Text>
              <Text style={styles.body}>
                {`Every class is unlocked for ${user?.email ?? 'this account'} — free, forever, no payment needed.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to games"
                onPress={() => router.replace('/')}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              >
                <Text style={styles.primaryText}>Back to games</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <Text style={styles.emoji}>🎁</Text>
                <Text style={styles.kicker}>ONE PLAN · EVERY CLASS · ONE YEAR</Text>
                <Text style={styles.title}>Unlock everything</Text>
                <Text style={styles.body}>
                  {`One payment of ${priceLabel} opens every game and every test paper in Classes 1 to 5 for a full year. The first ${freeActivitiesPerClass} games in every class stay free.`}
                </Text>

                <View style={styles.classGrid}>
                  {CLASS_GRADES.map((grade) => {
                    const info = classInfo[grade];
                    return (
                      <View
                        key={grade}
                        style={[
                          styles.classChip,
                          { borderColor: info.color, backgroundColor: info.soft },
                        ]}
                      >
                        <Text style={styles.classChipEmoji}>{info.emoji}</Text>
                        <Text style={[styles.classChipTitle, { color: info.color }]}>
                          {info.name}
                        </Text>
                        <Text style={styles.classChipSub}>
                          {fullAccess ? 'Unlocked ✓' : 'Included'}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                <View style={styles.priceRow}>
                  <Text style={styles.price}>{priceLabel}</Text>
                  <Text style={styles.priceNote}>all classes, one year</Text>
                </View>

                <View style={styles.perks}>
                  {perks.map((perk) => (
                    <View key={perk} style={styles.perkRow}>
                      <Text style={styles.perkTick}>✓</Text>
                      <Text style={styles.perkText}>{perk}</Text>
                    </View>
                  ))}
                </View>

                {fullAccess ? (
                  <View style={styles.activeNote}>
                    <Text style={styles.activeNoteTitle}>Full access is active</Text>
                    <Text style={styles.activeNoteText}>
                      {fullAccessUntil
                        ? `Every class is open until ${formatUntil(fullAccessUntil)}.`
                        : 'Every class is open on this account.'}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Pay ${priceLabel} for every class for one year`}
                    disabled={working}
                    onPress={pay}
                    style={({ pressed }) => [
                      styles.primary,
                      (pressed || working) && styles.pressed,
                    ]}
                  >
                    {busy === 'pay' ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryText}>
                        {paymentsConfigured
                          ? `Pay ${priceLabel} & unlock every class`
                          : 'Pay & unlock'}
                      </Text>
                    )}
                  </Pressable>
                )}

                {!paymentsConfigured ? (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoText}>
                      Online payment is not connected yet. Ask the owner to activate this account
                      ({user?.email ?? 'your email'}), then tap the button below.
                    </Text>
                  </View>
                ) : null}

                {!fullAccess ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="I have paid, check again"
                    disabled={working}
                    onPress={checkAgain}
                    style={({ pressed }) => [
                      styles.secondary,
                      (pressed || working) && styles.pressed,
                    ]}
                  >
                    {busy === 'check' ? (
                      <ActivityIndicator color={colors.ink} />
                    ) : (
                      <Text style={styles.secondaryText}>I have paid — check again</Text>
                    )}
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Back to games"
                    onPress={() => router.replace('/')}
                    style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryText}>Back to games</Text>
                  </Pressable>
                )}

                {requestsConfigured && !fullAccess ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ask the owner for full access"
                    onPress={() => router.push('/access')}
                    style={({ pressed }) => [styles.askLink, pressed && styles.pressed]}
                  >
                    <Text style={styles.askLinkText}>
                      {requestStatus === 'pending'
                        ? 'Request sent ✓ · check owner approval'
                        : 'No payment? Ask the owner for full access'}
                    </Text>
                  </Pressable>
                ) : null}

                {message ? <Text style={styles.message}>{message}</Text> : null}
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </View>

              <View style={styles.freeBox}>
                <Text style={styles.freeTitle}>What stays free</Text>
                <Text style={styles.freeText}>
                  {`The first ${freeActivitiesPerClass} games in each class are always free. Full access opens every remaining game and all test papers in Classes 1 to 5.`}
                </Text>
              </View>
            </>
          )}

          <View style={styles.account}>
            <View style={styles.accountRow}>
              <View style={styles.accountText}>
                <Text style={styles.accountLabel}>Signed in as</Text>
                <Text style={styles.accountEmail} numberOfLines={1}>
                  {user?.email ?? '—'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sign out"
                disabled={signingOut}
                onPress={logOut}
                style={({ pressed }) => [
                  styles.signOut,
                  (pressed || signingOut) && styles.pressed,
                ]}
              >
                {signingOut ? (
                  <ActivityIndicator color={colors.ink} size="small" />
                ) : (
                  <Text style={styles.signOutText}>Sign out</Text>
                )}
              </Pressable>
            </View>

            {confirmingDelete ? (
              <View style={styles.dangerBox}>
                <Text style={styles.dangerTitle}>Delete your account permanently?</Text>
                <Text style={styles.dangerText}>
                  {`The sign-in for ${user?.email ?? 'this account'} and the full-access plan on it will be removed for good. Stars saved on this device stay. This cannot be undone.`}
                </Text>
                {deleteError ? <Text style={styles.dangerError}>{deleteError}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Delete my account permanently"
                  disabled={deleting}
                  onPress={confirmDelete}
                  style={({ pressed }) => [
                    styles.dangerButton,
                    (pressed || deleting) && styles.pressed,
                  ]}
                >
                  {deleting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.dangerButtonText}>Delete permanently</Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Keep my account"
                  disabled={deleting}
                  onPress={() => {
                    setConfirmingDelete(false);
                    setDeleteError(null);
                  }}
                  style={({ pressed }) => [styles.keepButton, pressed && styles.pressed]}
                >
                  <Text style={styles.keepButtonText}>Keep my account</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete my account"
                onPress={() => setConfirmingDelete(true)}
                style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
              >
                <Text style={styles.deleteLinkText}>Delete my account</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.privacyBox}>
            <Text style={styles.privacyTitle}>Your data</Text>
            <Text style={styles.privacyText}>
              Signing in shares your Google name and email. Your account stores that sign-in, the
              plan unlocked on it and any request you send to the owner. There are no ads and no
              analytics.
            </Text>
            <Text style={styles.privacyText}>
              Downloaded test papers are stored on this device with an expiry date, so they can be
              used offline without a connection. Deleting your account removes your email and the
              plan unlocked on it for good.
            </Text>
            <Text style={styles.privacyText}>
              Stars, best scores and the free games you have played are saved only on this device,
              so they stay after deletion. Uninstalling the app or clearing its data removes them.
              Payment receipts stay with Razorpay as the law requires.
            </Text>
          </View>
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: 6,
    paddingBottom: 30,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    ...shadow,
  },
  activeCard: {
    borderColor: colors.good,
    backgroundColor: colors.goodSoft,
    alignItems: 'center',
  },
  emoji: {
    fontSize: 44,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: colors.muted,
    marginTop: 10,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 4,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 8,
  },
  classGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 18,
  },
  classChip: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    borderRadius: 18,
    borderWidth: 2,
    padding: 12,
  },
  classChipEmoji: {
    fontSize: 22,
  },
  classChipTitle: {
    fontSize: 15,
    fontWeight: '900',
    marginTop: 4,
  },
  classChipSub: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 2,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 18,
  },
  price: {
    fontSize: 40,
    fontWeight: '900',
    color: '#7048E8',
    lineHeight: 44,
  },
  priceNote: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.muted,
    marginBottom: 6,
  },
  perks: {
    marginTop: 18,
    marginBottom: 20,
    gap: 10,
  },
  perkRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  perkTick: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.good,
    lineHeight: 21,
  },
  perkText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.ink,
  },
  activeNote: {
    backgroundColor: colors.goodSoft,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.good,
    padding: 14,
  },
  activeNoteTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.good,
  },
  activeNoteText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
    marginTop: 3,
  },
  primary: {
    backgroundColor: '#7048E8',
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondary: {
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.75,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 14,
  },
  error: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.bad,
    textAlign: 'center',
    marginTop: 14,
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
  askLink: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
  },
  askLinkText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#7048E8',
  },
  freeBox: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginTop: 16,
  },
  freeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  freeText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 4,
  },
  account: {
    marginTop: 20,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  accountText: {
    flex: 1,
  },
  accountLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  accountEmail: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  signOut: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink,
  },
  deleteLink: {
    alignSelf: 'flex-start',
    paddingVertical: 10,
    marginTop: 6,
  },
  deleteLinkText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.bad,
  },
  dangerBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  dangerTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.bad,
  },
  dangerText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 4,
  },
  dangerError: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.bad,
    marginTop: 8,
  },
  dangerButton: {
    marginTop: 12,
    backgroundColor: colors.bad,
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  dangerButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  keepButton: {
    marginTop: 4,
    paddingVertical: 12,
    alignItems: 'center',
  },
  keepButtonText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  privacyBox: {
    marginTop: 16,
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 8,
  },
  privacyTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
  },
  privacyText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
});
