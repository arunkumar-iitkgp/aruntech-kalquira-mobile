import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChildSwitcher } from '@/components/ChildSwitcher';
import { PageWrap, ProgressBar, Screen } from '@/components/ui';
import { CLASS_GRADES, summarizeChild } from '@/lib/analytics';
import { classLabel, useChildren } from '@/lib/children';
import { useProgress } from '@/lib/progress';
import { useTabBarClearance } from '@/lib/tabBar';
import { classInfo, colors, shadow } from '@/theme';

const MILESTONES = [
  { at: 10, title: 'First Steps', emoji: '🌱' },
  { at: 25, title: 'Star Starter', emoji: '⭐' },
  { at: 50, title: 'Half Century', emoji: '🌟' },
  { at: 100, title: 'Century Club', emoji: '💯' },
  { at: 200, title: 'Star Legend', emoji: '👑' },
];

/**
 * Rewards are derived from the active child's star record — no separate
 * storage — so a sibling switching profiles sees their own badges and totals.
 */
export default function RewardsScreen() {
  const { activeChild } = useChildren();
  const { stateFor } = useProgress();
  const tabBarSpace = useTabBarClearance();
  const summary = summarizeChild(stateFor(activeChild?.id ?? null));
  const next = MILESTONES.find((badge) => summary.stars < badge.at);
  const previousAt = [...MILESTONES].reverse().find((badge) => summary.stars >= badge.at)?.at ?? 0;
  const progressToNext = next ? (summary.stars - previousAt) / (next.at - previousAt) : 1;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
      >
        <PageWrap>
          <View style={styles.header}>
            <Text style={styles.kicker}>KALQUIRA</Text>
            <Text style={styles.title}>Rewards</Text>
            <Text style={styles.sub}>
              {activeChild
                ? `${activeChild.name} · ${classLabel(activeChild.grade)}`
                : 'Stars and badges'}
            </Text>
          </View>

          <ChildSwitcher />

          <View style={styles.hero}>
            <Text style={styles.heroEmoji}>🏆</Text>
            <Text style={styles.heroCount}>{summary.stars}</Text>
            <Text style={styles.heroLabel}>stars collected</Text>
            <View style={styles.todayPill}>
              <Text style={styles.todayText}>⭐ {summary.starsToday} earned today</Text>
            </View>
          </View>

          <View style={styles.nextCard}>
            <View style={styles.nextHead}>
              <Text style={styles.nextTitle}>
                {next ? `Next badge: ${next.title}` : 'Every badge unlocked!'}
              </Text>
              <Text style={styles.nextMeta}>
                {next ? `${summary.stars}/${next.at}` : `${summary.stars} stars`}
              </Text>
            </View>
            <ProgressBar value={progressToNext} color={colors.gold} />
            <Text style={styles.nextHint}>
              {next
                ? `${next.at - summary.stars} more stars to go. Finish games with 9 or 10 right for three stars.`
                : 'Keep playing to hold your record.'}
            </Text>
          </View>

          <Text style={styles.sectionTitle}>Badges</Text>
          <View style={styles.badgeGrid}>
            {MILESTONES.map((badge) => {
              const earned = summary.stars >= badge.at;
              return (
                <View
                  key={badge.at}
                  style={[styles.badge, earned ? styles.badgeEarned : styles.badgeLocked]}
                  accessibilityLabel={`${badge.title}, ${earned ? 'earned' : `locked until ${badge.at} stars`}`}
                >
                  <Text style={[styles.badgeEmoji, !earned && styles.badgeEmojiLocked]}>
                    {earned ? badge.emoji : '🔒'}
                  </Text>
                  <Text style={[styles.badgeTitle, !earned && styles.badgeTextLocked]}>
                    {badge.title}
                  </Text>
                  <Text style={[styles.badgeStars, !earned && styles.badgeTextLocked]}>
                    {badge.at} ⭐
                  </Text>
                </View>
              );
            })}
          </View>

          <Text style={styles.sectionTitle}>Stars by class</Text>
          <View style={styles.classCard}>
            {CLASS_GRADES.map((grade) => {
              const entry = summary.classes.find((item) => item.grade === grade);
              const info = classInfo[grade];
              return (
                <View key={grade} style={styles.classRow}>
                  <Text style={styles.className}>
                    {info.emoji} {info.name}
                  </Text>
                  <Text style={[styles.classStars, { color: info.color }]}>
                    ⭐ {entry?.starsToday ?? 0}
                  </Text>
                </View>
              );
            })}
            <Text style={styles.classNote}>
              Nursery rewards are the gold ticks on each finished tracing sheet. Stars above are
              for Classes 1–5, saved separately for each child.
            </Text>
          </View>
        </PageWrap>
      </ScrollView>
    </Screen>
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
  hero: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 22,
    ...shadow,
  },
  heroEmoji: {
    fontSize: 40,
  },
  heroCount: {
    fontSize: 46,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 2,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
  },
  todayPill: {
    marginTop: 10,
    backgroundColor: colors.goldSoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  todayText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.goldInk,
  },
  nextCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginTop: 14,
  },
  nextHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  nextTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
    flex: 1,
  },
  nextMeta: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.muted,
  },
  nextHint: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    fontWeight: '600',
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 22,
    marginBottom: 10,
  },
  badgeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  badge: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 100,
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1.5,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  badgeEarned: {
    backgroundColor: colors.goldSoft,
    borderColor: colors.gold,
  },
  badgeLocked: {
    backgroundColor: colors.card,
    borderColor: colors.line,
  },
  badgeEmoji: {
    fontSize: 26,
  },
  badgeEmojiLocked: {
    opacity: 0.45,
  },
  badgeTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 6,
    textAlign: 'center',
  },
  badgeStars: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.goldInk,
    marginTop: 2,
  },
  badgeTextLocked: {
    color: colors.muted,
  },
  classCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 10,
  },
  classRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  className: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  classStars: {
    fontSize: 13,
    fontWeight: '900',
  },
  classNote: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '600',
    marginTop: 2,
  },
});
