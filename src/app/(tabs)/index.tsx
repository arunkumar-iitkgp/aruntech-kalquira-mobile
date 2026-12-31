import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { freeActivitiesPerDay } from '@/config/firebase';
import { adminConfigured, listUsers } from '@/lib/admin';
import { ACTIVITIES, CLASS_ACTIVITIES, type ActivityId } from '@/data/activities';
import { classGif } from '@/data/classGifs';
import { nurseryGif } from '@/data/nurseryGif';
import { useAuth } from '@/lib/auth';
import { useBilling } from '@/lib/billing';
import { classLabel, useChildren } from '@/lib/children';
import { useEntitlement } from '@/lib/entitlement';
import { getActivityRecord, useProgress } from '@/lib/progress';
import { subscribeToPushEvents } from '@/lib/push';
import { useTabBarClearance } from '@/lib/tabBar';
import { useAgeMode } from '@/components/AgeGateGuard';
import { ChildSwitcher } from '@/components/ChildSwitcher';
import { HeroFloatGlyphs } from '@/components/HeroFloatGlyphs';
import { Chip, PageWrap, StarRow } from '@/components/ui';
import {
  classInfo,
  colors,
  defaultHeaderTheme,
  headerThemeFor,
  headerThemes,
  layout,
  shadow,
  type Grade,
  type HeaderTheme,
} from '@/theme';

const GRADES: Grade[] = [1, 2, 3, 4, 5];

/** Palettes the header steps through, starting with the neutral teal pair. */
const HEADER_THEME_SEQUENCE: HeaderTheme[] = [
  defaultHeaderTheme,
  ...GRADES.map((grade) => headerThemes[grade]),
];
const HEADER_THEME_INTERVAL_MS = 9000;
const HEADER_THEME_FADE_MS = 4000;

/** The same route the class screen uses for each game. */
const activityRoute = (grade: Grade, activity: ActivityId) => {
  if (activity === 'match') return `/match/${grade}`;
  if (activity === 'pictures') return `/picture-match/${grade}`;
  if (activity === 'sides-corners') return `/sides-corners/${grade}`;
  if (activity === 'shape-picker') return `/shape-picker/${grade}`;
  if (activity === 'compare' && grade <= 2) return `/compare/${grade}`;
  if (activity === 'hindi') return `/hindi/${grade}`;
  if (activity === 'reading') return `/reading/${grade}`;
  return `/quiz/${grade}/${activity}`;
};

