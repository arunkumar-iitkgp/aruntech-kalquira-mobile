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
import { priceLabel } from '@/config/firebase';
import { requestsConfigured } from '@/lib/access';
import { describeAuthError, useAuth } from '@/lib/auth';
import { CLASS_GRADES, useEntitlement } from '@/lib/entitlement';
import {
  CheckoutError,
  paymentsConfigured,
  startCheckout,
  targetName,
  type PurchaseTarget,
} from '@/lib/purchase';
import { classInfo, colors, shadow, type Grade } from '@/theme';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const TRACE_ACCENT = '#7048E8';
const TRACE_SOFT = '#EFE9FF';
const TRACE_EMOJI = '✍️';

const formatUntil = (value: number | null) =>
  value ? new Date(value).toLocaleDateString() : 'active';

const readGrade = (value: string | string[] | undefined): Grade | null => {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 5 ? (parsed as Grade) : null;
};

const targetKey = (target: PurchaseTarget) =>
  target.kind === 'trace' ? 'trace' : `class-${target.grade}`;

/** One ₹499 block: Trace & Write, or one class. */
function PurchaseBlock({
  emoji,
  title,
  subtitle,
  note,
  accent,
  soft,
  open,
  until,
  focused,
  busy,
  disabled,
  onPay,
  onOpen,
}: {
  emoji: string;
  title: string;
  subtitle: string;
  note?: string;
  accent: string;
  soft: string;
  open: boolean;
  until: number | null;
  focused?: boolean;
  busy: boolean;
  disabled: boolean;
  onPay: () => void;
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        open ? `Open ${title}` : `Pay ${priceLabel} for ${title}, one year`
      }
      accessibilityState={{ disabled: !open && disabled }}
      disabled={!open && disabled}
      onPress={open ? onOpen : onPay}
      style={({ pressed }) => [
        styles.block,
        focused && { borderColor: accent, borderWidth: 2.5 },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.blockHead}>
        <View style={[styles.blockBadge, { backgroundColor: soft }]}>
          <Text style={styles.blockEmoji}>{emoji}</Text>
        </View>
        <View style={styles.blockText}>
          <Text style={styles.blockTitle}>{title}</Text>
          <Text style={styles.blockSub}>{subtitle}</Text>
        </View>
        <View
          style={[
            styles.statePill,
            open ? styles.statePillOpen : { backgroundColor: soft },
          ]}
        >
          <Text
            style={[
              styles.statePillText,
              open ? styles.statePillTextOpen : { color: accent },
            ]}
          >
            {open ? '✓ Open' : priceLabel}
          </Text>
        </View>
      </View>

      {note ? <Text style={styles.blockNote}>{note}</Text> : null}

      {open ? (
        <>
          <Text style={styles.blockUntil}>
            {until ? `Paid until ${formatUntil(until)}` : 'Open on this account'}
          </Text>
          <View style={[styles.blockButton, { backgroundColor: soft }]}>
            <Text style={[styles.blockButtonText, { color: accent }]}>Open</Text>
          </View>
        </>
      ) : (
        <View
          style={[
            styles.blockButton,
            { backgroundColor: accent },
            disabled && styles.pressed,
          ]}
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={[styles.blockButtonText, styles.blockPayText]}>
              {paymentsConfigured ? `Pay ${priceLabel} · one year` : 'Pay & unlock'}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

export default function PaywallScreen() {
  const params = useLocalSearchParams<{ grade?: string | string[] }>();
  const router = useRouter();
  const focusedGrade = readGrade(params.grade);
  const { user, signOut, deleteAccount } = useAuth();
  const {
    owner,
    refresh,
    checking,
    isClassUnlocked,
    classUntil,
    traceUnlocked,
    traceUntil,
    requestStatus,
  } = useEntitlement();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [checkingPaid, setCheckingPaid] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const working = busyKey !== null || checkingPaid || checking;
  const stillLocked = !traceUnlocked || CLASS_GRADES.some((grade) => !isClassUnlocked(grade));

  /** Claims are updated by the server; give it a few seconds to land. */
  const checkUntilUnlocked = async (target: PurchaseTarget, attempts: number) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const snapshot = await refresh(true);
      const opened =
        target.kind === 'trace' ? snapshot.trace : snapshot.classes.includes(target.grade);
      if (opened) return true;
      await wait(2000);
    }
    return false;
  };

  const pay = async (target: PurchaseTarget) => {
    if (busyKey !== null) return;
    setError(null);
    setMessage(null);
    setBusyKey(targetKey(target));
    try {
      const outcome = await startCheckout(target);
      if (outcome === 'cancelled') {
        setMessage('Checkout closed. If the payment went through, tap “I have paid”.');
        return;
      }

      setMessage(`Payment received. Confirming ${targetName(target)} access…`);
      if (await checkUntilUnlocked(target, 8)) {
        Alert.alert(
          `${targetName(target)} unlocked 🎉`,
          `${targetName(target)} is open for one year.`,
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
      setBusyKey(null);
    }
  };

  const checkAgain = async () => {
    setError(null);
    setMessage(null);
    setCheckingPaid(true);
    try {
      const snapshot = await refresh(true);
      if (snapshot.trace || snapshot.classes.length > 0) {
        Alert.alert('Access updated 🎉', 'Every block you paid for is open for one year.');
      } else {
        setMessage(
          'Still locked. Use the same email you paid with, or ask the owner — approvals can take a little while.',
        );
      }
    } finally {
      setCheckingPaid(false);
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
        title="Unlock a block"
        subtitle={`${priceLabel} each · one year`}
        accent={focusedGrade === null ? TRACE_ACCENT : classInfo[focusedGrade].color}
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          {owner ? (
            <View style={[styles.card, styles.activeCard]}>
              <Text style={styles.emoji}>👑</Text>
              <Text style={styles.title}>Owner access</Text>
              <Text style={styles.body}>
                {`Every class and Trace & Write are unlocked for ${user?.email ?? 'this account'} — free, forever, no payment needed.`}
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
                <Text style={styles.kicker}>PAY AS YOU GO</Text>
                <Text style={styles.title}>{priceLabel} per block</Text>
                <Text style={styles.body}>
                  Trace & Write and each class are separate one-year blocks. Pay for only the
                  one your child needs — buying one block does not unlock the others.
                </Text>

                <View style={styles.priceRow}>
                  <Text style={styles.price}>{priceLabel}</Text>
                  <Text style={styles.priceNote}>each block · one year</Text>
                </View>
              </View>

              <Text style={styles.sectionTitle}>Choose a block</Text>
              <Text style={styles.sectionHint}>
                Tap the block you need — Razorpay opens for that ₹499 payment.
              </Text>

              {message ? <Text style={styles.message}>{message}</Text> : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}

              <PurchaseBlock
                emoji={TRACE_EMOJI}
                title="Trace & Write"
                subtitle="Nursery · A–Z, a–z and 1–20"
                note="A B C, a b c and 1 2 3 are free. Every other letter and number needs this block."
                accent={TRACE_ACCENT}
                soft={TRACE_SOFT}
                open={traceUnlocked}
                until={traceUntil}
                busy={busyKey === 'trace'}
                disabled={working}
                onPay={() => pay({ kind: 'trace' })}
                onOpen={() => router.push('/tracing')}
              />

              {CLASS_GRADES.map((grade) => {
                const info = classInfo[grade];
                return (
                  <PurchaseBlock
                    key={grade}
                    emoji={info.emoji}
                    title={info.name}
                    subtitle="Every game and test paper · one year"
                    note="Two games in this class stay free. The block opens all of them."
                    accent={info.color}
                    soft={info.soft}
                    open={isClassUnlocked(grade)}
                    until={classUntil(grade)}
                    focused={focusedGrade === grade}
                    busy={busyKey === `class-${grade}`}
                    disabled={working}
                    onPay={() => pay({ kind: 'class', grade })}
                    onOpen={() => router.push(`/class/${grade}`)}
                  />
                );
              })}

              {!paymentsConfigured ? (
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>
                    Online payment is not connected yet. Ask the owner to activate this account
                    ({user?.email ?? 'your email'}), then try again.
                  </Text>
                </View>
              ) : null}

              {stillLocked ? (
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
                  {checkingPaid ? (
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

              {requestsConfigured && stillLocked ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ask the owner for access"
                  onPress={() => router.push('/access')}
                  style={({ pressed }) => [styles.askLink, pressed && styles.pressed]}
                >
                  <Text style={styles.askLinkText}>
                    {requestStatus === 'pending'
                      ? 'Request sent ✓ · check owner approval'
                      : 'No payment? Ask the owner for access'}
                  </Text>
                </Pressable>
              ) : null}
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
                  {`The sign-in for ${user?.email ?? 'this account'} and any class access on it will be removed for good. Stars saved on this device stay. This cannot be undone.`}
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
              blocks unlocked on it and any request you send to the owner. There are no ads and no
              analytics.
            </Text>
            <Text style={styles.privacyText}>
              Downloaded test papers are stored on this device with an expiry date, so they can be
              used offline without a connection. Deleting your account removes your email and the
              blocks unlocked on it for good.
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
  priceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 18,
  },
  price: {
    fontSize: 40,
    fontWeight: '900',
    color: TRACE_ACCENT,
    lineHeight: 44,
  },
  priceNote: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.muted,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 22,
    marginBottom: 4,
  },
  sectionHint: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginBottom: 12,
  },
  block: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 12,
    ...shadow,
  },
  blockHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  blockBadge: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockEmoji: {
    fontSize: 24,
  },
  blockText: {
    flex: 1,
  },
  blockTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.ink,
  },
  blockSub: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 2,
  },
  statePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statePillOpen: {
    backgroundColor: colors.goodSoft,
  },
  statePillText: {
    fontSize: 13,
    fontWeight: '900',
  },
  statePillTextOpen: {
    color: colors.good,
  },
  blockNote: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 12,
  },
  blockUntil: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.good,
    marginTop: 12,
  },
  blockButton: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  blockButtonText: {
    fontSize: 15,
    fontWeight: '800',
  },
  blockPayText: {
    color: '#FFFFFF',
  },
  primary: {
    backgroundColor: TRACE_ACCENT,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: 16,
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
    marginTop: 6,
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
    marginTop: 6,
    marginBottom: 6,
  },
  error: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.bad,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 6,
  },
  infoBox: {
    backgroundColor: colors.goldSoft,
    borderRadius: 14,
    padding: 12,
    marginTop: 4,
    marginBottom: 6,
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
    color: TRACE_ACCENT,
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
