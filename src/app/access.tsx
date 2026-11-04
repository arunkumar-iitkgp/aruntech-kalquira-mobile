import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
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
import { requestClassAccess, requestsConfigured } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { CLASS_GRADES, useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { classInfo, colors, shadow, type Grade } from '@/theme';

const formatUntil = (value: number | null) =>
  value ? new Date(value).toLocaleDateString() : 'active';

export default function AccessRequestScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const { user } = useAuth();
  const {
    owner,
    isClassUnlocked,
    classUntil,
    requestStatus,
    requestedAt,
    requestedGrade,
    refresh,
  } = useEntitlement();
  const [selected, setSelected] = useState<Grade>(() => parseGrade(params.grade));
  const [busy, setBusy] = useState<'request' | 'check' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const approvedRef = useRef(false);

  const info = classInfo[selected];
  const selectedActive = isClassUnlocked(selected);
  const selectedUntil = classUntil(selected);
  const selectedPending = requestStatus === 'pending' && requestedGrade === selected;
  const selectedDenied = requestStatus === 'denied' && requestedGrade === selected;
  const working = busy !== null;

  const celebrate = useCallback(() => {
    if (approvedRef.current) return;
    approvedRef.current = true;
    Alert.alert(
      `${info.name} unlocked 🎉`,
      `The owner approved ${info.name}. Every game in this class is open for a year.`,
    );
    router.replace('/');
  }, [info.name, router]);

  // While the page is open and a request is pending, check every 30 seconds so
  // the owner's approval unlocks the class without the user pressing a button.
  useFocusEffect(
    useCallback(() => {
      if (owner || selectedActive || !selectedPending) return;
      let alive = true;
      const timer = setInterval(async () => {
        const unlocked = await refresh(true);
        if (alive && unlocked.includes(selected)) celebrate();
      }, 30000);
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }, [celebrate, owner, refresh, selected, selectedActive, selectedPending]),
  );

  const ask = async () => {
    setError(null);
    setMessage(null);
    setBusy('request');
    try {
      await requestClassAccess(selected);
      setMessage(
        `Class ${selected} request sent. The owner will see it in Manage users and can approve it.`,
      );
      await refresh(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not send the request.',
      );
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setError(null);
    setMessage(null);
    setBusy('check');
    try {
      const unlocked = await refresh(true);
      if (unlocked.includes(selected)) {
        celebrate();
        return;
      }
      setMessage('No approval yet. The owner may still be reviewing the request.');
    } finally {
      setBusy(null);
    }
  };

  const statusText = owner
    ? 'This is the owner account. Every class is already unlocked, free, forever.'
    : selectedActive
      ? selectedUntil
        ? `Class ${selected} is already active on this account until ${formatUntil(selectedUntil)}.`
        : `Class ${selected} is already active on this account.`
      : selectedPending
        ? `Your Class ${selected} request${requestedAt ? ` from ${new Date(requestedAt).toLocaleDateString()}` : ''} is waiting for the owner. Access opens as soon as they approve it.`
        : selectedDenied
          ? `The owner did not approve the Class ${selected} request. You can ask again, or pay ${priceLabel} to unlock it instantly.`
          : `Class ${selected} is locked. Ask the owner, or pay ${priceLabel} for one year of access.`;

  return (
    <Screen>
      <TopBar title="Ask for a class" subtitle="Owner approval" accent="#7048E8" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.card}>
            <Text style={styles.emoji}>
              {owner ? '👑' : selectedActive ? '🏆' : selectedPending ? '⏳' : '🙋'}
            </Text>
            <Text style={styles.title}>
              {owner
                ? 'Owner access'
                : selectedActive
                  ? `${info.name} is active`
                  : selectedPending
                    ? 'Waiting for the owner'
                    : selectedDenied
                      ? 'Request not approved'
                      : `Ask for ${info.name}`}
            </Text>
            <Text style={styles.body}>{statusText}</Text>

            <Text style={styles.pickerLabel}>Choose the class</Text>
            <View style={styles.classGrid}>
              {CLASS_GRADES.map((grade) => {
                const gradeInfo = classInfo[grade];
                const active = isClassUnlocked(grade);
                const isSelected = grade === selected;

                return (
                  <Pressable
                    key={grade}
                    accessibilityRole="button"
                    accessibilityLabel={`Choose Class ${grade}${active ? ', already active' : ''}`}
                    onPress={() => {
                      setSelected(grade);
                      setMessage(null);
                      setError(null);
                    }}
                    style={({ pressed }) => [
                      styles.classChip,
                      { borderColor: gradeInfo.color, backgroundColor: gradeInfo.soft },
                      isSelected && styles.classChipSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.classChipEmoji}>{gradeInfo.emoji}</Text>
                    <Text style={[styles.classChipTitle, { color: gradeInfo.color }]}>
                      Class {grade}
                    </Text>
                    <Text style={styles.classChipSub}>
                      {active
                        ? classUntil(grade)
                          ? `Until ${formatUntil(classUntil(grade))}`
                          : 'Active'
                        : `${priceLabel}/year`}
                    </Text>
                    {active ? <Text style={styles.classChipCheck}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.accountRow}>
              <Text style={styles.accountLabel}>Account</Text>
              <Text style={styles.accountEmail} numberOfLines={1}>
                {user?.email ?? '—'}
              </Text>
            </View>

            {!requestsConfigured ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Requesting access needs the payment server. Ask the owner to activate{' '}
                  {user?.email ?? 'this account'} directly.
                </Text>
              </View>
            ) : null}

            {selectedActive || owner ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to games"
                onPress={() => router.replace('/')}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              >
                <Text style={styles.primaryText}>Back to games</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    selectedPending
                      ? `Check whether the owner approved Class ${selected}`
                      : `Ask the owner for Class ${selected}`
                  }
                  disabled={working || !requestsConfigured}
                  onPress={selectedPending ? check : ask}
                  style={({ pressed }) => [
                    styles.primary,
                    (pressed || working || !requestsConfigured) && styles.pressed,
                  ]}
                >
                  {busy === 'request' || busy === 'check' ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryText}>
                      {selectedPending
                        ? 'Check for approval'
                        : selectedDenied
                          ? 'Ask again'
                          : `Ask the owner for ${info.name}`}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Pay ${priceLabel} for Class ${selected}`}
                  onPress={() => router.push(`/paywall?grade=${selected}`)}
                  style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryText}>
                    Pay {priceLabel} for {info.name}
                  </Text>
                </Pressable>
              </>
            )}

            {message ? <Text style={styles.message}>{message}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>

          <View style={styles.noteCard}>
            <Text style={styles.noteEmoji}>🔐</Text>
            <Text style={styles.noteText}>
              Only the app owner can approve or deny a request. Approval gives this account one year
              of access to that class; paying on the class page unlocks it immediately without
              waiting for the owner. Each class is approved and paid for separately.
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
  },
  pickerLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.muted,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 8,
  },
  classGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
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
  },
  classChipEmoji: {
    fontSize: 22,
  },
  classChipTitle: {
    fontSize: 14,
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
  accountRow: {
    marginTop: 18,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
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
  primary: {
    backgroundColor: '#7048E8',
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 18,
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
    marginTop: 14,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.ink,
    opacity: 0.8,
  },
  noteCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginTop: 16,
  },
  noteEmoji: {
    fontSize: 20,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
});
