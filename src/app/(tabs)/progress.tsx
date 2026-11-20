import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChildSwitcher } from '@/components/ChildSwitcher';
import { PageWrap, ProgressBar, Screen } from '@/components/ui';
import { CLASS_GRADES, formatDuration, summarizeChild } from '@/lib/analytics';
import { classLabel, useChildren } from '@/lib/children';
import { useProgress } from '@/lib/progress';
import { readTracingProgress, tracedCount } from '@/lib/tracingProgress';
import { useTabBarClearance } from '@/lib/tabBar';
import { classInfo, colors, shadow } from '@/theme';

/**
 * The active child's own record: stars, games, accuracy, time and how much of
 * each class is finished. Switching the profile switches every figure here.
 */
export default function ProgressScreen() {
  const { activeChild } = useChildren();
  const { stateFor } = useProgress();
  const tabBarSpace = useTabBarClearance();
  const summary = summarizeChild(stateFor(activeChild?.id ?? null));
  const childId = activeChild?.id ?? null;
  const [tracedByChild, setTracedByChild] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!childId) return;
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
  }, [childId]);

  const nurseryTraced = childId ? (tracedByChild[childId] ?? 0) : 0;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
      >
        <PageWrap>
          <View style={styles.header}>
            <Text style={styles.kicker}>KALQUIRA</Text>
            <Text style={styles.title}>Progress</Text>
            <Text style={styles.sub}>
              {activeChild
                ? `${activeChild.name} · ${classLabel(activeChild.grade)}`
                : 'Your child’s learning so far'}
            </Text>
          </View>

          <ChildSwitcher />

          <View style={styles.statsGrid}>
            <Stat label="Stars" value={`${summary.stars}`} emoji="⭐" background={colors.goldSoft} />
            <Stat label="Games played" value={`${summary.gamesPlayed}`} emoji="🎮" background={colors.goodSoft} />
            <Stat
              label="Best score"
              value={summary.accuracy === null ? '—' : `${summary.accuracy}%`}
              emoji="🎯"
              background={colors.claySoft}
            />
            <Stat label="Time learning" value={formatDuration(summary.playMs)} emoji="⏱️" background={colors.primarySoft} />
          </View>

          <Text style={styles.sectionTitle}>By class</Text>
          <Text style={styles.sectionHint}>
            {summary.activitiesPlayed} of {summary.totalActivities} games tried · stars shown are today’s
          </Text>

          <View style={styles.classList}>
            <View style={styles.classRow}>
              <View style={styles.classHead}>
                <Text style={styles.className}>✍️ Nursery · Trace &amp; write</Text>
                <Text style={styles.classMeta}>{nurseryTraced} traced</Text>
              </View>
              <Text style={styles.classNote}>
                {nurseryTraced > 0 ? 'Keep going — every letter counts.' : 'Not started yet.'}
              </Text>
            </View>

            {CLASS_GRADES.map((grade) => {
              const info = classInfo[grade];
              const entry = summary.classes.find((item) => item.grade === grade);
              const played = entry?.played ?? 0;
              const total = entry?.activities ?? 0;
              return (
                <View key={grade} style={styles.classRow}>
                  <View style={styles.classHead}>
                    <Text style={[styles.className, { color: info.color }]}>
                      {info.emoji} {info.name}
                    </Text>
                    <Text style={styles.classMeta}>
                      {played}/{total} games
                    </Text>
                  </View>
                  <ProgressBar value={total > 0 ? played / total : 0} color={info.color} />
                  <View style={styles.classFoot}>
                    <Text style={styles.classNote}>
                      {entry?.accuracy === null || entry?.accuracy === undefined
                        ? 'No games yet'
                        : `Best score ${entry.accuracy}%`}
                    </Text>
                    <Text style={styles.classStars}>
                      ⭐ {entry?.starsToday ?? 0}/{entry?.possibleStarsToday ?? 0} today
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>

          {summary.strong.length > 0 || summary.weak.length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>What {activeChild?.name ?? 'your child'} is good at</Text>
              <View style={styles.areaCard}>
                {summary.strong.length === 0 ? (
                  <Text style={styles.areaEmpty}>Play a few more games to see strong areas.</Text>
                ) : (
                  <View style={styles.chipRow}>
                    {summary.strong.slice(0, 6).map((entry) => (
                      <Text key={`${entry.grade}-${entry.activity}`} style={styles.strongChip}>
                        {entry.title} · {entry.bestPercent}%
                      </Text>
                    ))}
                  </View>
                )}
              </View>

              {summary.weak.length > 0 ? (
                <>
                  <Text style={styles.sectionTitle}>Needs a little practice</Text>
                  <View style={styles.areaCard}>
                    <View style={styles.chipRow}>
                      {summary.weak.slice(0, 6).map((entry) => (
                        <Text key={`${entry.grade}-${entry.activity}`} style={styles.weakChip}>
                          {entry.title} · {entry.bestPercent}%
                        </Text>
                      ))}
                    </View>
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

function Stat({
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
  scroll: {
    paddingTop: 10,
  },
  header: {
    marginBottom: 16,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: colors.muted,
  },
  title: {
    fontSize: 30,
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
    fontSize: 22,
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
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 22,
    marginBottom: 4,
  },
  sectionHint: {
    fontSize: 12,
    color: colors.muted,
    fontWeight: '600',
    marginBottom: 10,
  },
  classList: {
    gap: 10,
  },
  classRow: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow,
  },
  classHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  className: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
  },
  classMeta: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
  },
  classFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 7,
    gap: 8,
  },
  classNote: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
  },
  classStars: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.gold,
  },
  areaCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginTop: 8,
  },
  areaEmpty: {
    fontSize: 12,
    color: colors.muted,
    fontWeight: '700',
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
});
