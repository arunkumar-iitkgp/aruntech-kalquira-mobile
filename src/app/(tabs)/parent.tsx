import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAgeMode } from '@/components/AgeGateGuard';
import { ChildSwitcher } from '@/components/ChildSwitcher';
import { ParentGate } from '@/components/ParentGate';
import { PageWrap, ProgressBar, Screen } from '@/components/ui';
import { grievanceOfficerName, supportEmail } from '@/config/legal';
import { CLASS_GRADES, formatDuration, summarizeChild } from '@/lib/analytics';
import { classLabel, useChildren } from '@/lib/children';
import {
  changeParentPin,
  isParentSessionUnlocked,
  lockParentSession,
  subscribeParentSession,
} from '@/lib/parentPin';
import { useProgress } from '@/lib/progress';
import { useTabBarClearance } from '@/lib/tabBar';
import { readTracingProgress, tracedCount } from '@/lib/tracingProgress';
import { classInfo, colors, shadow } from '@/theme';

export default function ParentScreen() {
  const router = useRouter();
  const { childSafe } = useAgeMode();
  const { children, activeChild, activeId, switchChild } = useChildren();
  const { stateFor } = useProgress();
  const tabBarSpace = useTabBarClearance();
  // Server-verified and session-only: the flag lives in memory, never on disk.
  const unlocked = useSyncExternalStore(
    subscribeParentSession,
    isParentSessionUnlocked,
    isParentSessionUnlocked,
  );
  const [changingPin, setChangingPin] = useState(false);
  const childId = activeChild?.id ?? null;
  const [tracedByChild, setTracedByChild] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!unlocked || !childId) return;
    let alive = true;
    readTracingProgress(childId)
      .then((traced) => {
        if (alive) {
          const count = tracedCount(traced);
          setTracedByChild((previous) => ({ ...previous, [childId]: count }));
        }
      })
      .catch(() => {
        // A missing file just means nothing traced yet.
      });
    return () => {
      alive = false;
    };
  }, [childId, unlocked]);

  const nurseryTraced = childId ? (tracedByChild[childId] ?? 0) : 0;

  // Child-safe mode never shows the parent dashboard, even if it is opened by
  // a deep link. A grown-up reaches parent setup from the Play tab instead.
  if (childSafe) return <Redirect href="/" />;

  if (!unlocked) {
    return (
      <Screen>
        <View style={[styles.gateWrap, { paddingBottom: tabBarSpace }]}>
          <ParentGate />
        </View>
      </Screen>
    );
  }

  const summary = summarizeChild(stateFor(activeId));

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
      >
        <PageWrap>
          <View style={styles.headerRow}>
            <View style={styles.header}>
              <Text style={styles.kicker}>PARENT DASHBOARD</Text>
              <Text style={styles.title}>How is it going?</Text>
              <Text style={styles.sub}>Per-child progress for this account</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change the parent PIN"
                onPress={() => setChangingPin((open) => !open)}
                style={({ pressed }) => [styles.lockButton, pressed && styles.pressed]}
              >
                <Text style={styles.lockText}>Change PIN</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Lock the parent dashboard"
                onPress={() => {
                  setChangingPin(false);
                  lockParentSession();
                }}
                style={({ pressed }) => [styles.lockButton, pressed && styles.pressed]}
              >
                <Text style={styles.lockText}>Lock</Text>
              </Pressable>
            </View>
          </View>

          {changingPin ? <ChangePinPanel onClose={() => setChangingPin(false)} /> : null}

          <ChildSwitcher subtitle="Viewing" />

          <Text style={styles.sectionTitle}>Children on this account</Text>
          <View style={styles.childCards}>
            {children.map((child) => {
              const childSummary = summarizeChild(stateFor(child.id));
              const active = child.id === activeId;
              return (
                <Pressable
                  key={child.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`View ${child.name}, ${classLabel(child.grade)}`}
                  onPress={() => switchChild(child.id)}
                  style={({ pressed }) => [
                    styles.childCard,
                    active && styles.childCardActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.childName}>{child.name}</Text>
                  <Text style={styles.childGrade}>{classLabel(child.grade)}</Text>
                  <Text style={styles.childStat}>⭐ {childSummary.stars} stars</Text>
                  <Text style={styles.childStat}>
                    🎯 {childSummary.accuracy === null ? '—' : `${childSummary.accuracy}%`}
                  </Text>
                  <Text style={styles.childStat}>🎮 {childSummary.gamesPlayed} games</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.sectionTitle}>{activeChild?.name ?? 'Child'} at a glance</Text>
          <View style={styles.statsGrid}>
            <ParentStat label="Games played" value={`${summary.gamesPlayed}`} emoji="🎮" background={colors.goodSoft} />
            <ParentStat
              label="Average best score"
              value={summary.accuracy === null ? '—' : `${summary.accuracy}%`}
              emoji="🎯"
              background={colors.claySoft}
            />
            <ParentStat label="Time spent" value={formatDuration(summary.playMs)} emoji="⏱️" background={colors.primarySoft} />
            <ParentStat label="Stars earned" value={`${summary.stars}`} emoji="⭐" background={colors.goldSoft} />
          </View>

          <Text style={styles.sectionTitle}>Nursery &amp; Classes 1–5</Text>
          <View style={styles.tableCard}>
            <View style={styles.tableRow}>
              <Text style={[styles.tableName, { color: colors.primary }]}>✍️ Nursery</Text>
              <Text style={styles.tableValue}>{nurseryTraced} traced</Text>
              <Text style={styles.tableTime}>{formatDuration(summary.nurseryMs)}</Text>
            </View>
            {CLASS_GRADES.map((grade) => {
              const info = classInfo[grade];
              const entry = summary.classes.find((item) => item.grade === grade);
              return (
                <View key={grade} style={styles.tableBlock}>
                  <View style={styles.tableRow}>
                    <Text style={[styles.tableName, { color: info.color }]}>
                      {info.emoji} {info.name}
                    </Text>
                    <Text style={styles.tableValue}>
                      {entry?.played ?? 0}/{entry?.activities ?? 0} games
                    </Text>
                    <Text style={styles.tableTime}>{formatDuration(entry?.playMs ?? 0)}</Text>
                  </View>
                  <ProgressBar value={entry?.completion ?? 0} color={info.color} height={8} />
                  <Text style={styles.tableNote}>
                    {entry?.accuracy === null || entry?.accuracy === undefined
                      ? 'No completed games yet'
                      : `Average best score ${entry.accuracy}% · ${entry.starsToday} stars today`}
                  </Text>
                </View>
              );
            })}
          </View>

          <Text style={styles.sectionTitle}>Strong areas</Text>
          <View style={styles.areaCard}>
            {summary.strong.length === 0 ? (
              <Text style={styles.areaEmpty}>No strong areas recorded yet.</Text>
            ) : (
              <View style={styles.chipRow}>
                {summary.strong.map((entry) => (
                  <Text key={`${entry.grade}-${entry.activity}`} style={styles.strongChip}>
                    {entry.title} · {entry.bestPercent}%
                  </Text>
                ))}
              </View>
            )}
          </View>

          <Text style={styles.sectionTitle}>Needs practice</Text>
          <View style={styles.areaCard}>
            {summary.weak.length === 0 ? (
              <Text style={styles.areaEmpty}>Nothing below 50% right now.</Text>
            ) : (
              <View style={styles.chipRow}>
                {summary.weak.map((entry) => (
                  <Text key={`${entry.grade}-${entry.activity}`} style={styles.weakChip}>
                    {classLabel(entry.grade)} · {entry.title} · {entry.bestPercent}%
                  </Text>
                ))}
              </View>
            )}
          </View>

          <Text style={styles.sectionTitle}>Privacy &amp; support</Text>
          <View style={styles.areaCard}>
            <Text style={styles.supportText}>
              Child names, classes and all progress stay on this device only — never on a server,
              in notifications, or in crash reports. Your sign-in email, plan and purchase status,
              the consent receipt (notice version and time) and this device’s notification token
              are linked to your account so access and alerts work. There is no advertising, no
              behavioural tracking and no profile of your child.
            </Text>
            {grievanceOfficerName ? (
              <Text style={styles.supportText}>
                Grievance / data protection officer: {grievanceOfficerName}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Open the privacy policy"
              onPress={() => router.push('/privacy')}
              style={({ pressed }) => [styles.supportLink, pressed && styles.pressed]}
            >
              <Text style={styles.supportLinkText}>Privacy Policy ›</Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Open the terms of service"
              onPress={() => router.push('/terms')}
              style={({ pressed }) => [styles.supportLink, pressed && styles.pressed]}
            >
              <Text style={styles.supportLinkText}>Terms of Service ›</Text>
            </Pressable>
            {supportEmail ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="Email support"
                onPress={() => void Linking.openURL(`mailto:${supportEmail}`)}
                style={({ pressed }) => [styles.supportLink, pressed && styles.pressed]}
              >
                <Text style={styles.supportLinkText}>{supportEmail} ›</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.privacy}>
            Progress is stored on this device per child profile. Signing out does not delete it;
            deleting a child profile removes that child’s record.
          </Text>
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

/** Inline card for replacing a known PIN while the dashboard is unlocked. */
function ChangePinPanel({ onClose }: { onClose: () => void }) {
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const save = async () => {
    if (pin.length < 4 || pin !== confirmPin) {
      setError('Enter the same new 4-digit PIN in both boxes.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await changeParentPin(currentPin, pin);
      setCurrentPin('');
      setPin('');
      setConfirmPin('');
      setNotice('Parent PIN updated. Use the new PIN next time.');
    } catch (changeFailure) {
      setError(
        changeFailure instanceof Error && changeFailure.message
          ? changeFailure.message
          : 'Could not change the PIN. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.changeCard}>
      <View style={styles.changeHead}>
        <Text style={styles.changeTitle}>Change the parent PIN</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close the change PIN form"
          onPress={onClose}
          style={({ pressed }) => [styles.changeClose, pressed && styles.pressed]}
        >
          <Text style={styles.changeCloseText}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.changeHint}>
        The PIN is checked and re-hashed by the server. It is never saved on this device.
      </Text>
      <TextInput
        value={currentPin}
        onChangeText={(value) => {
          setCurrentPin(value.replace(/[^0-9]/g, '').slice(0, 4));
          setError(null);
        }}
        placeholder="Current PIN"
        placeholderTextColor={colors.muted}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        style={styles.pinInput}
        accessibilityLabel="Current parent PIN"
      />
      <TextInput
        value={pin}
        onChangeText={(value) => {
          setPin(value.replace(/[^0-9]/g, '').slice(0, 4));
          setError(null);
        }}
        placeholder="New PIN"
        placeholderTextColor={colors.muted}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        style={styles.pinInput}
        accessibilityLabel="New parent PIN"
      />
      <TextInput
        value={confirmPin}
        onChangeText={(value) => {
          setConfirmPin(value.replace(/[^0-9]/g, '').slice(0, 4));
          setError(null);
        }}
        onSubmitEditing={() => void save()}
        placeholder="Confirm new PIN"
        placeholderTextColor={colors.muted}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        returnKeyType="done"
        style={styles.pinInput}
        accessibilityLabel="Confirm the new parent PIN"
      />
      {notice ? <Text style={styles.changeNotice}>{notice}</Text> : null}
      {error ? <Text style={styles.changeError}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Save the new parent PIN"
        onPress={() => void save()}
        disabled={busy || currentPin.length < 4 || pin.length < 4 || confirmPin.length < 4}
        style={({ pressed }) => [
          styles.changeButton,
          (pressed || busy || currentPin.length < 4 || pin.length < 4 || confirmPin.length < 4) &&
            styles.pressed,
        ]}
      >
        {busy ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.changeButtonText}>Save new PIN</Text>
        )}
      </Pressable>
    </View>
  );
}

function ParentStat({
  label,
  value,
  emoji,
  background,
}: {
  label: string;
  value: string;
  emoji: string;
  background: string;
}) {
  return (
    <View style={[styles.stat, { backgroundColor: background }]}>
      <Text style={styles.statEmoji}>{emoji}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gateWrap: {
    flex: 1,
  },
  pinInput: {
    width: '100%',
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 20,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  scroll: {
    paddingTop: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  header: {
    flex: 1,
    marginBottom: 16,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: colors.muted,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 2,
  },
  sub: {
    fontSize: 13,
    color: colors.muted,
    fontWeight: '700',
    marginTop: 3,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  lockButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  lockText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.ink,
  },
  changeCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.primary,
    padding: 16,
    marginTop: 4,
    marginBottom: 4,
    ...shadow,
  },
  changeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  changeTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.ink,
    flex: 1,
  },
  changeClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  changeCloseText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.muted,
  },
  changeHint: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 4,
  },
  changeNotice: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.good,
    marginTop: 10,
  },
  changeError: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.bad,
    marginTop: 10,
  },
  changeButton: {
    marginTop: 14,
    borderRadius: 14,
    backgroundColor: colors.ink,
    paddingVertical: 13,
    alignItems: 'center',
  },
  changeButtonText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 20,
    marginBottom: 8,
  },
  childCards: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  childCard: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 120,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 12,
  },
  childCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  childName: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  childGrade: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.muted,
    marginTop: 1,
    marginBottom: 6,
  },
  childStat: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  stat: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 140,
    borderRadius: 18,
    padding: 14,
  },
  statEmoji: {
    fontSize: 18,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 4,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
    marginTop: 1,
  },
  tableCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 12,
  },
  tableBlock: {
    gap: 6,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tableName: {
    fontSize: 13,
    fontWeight: '900',
    flex: 1,
  },
  tableValue: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
  },
  tableTime: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.ink,
    minWidth: 52,
    textAlign: 'right',
  },
  tableNote: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
  },
  areaCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  areaEmpty: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  strongChip: {
    backgroundColor: colors.goodSoft,
    color: colors.good,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    fontSize: 11,
    fontWeight: '900',
    overflow: 'hidden',
  },
  weakChip: {
    backgroundColor: colors.goldSoft,
    color: colors.goldInk,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    fontSize: 11,
    fontWeight: '900',
    overflow: 'hidden',
  },
  privacy: {
    fontSize: 11,
    lineHeight: 17,
    color: colors.muted,
    fontWeight: '600',
    marginTop: 22,
  },
  supportText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.ink,
    opacity: 0.8,
  },
  supportLink: {
    paddingVertical: 8,
  },
  supportLinkText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
});
