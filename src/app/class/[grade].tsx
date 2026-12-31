import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { freeActivitiesPerDay } from '@/config/firebase';
import { ACTIVITIES, CLASS_ACTIVITIES, isAlphabetActivity, type ActivityId } from '@/data/activities';
import { classGif } from '@/data/classGifs';
import { useBilling } from '@/lib/billing';
import { useChildren } from '@/lib/children';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { getActivityRecord, useProgress } from '@/lib/progress';
import { PageWrap, Screen, StarRow, TopBar } from '@/components/ui';
import { classInfo, colors, shadow } from '@/theme';

export default function ClassScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  const info = classInfo[grade];
  const activities = CLASS_ACTIVITIES[grade];
  const { progress } = useProgress();
  const { activeChild } = useChildren();
  const { priceFor } = useBilling();
  const classPrice = priceFor('single_annual');
  const { isUnlocked, isClassUnlocked, trialExhausted, locked } = useEntitlement();
  const classUnlocked = isClassUnlocked(grade);
  const freeGamesUsed = trialExhausted(grade);

  const mathsActivities = activities.filter((activity) => !isAlphabetActivity(activity));
  const alphabetActivities = activities.filter((activity) => isAlphabetActivity(activity));

  const renderActivity = (activity: ActivityId) => {
    const meta = ACTIVITIES[activity];
    const record = getActivityRecord(progress, grade, activity);
    const unlocked = isUnlocked(grade, activity);

    return (
      <Pressable
        key={activity}
        accessibilityRole="button"
        accessibilityLabel={
          unlocked
            ? `${meta.title}. ${meta.description}`
            : `${meta.title}. Locked. Unlock ${info.name} for one year to play.`
        }
        onPress={() => {
          if (!unlocked) {
            router.push(`/paywall?grade=${grade}`);
            return;
          }
          if (activity === 'match') router.push(`/match/${grade}`);
          else if (activity === 'pictures') router.push(`/picture-match/${grade}`);
          else if (activity === 'sides-corners') router.push(`/sides-corners/${grade}`);
          else if (activity === 'shape-picker') router.push(`/shape-picker/${grade}`);
          else if (activity === 'compare' && grade <= 2) router.push(`/compare/${grade}`);
          else if (activity === 'hindi') router.push(`/hindi/${grade}`);
          else if (activity === 'reading') router.push(`/reading/${grade}`);
          else router.push(`/quiz/${grade}/${activity}`);
        }}
        style={({ pressed }) => [
          styles.card,
          !unlocked && styles.cardLocked,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.iconBubble, { backgroundColor: meta.soft }]}>
          <Text style={styles.icon}>{meta.emoji}</Text>
        </View>

        <View style={styles.cardBody}>
          <Text style={styles.cardTitle}>{meta.title}</Text>
          <Text style={styles.cardDescription}>
            {unlocked ? meta.description : `Unlock ${info.name} to play`}
          </Text>
          <View style={styles.cardMeta}>
            <StarRow stars={record?.stars ?? 0} size={13} />
            {record ? (
              <Text style={styles.best}>{record.bestPercent}% best</Text>
            ) : (
              <Text style={styles.best}>New game</Text>
            )}
          </View>
        </View>

        <View
          style={[styles.play, { backgroundColor: unlocked ? meta.color : colors.bg }]}
        >
          <Text style={[styles.playText, !unlocked && styles.lockText]}>
            {unlocked ? '▶' : '🔒'}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen>
      <TopBar
        title={info.name}
        subtitle={activeChild ? `${activeChild.name} · choose a game` : 'Choose a game'}
        accent={info.color}
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={[styles.banner, { backgroundColor: info.soft, borderColor: info.color }]}>
            <Image source={classGif[grade]} style={styles.bannerGif} />
            <View style={styles.bannerText}>
              <Text style={[styles.bannerTitle, { color: info.color }]}>
                Let&apos;s practise!
              </Text>
            </View>
          </View>

          {!classUnlocked ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unlock ${info.name} for one year`}
              onPress={() => router.push(`/paywall?grade=${grade}`)}
              style={({ pressed }) => [styles.unlockStrip, pressed && styles.pressed]}
            >
              <Text style={styles.unlockEmoji}>🔓</Text>
              <Text style={styles.unlockText}>
                {locked
                  ? `Your 3-day free trial has ended. Choose a plan to open ${info.name} again${classPrice ? ` — ${classPrice}` : ''}.`
                  : freeGamesUsed
                    ? `Today's ${freeActivitiesPerDay} free activities are used. Come back tomorrow, or unlock ${info.name} for one year${classPrice ? ` — ${classPrice}` : ''}.`
                    : `You have ${freeActivitiesPerDay} free activities a day across every class during the trial. Unlock ${info.name} for one year${classPrice ? ` — ${classPrice}` : ''}.`}
              </Text>
              <Text style={styles.unlockAction}>
                {classPrice ? `${classPrice} · this class` : 'See price'}
              </Text>
            </Pressable>
          ) : null}

          <Text style={styles.sectionTitle}>Maths games</Text>

          {mathsActivities.map(renderActivity)}

          <Text style={[styles.sectionTitle, styles.alphabetTitle]}>Language games</Text>

          {alphabetActivities.map(renderActivity)}

          <Text style={styles.footer}>Each game has 10 questions. Take your time! 🐢</Text>
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 28,
    paddingTop: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 18,
    marginBottom: 22,
    ...shadow,
  },
  bannerGif: {
    width: 92,
    height: 92,
  },
  bannerText: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 19,
    fontWeight: '900',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 10,
  },
  alphabetTitle: {
    marginTop: 20,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12,
    ...shadow,
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.99 }],
  },
  cardLocked: {
    backgroundColor: colors.bg,
    borderStyle: 'dashed',
  },
  lockText: {
    fontSize: 15,
    marginLeft: 0,
  },
  unlockStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.goldSoft,
    borderRadius: 18,
    padding: 12,
    marginBottom: 18,
  },
  unlockEmoji: {
    fontSize: 18,
  },
  unlockText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  unlockAction: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.primary,
  },
  iconBubble: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 26,
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
  },
  cardDescription: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 7,
  },
  best: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
  },
  play: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: {
    color: '#fff',
    fontSize: 15,
    marginLeft: 2,
  },
  footer: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.muted,
    marginTop: 14,
  },
});
