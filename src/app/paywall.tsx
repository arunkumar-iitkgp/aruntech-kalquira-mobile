import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { CLASS_ACTIVITIES } from '@/data/activities';
import { requestsConfigured } from '@/lib/access';
import { describeAuthError, useAuth } from '@/lib/auth';
import { CLASS_GRADES, useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { CheckoutError, paymentsConfigured, startCheckout } from '@/lib/purchase';
import { classInfo, colors, shadow, type Grade } from '@/theme';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const formatUntil = (value: number | null) =>
  value ? new Date(value).toLocaleDateString() : 'active';

export default function PaywallScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const { user, signOut, deleteAccount } = useAuth();
  const { owner, refresh, checking, classUntil, isClassUnlocked, requestStatus, requestedGrade } =
    useEntitlement();
  const [selected, setSelected] = useState<Grade>(() => parseGrade(params.grade));
  const [linkedGrade, setLinkedGrade] = useState<Grade>(() => parseGrade(params.grade));

  // A route param change (`/paywall?grade=3`) updates the picker without an
  // effect, which would otherwise re-render the screen a second time.
  const paramGrade = parseGrade(params.grade);
  if (paramGrade !== linkedGrade) {
    setLinkedGrade(paramGrade);
    setSelected(paramGrade);
  }
  const [busy, setBusy] = useState<'pay' | 'check' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const info = classInfo[selected];
  const games = CLASS_ACTIVITIES[selected].length;
  const selectedActive = isClassUnlocked(selected);
  const selectedUntil = classUntil(selected);
  const working = busy !== null || checking;

  const perks = [
    `All ${games} games in ${info.name}`,
    'Access for one full year',
    `Other classes are bought separately for ${priceLabel}`,
    `${freeActivitiesPerClass} free games stay free in every class`,
    'Stars and progress stay on the device',
  ];

  /** Claims are updated by the server; give it a few seconds to land. */
  const checkUntilUnlocked = async (grade: Grade, attempts: number) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const unlocked = await refresh(true);
      if (unlocked.includes(grade)) return true;
      await wait(2000);
    }
    return false;
  };

  const pay = async () => {
    if (selectedActive) return;
    setError(null);
    setMessage(null);
    setBusy('pay');
    try {
      const outcome = await startCheckout(selected);
      if (outcome === 'cancelled') {
        setMessage('Checkout closed. If the payment went through, tap “I have paid”.');
        return;
      }

      setMessage(`Payment received. Confirming ${info.name}…`);
      if (await checkUntilUnlocked(selected, 8)) {
        Alert.alert(
          `${info.name} unlocked 🎉`,
          `You now have one year of access to every game in ${info.name}.`,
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
      if (await checkUntilUnlocked(selected, 3)) {
        Alert.alert(`${info.name} unlocked 🎉`, `Enjoy one year of ${info.name}.`);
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

  const askOwner = () => {
    router.push(`/access?grade=${selected}`);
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
      <TopBar title="Choose your class" subtitle={`${priceLabel} per class · one year`} accent="#7048E8" />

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
                <Text style={styles.kicker}>ONE CLASS · ONE YEAR</Text>
                <Text style={styles.title}>Pick a class</Text>
                <Text style={styles.body}>
                  {`${priceLabel} unlocks every game in one class for a full year. Each class is paid for separately, and the first ${freeActivitiesPerClass} games in every class stay free.`}
                </Text>

                <View style={styles.classGrid}>
                  {CLASS_GRADES.map((grade) => {
                    const gradeInfo = classInfo[grade];
                    const active = isClassUnlocked(grade);
                    const until = classUntil(grade);
                    const isSelected = grade === selected;

                    return (
                      <Pressable
                        key={grade}
                        accessibilityRole="button"
                        accessibilityLabel={
                          active
                            ? `Class ${grade}, active until ${formatUntil(until)}`
                            : `Choose Class ${grade} for ${priceLabel} a year`
                        }
                        onPress={() => setSelected(grade)}
                        style={({ pressed }) => [
                          styles.classChip,
                          { borderColor: gradeInfo.color, backgroundColor: gradeInfo.soft },
                          isSelected && styles.classChipSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.classChipEmoji}>{gradeInfo.emoji}</Text>
                        <Text style={[styles.classChipTitle, { color: gradeInfo.color }]}>
                          {gradeInfo.name}
                        </Text>
                        <Text style={styles.classChipSub}>
                          {active
                            ? until
                              ? `Until ${formatUntil(until)}`
                              : 'Active'
                            : `${CLASS_ACTIVITIES[grade].length} games · ${priceLabel}`}
                        </Text>
                        {active ? <Text style={styles.classChipCheck}>✓</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.priceRow}>
                  <Text style={styles.price}>{priceLabel}</Text>
                  <Text style={styles.priceNote}>per class, one year</Text>
                </View>

                <View style={styles.perks}>
                  {perks.map((perk) => (
                    <View key={perk} style={styles.perkRow}>
                      <Text style={styles.perkTick}>✓</Text>
                      <Text style={styles.perkText}>{perk}</Text>
                    </View>
                  ))}
                </View>

                {selectedActive ? (
                  <View style={styles.activeNote}>
                    <Text style={styles.activeNoteTitle}>
                      {info.name} is already active
                    </Text>
                    <Text style={styles.activeNoteText}>
                      {selectedUntil
                        ? `Every game in ${info.name} is open until ${formatUntil(selectedUntil)}. Pick another class above to buy it too.`
                        : `Every game in ${info.name} is open on this account.`}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Pay ${priceLabel} for one year of Class ${selected}`}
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
                          ? `Pay ${priceLabel} for Class ${selected} & unlock`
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

                {!selectedActive ? (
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

                {requestsConfigured && !selectedActive ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ask the owner for Class ${selected}`}
                    onPress={askOwner}
                    style={({ pressed }) => [styles.askLink, pressed && styles.pressed]}
                  >
                    <Text style={styles.askLinkText}>
                      {requestStatus === 'pending' && requestedGrade === selected
                        ? 'Request sent ✓ · check owner approval'
                        : `No payment? Ask the owner for Class ${selected}`}
                    </Text>
                  </Pressable>
                ) : null}

                {message ? <Text style={styles.message}>{message}</Text> : null}
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </View>

              <View style={styles.freeBox}>
                <Text style={styles.freeTitle}>What stays free</Text>
                <Text style={styles.freeText}>
                  {`The first ${freeActivitiesPerClass} games in each class are always free. Buying a class for a year opens every remaining game in that class.`}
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
                onPress={() => void signOut()}
                style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
              >
                <Text style={styles.signOutText}>Sign out</Text>
              </Pressable>
            </View>

            {confirmingDelete ? (
              <View style={styles.dangerBox}>
                <Text style={styles.dangerTitle}>Delete your account permanently?</Text>
                <Text style={styles.dangerText}>
                  {`The sign-in for ${user?.email ?? 'this account'} and every class unlocked on it will be removed for good. Stars saved on this device stay. This cannot be undone.`}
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
              classes unlocked on it and any request you send to the owner. There are no ads and
              no analytics.
            </Text>
            <Text style={styles.privacyText}>
              Deleting your account removes your sign-in, your email and every class unlocked on it
              for good.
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
    borderColor: colors.line,
    padding: 12,
  },
  classChipSelected: {
    borderWidth: 3,
    shadowColor: '#3B2F5A',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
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
  classChipCheck: {
    position: 'absolute',
    top: 8,
    right: 10,
    fontSize: 14,
    fontWeight: '900',
    color: colors.good,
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
