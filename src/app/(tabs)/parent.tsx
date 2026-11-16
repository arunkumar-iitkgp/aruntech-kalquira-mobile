import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ChildSwitcher } from '@/components/ChildSwitcher';
import { PageWrap, ProgressBar, Screen } from '@/components/ui';
import { PARENT_PIN } from '@/config/parent';
import { CLASS_GRADES, formatDuration, summarizeChild } from '@/lib/analytics';
import { classLabel, useChildren } from '@/lib/children';
import { useProgress } from '@/lib/progress';
import { readTracingProgress, tracedCount } from '@/lib/tracingProgress';
import { classInfo, colors, shadow } from '@/theme';

/**
 * Stays unlocked while the app is open, so a parent can move between tabs
 * without entering the PIN again. It is intentionally session-only.
 */
let sessionUnlocked = false;

export default function ParentScreen() {
  const { children, activeChild, activeId, switchChild } = useChildren();
  const { stateFor } = useProgress();
  const [unlocked, setUnlocked] = useState(sessionUnlocked);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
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

  const unlock = () => {
    if (pin === PARENT_PIN) {
      sessionUnlocked = true;
      setUnlocked(true);
      setPin('');
      setError(null);
      return;
    }
    setError('That PIN is not right. Please try again.');
  };

  if (!unlocked) {
    return (
      <Screen>
        <View style={styles.gate}>
          <View style={styles.gateCard}>
            <Text style={styles.gateEmoji}>🔐</Text>
            <Text style={styles.gateTitle}>Parents only</Text>
            <Text style={styles.gateBody}>
              Enter the parent PIN to see each child’s progress, scores and time spent.
            </Text>
            <TextInput
              value={pin}
              onChangeText={(value) => {
                setPin(value.replace(/[^0-9]/g, '').slice(0, 4));
                setError(null);
              }}
              onSubmitEditing={unlock}
              placeholder="4-digit PIN"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              returnKeyType="done"
              style={styles.pinInput}
              accessibilityLabel="Parent PIN"
            />
            {error ? <Text style={styles.gateError}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Unlock parent dashboard"
              onPress={unlock}
              disabled={pin.length < 4}
              style={({ pressed }) => [
                styles.gateButton,
                (pressed || pin.length < 4) && styles.pressed,
              ]}
            >
              <Text style={styles.gateButtonText}>Unlock</Text>
            </Pressable>
            <Text style={styles.gateHint}>Ask the account owner for the PIN.</Text>
          </View>
        </View>
      </Screen>
    );
  }

  const summary = summarizeChild(stateFor(activeId));

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.headerRow}>
            <View style={styles.header}>
              <Text style={styles.kicker}>PARENT DASHBOARD</Text>
              <Text style={styles.title}>How is it going?</Text>
              <Text style={styles.sub}>Per-child progress for this account</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Lock the parent dashboard"
              onPress={() => {
                sessionUnlocked = false;
                setUnlocked(false);
                setPin('');
              }}
              style={({ pressed }) => [styles.lockButton, pressed && styles.pressed]}
            >
              <Text style={styles.lockText}>Lock</Text>
            </Pressable>
          </View>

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
              background="#E3F0FF"
            />
            <ParentStat label="Time spent" value={formatDuration(summary.playMs)} emoji="⏱️" background="#EDE7FF" />
            <ParentStat label="Stars earned" value={`${summary.stars}`} emoji="⭐" background={colors.goldSoft} />
          </View>

          <Text style={styles.sectionTitle}>Nursery &amp; Classes 1–5</Text>
          <View style={styles.tableCard}>
            <View style={styles.tableRow}>
              <Text style={[styles.tableName, { color: '#7048E8' }]}>✍️ Nursery</Text>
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

          <Text style={styles.privacy}>
            Progress is stored on this device per child profile. Signing out does not delete it;
            deleting a child profile removes that child’s record.
          </Text>
        </PageWrap>
      </ScrollView>
    </Screen>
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
  gate: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  gateCard: {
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
  gateEmoji: {
    fontSize: 40,
  },
  gateTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 8,
  },
  gateBody: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  pinInput: {
    width: '100%',
    marginTop: 18,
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
    letterSpacing: 8,
  },
  gateError: {
    color: colors.bad,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 8,
  },
  gateButton: {
    width: '100%',
    marginTop: 14,
    backgroundColor: '#12294B',
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  gateButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  gateHint: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '600',
    marginTop: 10,
  },
  scroll: {
    paddingTop: 10,
    paddingBottom: 28,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
    borderColor: '#7048E8',
    backgroundColor: '#F3EEFF',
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
    color: '#B26A00',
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
  pressed: {
    opacity: 0.7,
  },
});