export default function HomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Scale the logo with the screen, capped so the hero text keeps its room.
  const logoSize = Math.min(84, Math.max(56, Math.round(width * 0.18)));
  // The header is a solid block with rounded bottom corners, so the colour ends
  // on a crisp edge and the white canvas starts immediately below it.
  const headerRadius = Math.round(Math.min(width, layout.maxWidth) * 0.18);
  const tabBarSpace = useTabBarClearance();
  const { progress, totalStars, lastActivity } = useProgress();
  const { activeChild } = useChildren();
  // Child-safe mode: no plan card, no account bar, no purchase entry points.
  const { childSafe } = useAgeMode();
  // The header opens on the palette of the class the parent selected, then the
  // timer below steps it through the rest. The pair lives in state so both the
  // base band and the accent disc repaint together.
  const selectedGrade = activeChild?.grade;
  const startPaletteIndex = Math.max(
    0,
    HEADER_THEME_SEQUENCE.indexOf(headerThemeFor(selectedGrade)),
  );
  // The pair on screen and the pair it is fading towards; `mix` runs 0 -> 1 over
  // HEADER_THEME_FADE_MS and the colours interpolate between the two.
  const [paletteStep, setPaletteStep] = useState({
    from: startPaletteIndex,
    to: startPaletteIndex,
  });
  const paletteIndexRef = useRef(startPaletteIndex);
  const [float] = useState(() => new Animated.Value(0));
  const [mix] = useState(() => new Animated.Value(1));

  const fadeToPalette = useCallback(
    (next: number) => {
      const current = paletteIndexRef.current;
      if (current === next) return;
      paletteIndexRef.current = next;
      setPaletteStep({ from: current, to: next });
      mix.setValue(0);
      Animated.timing(mix, {
        toValue: 1,
        duration: HEADER_THEME_FADE_MS,
        useNativeDriver: false,
      }).start();
    },
    [mix],
  );

  // Sequence trigger: while the Play tab is on screen the header eases from one
  // two-tone pair to the next. Blur stops the timer so a hidden tab is inert, and
  // returning to the tab restarts from the selected child's own palette.
  useFocusEffect(
    useCallback(() => {
      fadeToPalette(
        Math.max(0, HEADER_THEME_SEQUENCE.indexOf(headerThemeFor(selectedGrade))),
      );
      const timer = setInterval(() => {
        fadeToPalette((paletteIndexRef.current + 1) % HEADER_THEME_SEQUENCE.length);
      }, HEADER_THEME_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [fadeToPalette, selectedGrade]),
  );

  const baseColor = useMemo(
    () =>
      mix.interpolate({
        inputRange: [0, 1],
        outputRange: [
          HEADER_THEME_SEQUENCE[paletteStep.from].base,
          HEADER_THEME_SEQUENCE[paletteStep.to].base,
        ],
      }),
    [mix, paletteStep.from, paletteStep.to],
  );
  // Gentle float: the owl drifts up a few pixels and sways a couple of degrees,
  // riding the same value so both parts stay in phase.
  const floatStyle = useMemo(
    () => ({
      transform: [
        { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }) },
        { rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] }) },
      ],
    }),
    [float],
  );

  useFocusEffect(
    useCallback(() => {
      const sway = Animated.loop(
        Animated.sequence([
          Animated.timing(float, {
            toValue: 1,
            duration: 2200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(float, {
            toValue: 0,
            duration: 2200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
      sway.start();
      return () => sway.stop();
    }, [float]),
  );

  const { user } = useAuth();
  const { priceFor } = useBilling();
  const familyPrice = priceFor('family_annual');
  const {
    unlockedClasses,
    owner,
    requestStatus,
    requestedGrade,
    classUntil,
    trialExhausted,
    plan,
    trialDaysLeft,
    traceUnlocked,
    locked,
    allowanceRemaining,
  } = useEntitlement();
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
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') void load();
    });
    // A foreground push (or a tap that navigates back here) refreshes the badge
    // immediately instead of waiting for the next poll.
    const unsubscribe = subscribeToPushEvents(() => void load());

    return () => {
      alive = false;
      clearInterval(timer);
      appState.remove();
      unsubscribe();
    };
  }, [owner]);

  // Everything labelled on this screen follows the profile the parent picked.
  const childName = activeChild?.name ?? 'your child';
  const childGrade = activeChild?.grade ?? 1;
  const isNurseryChild = childGrade === 'nursery';
  const focusGrade: Grade | null = isNurseryChild
    ? null
    : (lastActivity?.grade ?? childGrade);
  const continueActivity: ActivityId | null =
    !isNurseryChild && lastActivity && focusGrade === lastActivity.grade
      ? lastActivity.activity
      : null;
  const continueRecord =
    continueActivity && focusGrade
      ? progress[String(focusGrade)]?.[continueActivity]
      : undefined;
  const continueTitle = isNurseryChild
    ? 'Continue Nursery Activity'
    : `Continue ${classLabel(focusGrade ?? childGrade)} Activity`;
  const continueSub = isNurseryChild
    ? 'Trace & write · A–Z, a–z and 1–20'
    : continueActivity
      ? `${ACTIVITIES[continueActivity].title} · best ${continueRecord?.bestPercent ?? 0}%`
      : `${freeActivitiesPerDay} free activities a day to get started`;

  const goContinue = () => {
    // After the three-day trial nothing opens except the plan chooser.
    if (locked) {
      router.push('/paywall');
      return;
    }
    if (isNurseryChild) {
      router.push('/tracing');
      return;
    }
    if (continueActivity && focusGrade) {
      router.push(activityRoute(focusGrade, continueActivity));
      return;
    }
    router.push(`/class/${focusGrade ?? 1}`);
  };

  const planActive = owner || unlockedClasses.length > 0 || traceUnlocked;
  const activeGrade = unlockedClasses[0];
  // Nursery can be bought as its own single-class plan, so that plan may have
  // no numbered class at all.
  const singleLabel = traceUnlocked && !activeGrade ? 'Nursery' : `Class ${activeGrade}`;
  const singleGrade = activeGrade ?? 1;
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
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      {/* The header is the first child of the page, so it scrolls away with the
          sections beneath the arch instead of staying pinned. */}
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Solid fill, crisply clipped by the bottom corners, ending exactly on
            the profile section below. */}
        <Animated.View
          style={[
            styles.header,
            {
              backgroundColor: baseColor,
              borderBottomLeftRadius: headerRadius,
              borderBottomRightRadius: headerRadius,
            },
          ]}
        >
          {/* Drifting operators and letters for depth, behind the owl and text. */}
          <HeroFloatGlyphs />
          <View
            style={[
              styles.headerInner,
              {
                paddingTop: insets.top + 18,
                paddingBottom: 24,
              },
            ]}
          >
            <View style={styles.heroText}>
              <Text style={styles.kicker}>FUN LEARNING FOR KIDS</Text>
              <Text style={styles.title}>kalquira</Text>
              <Text style={styles.greeting}>
                Hi {childName} 👋 · {classLabel(childGrade)}
              </Text>
              <Text style={styles.tagline}>
                Maths, shapes, money, spelling and alphabet games for Class 1 to 5.
              </Text>
              <View style={styles.chips}>
                <Chip background="#FFFFFF">⭐ {totalStars} stars</Chip>
                <Chip background="#FFFFFF">🎮 {gamesPlayed} games played</Chip>
              </View>
            </View>
            <Animated.View
              style={[styles.logoFloat, { width: logoSize, height: logoSize }, floatStyle]}
            >
              <Image
                source={require('../../../assets/owl.png')}
                style={{ width: logoSize, height: logoSize }}
                resizeMode="contain"
                accessibilityLabel="kalquira app logo"
              />
            </Animated.View>
          </View>
        </Animated.View>

        <PageWrap>
          <ChildSwitcher />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${continueTitle} for ${childName}`}
            onPress={goContinue}
            style={({ pressed }) => [styles.continueCard, pressed && styles.cardPressed]}
          >
            <View style={styles.continueBubble}>
              <Text style={styles.continueEmoji}>{isNurseryChild ? '✍️' : '▶️'}</Text>
            </View>
            <View style={styles.continueText}>
              <Text style={styles.continueKicker} numberOfLines={1}>
                {childName.toUpperCase()} · {classLabel(childGrade).toUpperCase()}
              </Text>
              <Text style={styles.continueTitle} numberOfLines={1}>
                {continueTitle}
              </Text>
              <Text style={styles.continueSub} numberOfLines={1}>
                {continueSub}
              </Text>
            </View>
            <View style={styles.continuePill}>
              <Text style={styles.continuePillText}>Play</Text>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tracing and writing practice: capital letters, small letters and numbers 1 to 20"
            onPress={() => router.push(locked ? '/paywall' : '/tracing')}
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

          {childSafe ? null : (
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
              {owner ? '👑' : planActive ? '🏆' : '🎁'}
            </Text>
            <View style={styles.planText}>
              <Text style={styles.planTitle}>
                {owner
                  ? 'Owner access'
                  : plan === 'trial'
                    ? 'Trial active'
                    : plan === 'lifetime'
                      ? 'Lifetime access'
                      : plan === 'family_annual'
                        ? 'Family Pass active'
                        : plan === 'single_annual'
                          ? `${singleLabel} active`
                          : 'Choose a plan'}
              </Text>
              <Text style={styles.planSub} numberOfLines={2}>
                {owner
                  ? `Every class is unlocked free for ${user?.email ?? 'you'}`
                  : plan === 'trial'
                    ? `Trial -- ${trialDaysLeft} days left · ${allowanceRemaining} of ${freeActivitiesPerDay} activities today`
                    : plan === 'lifetime'
                      ? 'Every class + Nursery, forever'
                      : plan === 'family_annual'
                        ? `Every class + Nursery until ${formatUntil(classUntil(activeGrade))}`
                        : plan === 'single_annual'
                          ? `${singleLabel} until ${formatUntil(classUntil(singleGrade))}`
                          : requestStatus === 'pending' && requestedGrade
                            ? `Class ${requestedGrade} request sent -- waiting for the owner`
                            : requestStatus === 'pending'
                              ? 'Full access request sent -- waiting for the owner'
                              : requestStatus === 'denied' && requestedGrade
                                ? `Class ${requestedGrade} not approved -- pay or ask the owner again`
                                : requestStatus === 'denied'
                                  ? 'Request not approved -- pay or ask the owner again'
                                  : locked
                                    ? `Your 3-day free trial has ended${familyPrice ? ` -- Family Pass ${familyPrice}` : ''}`
                                    : `${allowanceRemaining} of ${freeActivitiesPerDay} free activities left today${familyPrice ? ` -- Family Pass ${familyPrice}` : ''}`}
              </Text>
            </View>
            <View style={[styles.planPill, planActive && styles.planPillActive]}>
              <Text style={[styles.planPillText, planActive && styles.planPillTextActive]}>
                {plan !== 'free' ? 'Active' : 'Choose'}
              </Text>
            </View>
          </Pressable>
          )}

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
              const shut = locked && !unlocked;

              return (
                <Pressable
                  key={grade}
                  accessibilityRole="button"
                  accessibilityLabel={
                    unlocked
                      ? info.name
                      : shut
                        ? `${info.name}: locked, choose a plan to play`
                        : `${info.name}: ${freeActivitiesPerDay} free activities a day, unlock with the Family Pass`
                  }
                  onPress={() => router.push(shut && !childSafe ? '/paywall' : `/class/${grade}`)}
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
                        {shut
                          ? 'Trial ended -- choose a plan'
                          : trialExhausted(grade)
                            ? `Today's ${freeActivitiesPerDay} free activities used`
                            : `${freeActivitiesPerDay} free activities a day`}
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

          {childSafe ? null : (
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
                  : plan === 'trial'
                    ? `Trial -- ${trialDaysLeft} days left · ${allowanceRemaining} of ${freeActivitiesPerDay} activities today`
                    : plan === 'lifetime'
                      ? 'Lifetime -- every class, forever'
                      : plan === 'family_annual'
                        ? `Family Pass -- until ${formatUntil(classUntil(activeGrade))}`
                        : plan === 'single_annual'
                          ? `${singleLabel} -- until ${formatUntil(classUntil(singleGrade))}`
                          : requestStatus === 'pending' && requestedGrade
                            ? `Free plan -- Class ${requestedGrade} requested`
                            : requestStatus === 'pending'
                              ? 'Free plan -- full access requested'
                              : locked
                                ? 'Trial over -- choose a plan to play'
                                : `Free plan -- ${allowanceRemaining} of ${freeActivitiesPerDay} activities left today`}
              </Text>
            </View>
            <Text style={styles.accountChevron}>›</Text>
          </Pressable>
          )}

          {childSafe ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="For parents and guardians: set up an account"
              onPress={() => router.push('/parent-signin')}
              style={({ pressed }) => [styles.parentBar, pressed && styles.cardPressed]}
            >
              <Text style={styles.parentBarEmoji}>👨‍👩‍👧</Text>
              <View style={styles.accountText}>
                <Text style={styles.accountEmail}>For parents and guardians</Text>
                <Text style={styles.accountPlan}>
                  Set up the account, profiles and plan on this phone
                </Text>
              </View>
              <Text style={styles.accountChevron}>›</Text>
            </Pressable>
          ) : null}
        </PageWrap>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scroll: {
    paddingTop: 0,
  },
  /* Solid header block that scrolls with the page, clipped by its rounded bottom
     corners. The palette cross-fades on the timer; the owl is a transparent PNG
     sitting straight on the colour, with no badge, border or background of its
     own. */
  header: {
    overflow: 'hidden',
  },
  headerInner: {
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroText: {
    flex: 1,
    paddingRight: 8,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: 'rgba(255,255,255,0.72)',
  },
  title: {
    fontSize: 39,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: 0.4,
  },
  greeting: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FFE28A',
    marginTop: 8,
  },
  tagline: {
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 6,
    maxWidth: 420,
  },
  continueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.ink,
    borderRadius: 22,
    padding: 14,
    marginBottom: 16,
    ...shadow,
  },
  continueBubble: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueEmoji: {
    fontSize: 20,
  },
  continueText: {
    flex: 1,
  },
  continueKicker: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    color: 'rgba(255,255,255,0.65)',
  },
  continueTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
  },
  continueSub: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.72)',
    marginTop: 2,
  },
  continuePill: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  continuePillText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  logoFloat: {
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
    backgroundColor: colors.card,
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
    backgroundColor: colors.primarySoft,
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
    backgroundColor: colors.card,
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
    color: colors.primary,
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
    backgroundColor: colors.primary,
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
  parentBar: {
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
  parentBarEmoji: {
    fontSize: 20,
    marginLeft: 9,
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
