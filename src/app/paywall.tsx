import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ParentGate } from '@/components/ParentGate';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import { isParentSessionUnlocked, subscribeParentSession } from '@/lib/parentPin';
import { freeActivitiesPerDay } from '@/config/firebase';
import { describeAuthError, useAuth } from '@/lib/auth';
import { useBilling } from '@/lib/billing';
import { useRazorpay } from '@/lib/billing/razorpay';
import { PLANS, TIERS, type SingleClassId, type Tier, type TierId } from '@/lib/billing/catalog';
import { CLASS_ACTIVITIES } from '@/data/activities';
import { useEntitlement } from '@/lib/entitlement';
import { classInfo, colors, shadow, type Grade } from '@/theme';

const NAVY = colors.ink;
const NAVY_TEXT = '#FFFFFF';

const CLASS_GRADES: Grade[] = [1, 2, 3, 4, 5];

const readClass = (value: string | string[] | undefined): SingleClassId | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'nursery') return 'nursery';
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 5 ? (parsed as Grade) : null;
};

const classLabel = (value: SingleClassId) =>
  value === 'nursery' ? 'Nursery' : `Class ${value}`;

const formatUntil = (value: number | null) =>
  value ? new Date(value).toLocaleDateString() : 'active';

const termLabel = (tier: Tier) => (tier.kind === 'lifetime' ? 'once' : '/year');

const planTitle = (tier: Tier) => (tier.kind === 'family' ? 'all classes' : tier.title);

