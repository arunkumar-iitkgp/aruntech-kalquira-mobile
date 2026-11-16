import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import { ACTIVITIES, type ActivityId } from '@/data/activities';
import { useBilling } from '@/lib/billing';
import { useEntitlement } from '@/lib/entitlement';
import { classInfo, colors, shadow, type Grade } from '@/theme';

export function LockedView({ grade, activity }: { grade: Grade; activity: ActivityId }) {
  const router = useRouter();
  const meta = ACTIVITIES[activity];
  const info = classInfo[grade];
  const { priceFor } = useBilling();
  const classPrice = priceFor('kalquira_tier_1');
  const { freeActivities, trialExhausted } = useEntitlement();
  const freeTitles = freeActivities(grade).map((id) => ACTIVITIES[id].title);
  const freeGamesUsed = trialExhausted(grade);

  return (
    <Screen>
      <TopBar title={meta.title} subtitle={`${info.name} · Class pack`} accent={meta.color} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.card}>
            <Text style={styles.lock}>🔒</Text>
            <Text style={styles.title}>This game is in the class pack</Text>
            <Text style={styles.body}>
              {freeGamesUsed
                ? `Your free games in ${info.name} have been played. Unlock ${info.name} to keep playing ${meta.title.toLowerCase()} and every other game in this class.`
                : `${info.name} includes two free games — ${freeTitles.join(' and ')}. Unlock ${info.name} to play ${meta.title.toLowerCase()} and every other game in this class.`}
            </Text>

            <View style={styles.freeBox}>
              <Text style={styles.freeTitle}>
                {freeGamesUsed ? `Free games used in ${info.name}` : `Free in ${info.name}`}
              </Text>
              <Text style={styles.freeList}>{freeTitles.join(' · ')}</Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unlock ${info.name}`}
              onPress={() => router.push(`/paywall?grade=${grade}`)}
              style={({ pressed }) => [
                styles.primary,
                { backgroundColor: meta.color },
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>
                Unlock {info.name}{classPrice ? ` · ${classPrice}` : ''}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Back to ${info.name}`}
              onPress={() => router.replace(`/class/${grade}`)}
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Back to {info.name}</Text>
            </Pressable>
          </View>
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: 10,
    paddingBottom: 30,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 26,
    alignItems: 'center',
    ...shadow,
  },
  lock: {
    fontSize: 54,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 8,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
  },
  freeBox: {
    alignSelf: 'stretch',
    backgroundColor: colors.goldSoft,
    borderRadius: 18,
    padding: 14,
    marginTop: 18,
    marginBottom: 20,
  },
  freeTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.ink,
    opacity: 0.65,
    textTransform: 'uppercase',
  },
  freeList: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 4,
  },
  primary: {
    alignSelf: 'stretch',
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
    alignSelf: 'stretch',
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
});
