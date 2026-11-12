import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Image, ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';
import { freeActivitiesPerClass } from '@/config/firebase';
import { adminConfigured, listUsers } from '@/lib/admin';
import { CLASS_ACTIVITIES } from '@/data/activities';
import { classGif } from '@/data/classGifs';
import { nurseryGif } from '@/data/nurseryGif';
import { useAuth } from '@/lib/auth';
import { useEntitlement } from '@/lib/entitlement';
import { getActivityRecord, useProgress } from '@/lib/progress';
import { Chip, Page, PageWrap, StarRow } from '@/components/ui';
import { classInfo, colors, shadow, type Grade } from '@/theme';

const GRADES: Grade[] = [1, 2, 3, 4, 5];

export default function HomeScreen() {
  const router = useRouter();
  const { progress, totalStars } = useProgress();
  const { user } = useAuth();
  const { unlockedClasses, owner, requestStatus, requestedGrade, classUntil, trialExhausted } =
    useEntitlement();
  const [pendingRequests, setPendingRequests] = useState(0);

  useEffect(() => {
    if (!owner || !adminConfigured) return;
    let alive = true;

    const load = async () => {
      try {
        const accounts = await listUsers();
        if (!alive) return;
        setPendingRequests(
          accounts.filter(
            (account) =>
              !account.premium &&
              (account.unlockedClasses?.length ?? 0) === 0 &&
              account.requestStatus === 'pending',
          ).length,
        );
      } catch {
        // Best effort: the owner can still open Manage users and pull to refresh.
      }
    };

    void load();
    const timer = setInterval(() => void load(), 60000);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') void load();
    });

    return () => {
      alive = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [owner]);

  const planActive = owner || unlockedClasses.length > 0;
  const activeGrade = unlockedClasses[0];
  const formatUntil = (value: number | null) =>
    value ? new Date(value).toLocaleDateString() : '--';

  let gamesPlayed = 0;

  for (const grade of GRADES) {
    const gradeProgress = progress[String(grade)] ?? {};
    for (const activity of CLASS_ACTIVITIES[grade]) {
      const record = gradeProgress[activity];
      if (!record) continue;
      gamesPlayed += record.plays;
    }
  }

  return (
    <Page>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <PageWrap>
          <View style={styles.hero}>
            <View style={styles.heroText}>
              <Text style={styles.kicker}>FUN LEARNING FOR KIDS</Text>
              <Text style={styles.title}>kalquira</Text>
              <Text style={styles.tagline}>
                Maths, shapes, money, spelling and alphabet games for Class 1 to 5.
              </Text>
              <View style={styles.chips}>
                <Chip background={colors.goldSoft}>⭐ {totalStars} stars</Chip>
                <Chip background={colors.goodSoft}>🎮 {gamesPlayed} games played</Chip>
              </View>
            </View>
            <Text style={styles.heroEmoji}>🚀</Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tracing and writing practice: capital letters, small letters and numbers 1 to 20"
            onPress={() => router.push('/tracing')}
            style={({ pressed }) => [styles.traceCard, pressed && styles.cardPressed]}
          >
            <View style={styles.traceBubble}>
              <Image source={nurseryGif} style={styles.traceGif} />
            </View>
            <View style={styles.traceText}>
              <Text style={styles.traceKicker}>NURSERY · BELOW CLASS 1</Text>
              <Text style={styles.traceTitle}>Trace & write</Text>
              <Text style={styles.traceSub}>
                Guided finger tracing for A–Z, a–z and numbers 1–20.
              </Text>
            </View>
            <View style={styles.tracePill}>
              <Text style={styles.tracePillText}>Start</Text>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              owner
                ? 'Owner access'
                : unlockedClasses.length > 0
                  ? 'Your paid classes'
                  : 'Choose a class to unlock'
            }
            onPress={() => router.push('/paywall')}
            style={({ pressed }) => [
              styles.planCard,
              planActive && styles.planCardActive,
              pressed && styles.cardPressed,
            ]}
          >
            <Text style={styles.planEmoji}>
              {owner ? '👑' : unlockedClasses.length > 0 ? '🏆' : '🎁'}
            </Text>
            <View style={styles.planText}>
              <Text style={styles.planTitle}>
                {owner
                  ? 'Owner access'
                  : unlockedClasses.length === 1
                    ? `Class ${activeGrade} active`
                    : unlockedClasses.length > 1
                      ? `${unlockedClasses.length} classes active`
                      : 'Unlock Trace & Write or a class'}
              </Text>
              <Text style={styles.planSub} numberOfLines={2}>
                {owner
                  ? `Every class is unlocked free for ${user?.email ?? 'you'}`
                  : unlockedClasses.length === 1
                    ? `Access until ${formatUntil(classUntil(activeGrade))} -- Rs.499 per class, one year`
                    : unlockedClasses.length > 1
                      ? `${unlockedClasses.length} classes active -- Rs.499 each, one year`
                      : requestStatus === 'pending' && requestedGrade
                        ? `Class ${requestedGrade} request sent -- waiting for the owner`
                        : requestStatus === 'pending'
                          ? 'Full access request sent -- waiting for the owner'
                          : requestStatus === 'denied' && requestedGrade
                            ? `Class ${requestedGrade} not approved -- pay or ask the owner again`
                            : requestStatus === 'denied'
                              ? 'Request not approved -- pay or ask the owner again'
                              : `Rs.499 per class or Trace & Write, one year -- ${freeActivitiesPerClass} free games in each class`}
              </Text>
            </View>
            <View style={[styles.planPill, planActive && styles.planPillActive]}>
              <Text style={[styles.planPillText, planActive && styles.planPillTextActive]}>
                {unlockedClasses.length > 0 ? 'Active' : 'Choose'}
              </Text>
            </View>
          </Pressable>

          <Text style={styles.sectionTitle}>Choose your class</Text>

          <View style={styles.grid}>
            {GRADES.map((grade) => {
              const info = classInfo[grade];
              const activityCount = CLASS_ACTIVITIES[grade].length;
              // Today's stars only -- yesterday's have already reset to zero.
              const stars = CLASS_ACTIVITIES[grade].reduce(
                (sum, activity) => sum + (getActivityRecord(progress, grade, activity)?.stars ?? 0),
                0,
              );
              const possible = activityCount * 3;
              const unlocked = owner || unlockedClasses.includes(grade);

              return (
                <Pressable
                  key={grade}
                  accessibilityRole="button"
                  accessibilityLabel={
                    unlocked
                      ? info.name
                      : `${info.name}: locked, ${freeActivitiesPerClass} free games, Rs.499 for this class for one year`
                  }
                  onPress={() => router.push(`/class/${grade}`)}
                  style={({ pressed }) => [
                    styles.classCard,
                    { backgroundColor: info.soft, borderColor: info.color },
                    pressed && styles.cardPressed,
                  ]}
                >
                  <View style={[styles.classEmojiBubble, { borderColor: info.color }]}>
                    <Image source={classGif[grade]} style={styles.classEmoji} />
                  </View>
                  <View style={styles.classTitleRow}>
                    <Text style={[styles.className, { color: info.color }]}>{info.name}</Text>
                    {unlocked ? null : <Text style={styles.lockBadge}>🔒</Text>}
                  </View>
                  <View style={styles.classFooter}>
                    {unlocked ? (
                      <StarRow stars={Math.min(3, Math.round((stars / possible) * 3))} size={14} />
                    ) : (
                      <Text style={styles.lockedNote}>
                        {trialExhausted(grade)
                          ? 'Free games used -- Rs.499 this class'
                          : `${freeActivitiesPerClass} free games -- Rs.499 this class`}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.classCount}>
                    {unlocked
                      ? activityCount + ' activities -- until ' + formatUntil(classUntil(grade))
                      : activityCount + ' activities'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.tipCard}>
            <Text style={styles.tipEmoji}>💡</Text>
            <View style={styles.tipTextWrap}>
              <Text style={styles.tipTitle}>How it works</Text>
              <Text style={styles.tipText}>
                Every game has 10 questions. Get 9 or 10 right to earn 3 stars. Your stars are
                saved on this device, and your account keeps the full pack unlocked.
              </Text>
            </View>
          </View>

          {owner && pendingRequests > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Review ${pendingRequests} access requests`}
              onPress={() => router.push('/requests')}
              style={({ pressed }) => [
                styles.accountBar,
                styles.requestsBar,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.accountAvatar}>
                <Text style={styles.accountAvatarText}>🔔</Text>
              </View>
              <View style={styles.accountText}>
                <Text style={styles.accountEmail}>Requests</Text>
                <Text style={styles.accountPlan}>
                  {pendingRequests} waiting -- approve or deny
                </Text>
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{pendingRequests}</Text>
              </View>
            </Pressable>
          ) : null}

          {owner ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Manage users and access"
              onPress={() => router.push('/admin')}
              style={({ pressed }) => [styles.accountBar, pressed && styles.cardPressed]}
            >
              <View style={styles.accountAvatar}>
                <Text style={styles.accountAvatarText}>👥</Text>
              </View>
              <View style={styles.accountText}>
                <Text style={styles.accountEmail}>Manage users</Text>
                <Text style={styles.accountPlan}>
                  See everyone who signed up -- give a class, free only, or leave as is
                </Text>
              </View>
              <Text style={styles.accountChevron}>›</Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account and plan"
            onPress={() => router.push('/paywall')}
            style={({ pressed }) => [styles.accountBar, pressed && styles.cardPressed]}
          >
            <View style={styles.accountAvatar}>
              <Text style={styles.accountAvatarText}>
                {(user?.email ?? '?').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.accountText}>
              <Text style={styles.accountEmail} numberOfLines={1}>
                {user?.email ?? 'Signed in'}
              </Text>
              <Text style={styles.accountPlan}>
                {owner
                  ? 'Owner -- every class is free'
                  : unlockedClasses.length === 1
                    ? `Class ${activeGrade} -- until ${formatUntil(classUntil(activeGrade))}`
                    : unlockedClasses.length > 1
                      ? 'Full access -- every class, one year'
                      : requestStatus === 'pending' && requestedGrade
                        ? `Free preview -- Class ${requestedGrade} requested`
                        : requestStatus === 'pending'
                          ? 'Free preview -- full access requested'
                          : 'Free preview -- 2 games per class'}
              </Text>
            </View>
            <Text style={styles.accountChevron}>›</Text>
          </Pressable>
        </PageWrap>
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 28,
    paddingTop: 10,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 20,
    marginBottom: 26,
    ...shadow,
  },
  heroText: {
    flex: 1,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: colors.muted,
  },
  title: {
    fontSize: 38,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 2,
  },
  tagline: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 6,
    maxWidth: 420,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  heroEmoji: {
    fontSize: 58,
    marginLeft: 8,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  classCard: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 150,
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 16,
    ...shadow,
  },
  cardPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.98 }],
  },
  classEmojiBubble: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  classEmoji: {
    width: 58,
    height: 58,
  },
  classTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  className: {
    fontSize: 21,
    fontWeight: '900',
    marginTop: 10,
  },
  lockBadge: {
    fontSize: 16,
    marginTop: 10,
  },
  lockedNote: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
  },
  classFooter: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  classCount: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 6,
  },
  traceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F3EEFF',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#C9B8F5',
    padding: 14,
    marginBottom: 18,
    ...shadow,
  },
  traceBubble: {
    width: 92,
    height: 58,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  traceGif: {
    width: 92,
    height: 58,
  },
  traceText: {
    flex: 1,
  },
  traceKicker: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#7048E8',
  },
  traceTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 1,
  },
  traceSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 1,
  },
  tracePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#7048E8',
  },
  tracePillText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 24,
    ...shadow,
  },
  planCardActive: {
    backgroundColor: colors.goodSoft,
    borderColor: colors.good,
  },
  planEmoji: {
    fontSize: 26,
  },
  planText: {
    flex: 1,
  },
  planTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  planSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
  },
  planPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.ink,
  },
  planPillActive: {
    backgroundColor: colors.good,
  },
  planPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  planPillTextActive: {
    color: '#FFFFFF',
  },
  accountBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    marginTop: 18,
  },
  accountAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountAvatarText: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.ink,
  },
  accountText: {
    flex: 1,
  },
  accountEmail: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  accountPlan: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 2,
  },
  accountChevron: {
    fontSize: 22,
    color: colors.muted,
    marginRight: 4,
  },
  requestsBar: {
    borderWidth: 1.5,
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft,
  },
  badge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bad,
    marginRight: 4,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  tipCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.goldSoft,
    borderRadius: 20,
    padding: 16,
    marginTop: 22,
  },
  tipEmoji: {
    fontSize: 24,
  },
  tipTextWrap: {
    flex: 1,
  },
  tipTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
  },
  tipText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
    opacity: 0.75,
    marginTop: 2,
  },
});