/** One plan row: Family Pass (dark anchor), Single class and Lifetime. */
function PlanCard({
  tier,
  price,
  selected,
  active,
  onSelect,
}: {
  tier: Tier;
  price: string | null;
  selected: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  const anchor = tier.kind === 'family';
  const ink = anchor ? NAVY_TEXT : colors.ink;
  const sub = anchor ? 'rgba(255,255,255,0.72)' : colors.muted;

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={`${tier.title}, ${price ?? 'price in Google Play'}, ${tier.subtitle}`}
      onPress={onSelect}
      style={({ pressed }) => [
        styles.plan,
        anchor ? styles.planAnchor : styles.planLight,
        selected && !anchor && styles.planSelected,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.planRow}>
        <View
          style={[
            styles.radio,
            anchor && styles.radioAnchor,
            selected && styles.radioOn,
            selected && anchor && styles.radioOnAnchor,
          ]}
        >
          {selected ? <View style={[styles.radioDot, anchor && styles.radioDotAnchor]} /> : null}
        </View>

        <View style={styles.planText}>
          <View style={styles.planTitleRow}>
            <Text style={[styles.planTitle, { color: ink }]}>{tier.title}</Text>
            {tier.badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{tier.badge}</Text>
              </View>
            ) : null}
            {active ? (
              <View style={styles.activeChip}>
                <Text style={styles.activeChipText}>Active</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.planSub, { color: sub }]}>{tier.subtitle}</Text>
        </View>

        <View style={styles.priceWrap}>
          <Text style={[styles.price, { color: ink }]}>{price ?? '—'}</Text>
          <Text style={[styles.priceSuffix, { color: sub }]}>{termLabel(tier)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function PaywallScreen() {
  const params = useLocalSearchParams<{ grade?: string | string[] }>();
  const router = useRouter();
  const focusedClass = readClass(params.grade);
  const { user, signOut, deleteAccount } = useAuth();
  const {
    owner,
    refresh,
    unlockedClasses,
    isClassUnlocked,
    classUntil,
    plan,
    trialEndsAt,
    traceUnlocked,
    locked,
    allowanceRemaining,
  } = useEntitlement();
  const {
    available,
    connected,
    loadingPrices,
    busyTier,
    restoring,
    error: billingError,
    clearError,
    priceFor,
    buy,
    restore,
  } = useBilling();
  // UPI / cards through Razorpay, beside Google Play. Nothing here replaces
  // the Play flow above; it is a second payment source on the same plan.
  const razorpay = useRazorpay();

  const unlockedParent = useSyncExternalStore(
    subscribeParentSession,
    isParentSessionUnlocked,
    isParentSessionUnlocked,
  );
  // Which Google Play action is waiting for the parent PIN, if any.
  const [gateAction, setGateAction] = useState<
    'buy' | 'razorpay' | 'restore' | 'signOut' | 'delete' | null
  >(null);
  const [selectedTier, setSelectedTier] = useState<TierId>('family_annual');
  const [selectedGrade, setSelectedGrade] = useState<SingleClassId>(focusedClass ?? 1);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const tier = TIERS.find((entry) => entry.id === selectedTier) ?? TIERS[0];
  // Every class is its own Play product, so the single-class card shows the
  // live price of the class (or Nursery) the parent has picked.
  const price = priceFor(tier.id, tier.kind === 'single' ? selectedGrade : undefined);
  const razorpayPrice = razorpay.priceFor(
    tier.id,
    tier.kind === 'single' ? selectedGrade : undefined,
  );
  const working = busyTier !== null || restoring || razorpay.busy;
  const totalActivities = CLASS_GRADES.reduce(
    (sum, grade) => sum + CLASS_ACTIVITIES[grade].length,
    0,
  );
  const planActive = plan !== 'free';
  // A single-class plan opens Nursery or one numbered class; the entitlement
  // carries Nursery as its own flag, so read it back for the status copy.
  const singleLabel =
    unlockedClasses.length > 0
      ? `Class ${unlockedClasses[0]}`
      : traceUnlocked
        ? 'Nursery'
        : 'Single class';
  const individualPlan = tier.kind === 'single';
  const classPrice = priceFor(
    'single_annual',
    typeof selectedGrade === 'number' ? selectedGrade : 1,
  );
  const nurseryClassPrice = priceFor('single_annual', 'nursery');

  const tierActive = (entry: Tier) =>
    entry.kind === 'single'
      ? plan === 'single_annual'
      : entry.kind === 'family'
        ? plan === 'family_annual'
        : plan === 'lifetime';

  const runPurchase = async () => {
    if (working) return;
    setError(null);
    setMessage(null);
    clearError();
    try {
      const outcome = await buy(tier.id, {
        grade: tier.kind === 'single' ? selectedGrade : undefined,
      });
      if (outcome === 'cancelled') {
        setMessage('Google Play was closed. Nothing was charged.');
        return;
      }
      if (outcome === 'pending') {
        setMessage(
          'Google Play is waiting for your payment to clear. Your classes open as soon as it does.',
        );
        return;
      }
      await refresh(true);
      Alert.alert(
        `${tier.title} unlocked 🎉`,
        tier.kind === 'single'
          ? `${classLabel(selectedGrade)} is open now.`
          : tier.kind === 'lifetime'
            ? 'Every class and Nursery are open for good.'
            : 'Every class and Nursery are open for one year.',
      );
      router.replace('/');
    } catch (purchaseError) {
      setError(
        purchaseError instanceof Error && purchaseError.message
          ? purchaseError.message
          : 'Could not start the Google Play purchase. Please try again.',
      );
    }
  };

  const runRestore = async () => {
    if (working) return;
    setError(null);
    setMessage(null);
    clearError();
    try {
      const outcome = await restore();
      if (outcome === 'unavailable') {
        setMessage('Open the app on Android to restore purchases from Google Play.');
        return;
      }
      if (outcome === 'none') {
        setMessage('No purchase found on this Google account.');
        return;
      }
      await refresh(true);
      setMessage('Your purchase is back. Every class it covers is open again.');
    } catch (restoreError) {
      setError(
        restoreError instanceof Error && restoreError.message
          ? restoreError.message
          : 'Could not restore purchases. Please try again.',
      );
    }
  };

  // UPI/card via Razorpay. The plan and price are confirmed by the Worker; the
  // entitlement only opens after the server verifies the payment signature.
  const runRazorpayPurchase = async () => {
    if (working) return;
    setError(null);
    setMessage(null);
    try {
      const outcome = await razorpay.buy(tier.id, {
        grade: tier.kind === 'single' ? selectedGrade : undefined,
      });
      if (outcome === 'cancelled') {
        setMessage('The Razorpay payment was closed. Nothing was charged.');
        return;
      }
      // `razorpay.buy` already refreshed the entitlement after the Worker
      // verified the payment, so nothing else is needed before celebrating.
      Alert.alert(
        `${tier.title} unlocked 🎉`,
        tier.kind === 'single'
          ? `${classLabel(selectedGrade)} is open now.`
          : tier.kind === 'lifetime'
            ? 'Every class and Nursery are open for good.'
            : 'Every class and Nursery are open for one year.',
      );
      router.replace('/');
    } catch (purchaseError) {
      setError(
        purchaseError instanceof Error && purchaseError.message
          ? purchaseError.message
          : 'Could not complete the Razorpay payment. Please try again.',
      );
    }
  };

  // Purchases and restores change the plan on this account, so they ask for
  // the parent PIN unless the session was already unlocked.
  const pay = () => {
    if (working) return;
    if (!unlockedParent) {
      setGateAction('buy');
      return;
    }
    void runPurchase();
  };

  const restorePurchases = () => {
    if (working) return;
    if (!unlockedParent) {
      setGateAction('restore');
      return;
    }
    void runRestore();
  };

  // Razorpay checkout is a purchase too, so it goes through the same parent
  // gate (Google Play Families Policy).
  const payWithRazorpay = () => {
    if (working) return;
    if (!unlockedParent) {
      setGateAction('razorpay');
      return;
    }
    void runRazorpayPurchase();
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

  // Signing out and deleting the account are parent actions too, so they sit
  // behind the same gate as purchases.
  const requestSignOut = () => {
    if (!unlockedParent) {
      setGateAction('signOut');
      return;
    }
    void logOut();
  };

  const requestDelete = () => {
    if (!unlockedParent) {
      setGateAction('delete');
      return;
    }
    setConfirmingDelete(true);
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

  const shownError = error ?? billingError;

  return (
    <Screen>
      <TopBar
        title="Unlock every class"
        subtitle={connected ? 'Google Play · buy once' : 'Plans'}
        accent={NAVY}
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          {owner ? (
            <View style={[styles.card, styles.activeCard]}>
              <Text style={styles.emoji}>👑</Text>
              <Text style={styles.title}>Owner access</Text>
              <Text style={styles.body}>
                {`Every class and Nursery are unlocked for ${user?.email ?? 'this account'} — free, forever, no payment needed.`}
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
              <View style={styles.hero}>
                <Text style={styles.kicker}>KALQUIRA · CLASSES 1–5</Text>
                <Text style={styles.heroTitle}>All 5 classes,{'\n'}one plan</Text>
                <Text style={styles.heroSub}>
                  Your child keeps every star and every bit of progress. Choose how you would like
                  to keep playing.
                </Text>
              </View>

              <View style={styles.features}>
                <View style={[styles.feature, { backgroundColor: colors.goodSoft }]}>
                  <Text style={styles.featureEmoji}>🎯</Text>
                  <Text style={styles.featureTitle}>{totalActivities} activities</Text>
                  <Text style={styles.featureSub}>across all 5 classes</Text>
                </View>
                <View style={[styles.feature, { backgroundColor: colors.primarySoft }]}>
                  <Text style={styles.featureEmoji}>👶</Text>
                  <Text style={styles.featureTitle}>3 children</Text>
                  <Text style={styles.featureSub}>separate progress each</Text>
                </View>
                <View style={[styles.feature, { backgroundColor: colors.goldSoft }]}>
                  <Text style={styles.featureEmoji}>✍️</Text>
                  <Text style={styles.featureTitle}>Nursery</Text>
                  <Text style={styles.featureSub}>Trace &amp; Write included</Text>
                </View>
                <View style={[styles.feature, { backgroundColor: colors.claySoft }]}>
                  <Text style={styles.featureEmoji}>📶</Text>
                  <Text style={styles.featureTitle}>Works offline</Text>
                  <Text style={styles.featureSub}>no ads, ever</Text>
                </View>
              </View>

              {planActive ? (
                <View style={styles.statusCard}>
                  <Text style={styles.statusTitle}>
                    {owner
                      ? 'Owner access is active'
                      : plan === 'trial'
                        ? 'Your 3-day trial is active'
                        : plan === 'lifetime'
                          ? 'Lifetime access is active'
                          : plan === 'family_annual'
                            ? 'Family Pass is active'
                            : `${singleLabel} is active`}
                  </Text>
                  <Text style={styles.statusBody}>
                    {plan === 'trial'
                      ? `3 activities a day across every class and Nursery until ${formatUntil(trialEndsAt)}.`
                      : plan === 'lifetime'
                        ? 'Every class + Nursery, forever.'
                        : plan === 'family_annual'
                          ? `Every class + Nursery until ${formatUntil(classUntil(unlockedClasses[0] ?? 1))}.`
                          : `${singleLabel} until ${formatUntil(classUntil(unlockedClasses[0] ?? 1))}. ${singleLabel === 'Nursery' ? 'Classes 1–5 are in the Family Pass.' : 'Nursery is included in the Family Pass.'}`}
                  </Text>
                </View>
              ) : (
                <View style={styles.statusCard}>
                  <Text style={styles.statusTitle}>
                    {locked
                      ? 'Your 3-day free trial has ended'
                      : `${allowanceRemaining} of ${freeActivitiesPerDay} free activities left today`}
                  </Text>
                  <Text style={styles.statusBody}>
                    {locked
                      ? 'Nursery and Classes 1–5 are locked. Choose a plan to open them: the Family Pass or Lifetime opens everything, a single class opens Nursery or one class.'
                      : 'The 3-day trial opens every class and Nursery for three activity starts a day. They reset tomorrow; a plan removes the daily limit.'}
                  </Text>
                </View>
              )}

              <Text style={styles.sectionTitle}>Choose a plan</Text>
              <Text style={styles.sectionHint}>
                Annual plans renew automatically through Google Play until cancelled. Lifetime is
                one payment. Prices include GST.
              </Text>

              <View accessibilityRole="radiogroup">
                {PLANS.map((entry) => (
                  <PlanCard
                    key={entry.id}
                    tier={entry}
                    price={priceFor(
                      entry.id,
                      entry.kind === 'single' ? selectedGrade : undefined,
                    )}
                    selected={selectedTier === entry.id}
                    active={tierActive(entry)}
                    onSelect={() => {
                      setSelectedTier(entry.id);
                      setMessage(null);
                      setError(null);
                      clearError();
                    }}
                  />
                ))}
              </View>

              {individualPlan ? (
                <View style={styles.gradeBox}>
                  <Text style={styles.gradeLabel}>What should this plan open?</Text>
                  <View style={styles.gradeRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedGrade === 'nursery' }}
                      accessibilityLabel={`Nursery${traceUnlocked ? ', already open' : ''}`}
                      onPress={() => {
                        setSelectedTier('single_annual');
                        setSelectedGrade('nursery');
                        setMessage(null);
                        setError(null);
                        clearError();
                      }}
                      style={({ pressed }) => [
                        styles.gradeChip,
                        styles.nurseryChip,
                        selectedGrade === 'nursery' && {
                          borderColor: colors.gold,
                          borderWidth: 2.5,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.nurseryChipText}>Nur</Text>
                      {traceUnlocked ? <Text style={styles.gradeOpen}>✓</Text> : null}
                    </Pressable>
                    {CLASS_GRADES.map((grade) => {
                      const open = isClassUnlocked(grade);
                      const chosen = tier.kind === 'single' && selectedGrade === grade;
                      return (
                        <Pressable
                          key={grade}
                          accessibilityRole="button"
                          accessibilityState={{ selected: chosen }}
                          accessibilityLabel={`Class ${grade}${open ? ', already open' : ''}`}
                          onPress={() => {
                            setSelectedTier('single_annual');
                            setSelectedGrade(grade);
                            setMessage(null);
                            setError(null);
                            clearError();
                          }}
                          style={({ pressed }) => [
                            styles.gradeChip,
                            { backgroundColor: classInfo[grade].soft },
                            chosen && { borderColor: classInfo[grade].color, borderWidth: 2.5 },
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={[styles.gradeChipText, { color: classInfo[grade].color }]}>
                            {grade}
                          </Text>
                          {open ? <Text style={styles.gradeOpen}>✓</Text> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.gradeNote}>
                    {selectedGrade === 'nursery'
                      ? `Nursery Trace & Write only${nurseryClassPrice ? ` · ${nurseryClassPrice}` : ''}. Classes 1–5 are in the Family Pass.`
                      : `Class ${selectedGrade} only${classPrice ? ` · ${classPrice}` : ''}. Nursery and the other four classes are in the Family Pass.`}
                  </Text>
                </View>
              ) : (
                <Text style={styles.monthNote}>
                  {tier.kind === 'lifetime'
                    ? 'One payment · every class · GST included'
                    : 'Billed yearly · every class · GST included'}
                </Text>
              )}

              {loadingPrices ? (
                <Text style={styles.loadingText}>Loading prices from Google Play…</Text>
              ) : null}
              {!available ? (
                <Text style={styles.loadingText}>
                  Purchases open in Google Play on the Android app.
                </Text>
              ) : null}

              {message ? <Text style={styles.message}>{message}</Text> : null}
              {shownError ? <Text style={styles.error}>{shownError}</Text> : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  price
                    ? `Unlock ${planTitle(tier)} for ${price}`
                    : `Unlock ${planTitle(tier)} in Google Play`
                }
                accessibilityState={{ disabled: working || !available }}
                disabled={working || !available}
                onPress={pay}
                style={({ pressed }) => [
                  styles.primary,
                  (pressed || working || !available) && styles.pressed,
                ]}
              >
                {busyTier !== null ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryText}>
                    {tier.kind === 'family'
                      ? `Unlock all classes${price ? ` — ${price}` : ''}`
                      : tier.kind === 'lifetime'
                        ? `Pay once${price ? ` — ${price}` : ''}`
                        : `Unlock ${classLabel(selectedGrade)}${price ? ` — ${price}` : ''}`}
                  </Text>
                )}
              </Pressable>

              {razorpay.available ? (
                <View style={styles.razorpayCard}>
                  <Text style={styles.razorpayTitle}>Pay with UPI, card or netbanking</Text>
                  <Text style={styles.razorpayBody}>
                    {`Secure Razorpay checkout${razorpayPrice ? ` · ${razorpayPrice}` : ''}. ${tier.kind === 'lifetime' ? 'One payment, never expires.' : 'One year, no auto-renew.'} Google Play billing above stays available.`}
                  </Text>
                  {razorpay.busy ? (
                    <View style={styles.razorpayBusy}>
                      <ActivityIndicator color={NAVY} size="small" />
                      <Text style={styles.razorpayBusyText}>
                        {razorpay.verifying ? 'Confirming your payment…' : 'Opening Razorpay…'}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Cancel the Razorpay payment"
                        onPress={razorpay.cancel}
                        style={({ pressed }) => [
                          styles.razorpayCancel,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.razorpayCancelText}>Cancel</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        razorpayPrice
                          ? `Pay with UPI or card for ${razorpayPrice}`
                          : 'Pay with UPI or card'
                      }
                      accessibilityState={{ disabled: working }}
                      disabled={working}
                      onPress={payWithRazorpay}
                      style={({ pressed }) => [
                        styles.razorpayButton,
                        (pressed || working) && styles.pressed,
                      ]}
                    >
                      <Text style={styles.razorpayButtonText}>
                        {`Pay with UPI or card${razorpayPrice ? ` — ${razorpayPrice}` : ''}`}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={locked ? 'Back to home' : 'Keep the free games for today'}
                onPress={() => router.replace('/')}
                style={({ pressed }) => [styles.freeButton, pressed && styles.pressed]}
              >
                <Text style={styles.freeButtonText}>
                  {locked ? 'Back to home →' : `Keep ${freeActivitiesPerDay} free activities a day →`}
                </Text>
              </Pressable>

              <Text style={styles.finePrint}>
                Annual plans renew automatically through Google Play until cancelled in Play →
                Subscriptions. Lifetime is one payment. Prices include GST. Razorpay payments
                are one-time (one year, or never expiring for Lifetime) and do not renew.
                Refunds follow the store that took the payment.
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Restore purchases from Google Play"
                disabled={working}
                onPress={restorePurchases}
                style={({ pressed }) => [styles.restore, pressed && styles.pressed]}
              >
                {restoring ? (
                  <ActivityIndicator color={colors.ink} size="small" />
                ) : (
                  <Text style={styles.restoreText}>Restore purchase</Text>
                )}
              </Pressable>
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
                onPress={requestSignOut}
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
                onPress={requestDelete}
                style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
              >
                <Text style={styles.deleteLinkText}>Delete my account</Text>
              </Pressable>
            )}
          </View>
        </PageWrap>
      </ScrollView>

      <Modal
        visible={gateAction !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setGateAction(null)}
      >
        <View style={styles.gateBackdrop}>
          <ParentGate
            title={
              gateAction === 'buy' || gateAction === 'razorpay'
                ? 'Parent check before paying'
                : gateAction === 'signOut'
                  ? 'Parent check before signing out'
                  : gateAction === 'delete'
                    ? 'Parent check before deleting'
                    : 'Parent check'
            }
            onCancel={() => setGateAction(null)}
            onUnlocked={() => {
              const action = gateAction;
              setGateAction(null);
              if (action === 'buy') void runPurchase();
              if (action === 'razorpay') void runRazorpayPurchase();
              if (action === 'restore') void runRestore();
              if (action === 'signOut') void logOut();
              if (action === 'delete') setConfirmingDelete(true);
            }}
          />
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gateBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 20, 40, 0.45)',
  },
  scroll: {
    paddingTop: 6,
    paddingBottom: 30,
  },
  hero: {
    paddingHorizontal: 2,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: colors.muted,
  },
  heroTitle: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 6,
  },
  heroSub: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 8,
    maxWidth: 520,
  },
  features: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 18,
  },
  feature: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 140,
    borderRadius: 18,
    padding: 13,
  },
  featureEmoji: {
    fontSize: 20,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 6,
  },
  featureSub: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 2,
  },
  statusCard: {
    backgroundColor: colors.goodSoft,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.good,
    padding: 14,
    marginTop: 16,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.good,
  },
  statusBody: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
    opacity: 0.8,
    marginTop: 3,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 24,
  },
  sectionHint: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 3,
    marginBottom: 12,
  },
  plan: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 10,
    ...shadow,
  },
  planAnchor: {
    backgroundColor: NAVY,
  },
  planLight: {
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.line,
    borderStyle: 'dashed',
  },
  planSelected: {
    borderColor: colors.ink,
    borderStyle: 'solid',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#C9C3D6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioAnchor: {
    borderColor: 'rgba(255,255,255,0.55)',
  },
  radioOn: {
    borderColor: '#FFFFFF',
  },
  radioOnAnchor: {
    borderColor: '#FFFFFF',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.ink,
  },
  radioDotAnchor: {
    backgroundColor: '#FFFFFF',
  },
  planText: {
    flex: 1,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  planTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  badge: {
    backgroundColor: '#B7E4C7',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#1B4332',
  },
  activeChip: {
    backgroundColor: colors.goodSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  activeChipText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: colors.good,
  },
  planSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  priceWrap: {
    alignItems: 'flex-end',
  },
  price: {
    fontSize: 22,
    fontWeight: '900',
  },
  priceSuffix: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  gradeBox: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginTop: 4,
  },
  gradeLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  gradeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  gradeChip: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeChipText: {
    fontSize: 20,
    fontWeight: '900',
  },
  nurseryChip: {
    width: 64,
    backgroundColor: colors.goldSoft,
  },
  nurseryChipText: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.gold,
  },
  gradeOpen: {
    fontSize: 10,
    color: colors.good,
    fontWeight: '900',
  },
  gradeNote: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 10,
  },
  monthNote: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.good,
    textAlign: 'center',
    marginTop: 10,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    marginTop: 12,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 12,
  },
  error: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.bad,
    textAlign: 'center',
    marginTop: 12,
  },
  primary: {
    backgroundColor: NAVY,
    borderRadius: 20,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  freeButton: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  freeButtonText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  finePrint: {
    fontSize: 11,
    lineHeight: 17,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
  },
  restore: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  restoreText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  razorpayCard: {
    marginTop: 14,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  razorpayTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  razorpayBody: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
  },
  razorpayButton: {
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: NAVY,
    paddingVertical: 14,
    alignItems: 'center',
  },
  razorpayButtonText: {
    fontSize: 14,
    fontWeight: '900',
    color: NAVY,
  },
  razorpayBusy: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  razorpayBusyText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  razorpayCancel: {
    marginLeft: 'auto',
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  razorpayCancelText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.bad,
    textDecorationLine: 'underline',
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
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 10,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 8,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  account: {
    marginTop: 26,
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
});
