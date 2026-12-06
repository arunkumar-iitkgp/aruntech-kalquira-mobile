import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Confetti } from '@/components/Confetti';
import { TraceModel } from '@/components/TraceModel';
import { TracingCanvas } from '@/components/TracingCanvas';
import { PageWrap, ProgressBar, Screen, StarRow, TopBar } from '@/components/ui';
import { nurseryGif } from '@/data/nurseryGif';
import NurseryDragMatch from '@/components/NurseryDragMatch';
import { isFreeTraceItem, TRACE_GROUPS } from '@/data/tracing';
import { useBilling } from '@/lib/billing';
import { NURSERY_UNLOCK_PRICE } from '@/lib/billing/catalog';
import { useChildren } from '@/lib/children';
import { useEntitlement } from '@/lib/entitlement';
import { useActivityTimer } from '@/lib/progress';
import { useTraceSounds } from '@/lib/sfx';
import { readTracingProgress, saveTracingProgress } from '@/lib/tracingProgress';
import { useVoice } from '@/lib/voice';
import { colors, shadow } from '@/theme';

/** A practice sheet is the model plus three repetitions, like a workbook line. */
const REPS = 3;

const DEFAULT_HINT = 'Watch the pen, then trace the same shape in box 1.';

/**
 * Trace & write practice for children below Class 1.
 *
 * A child picks capital letters, small letters or numbers 1–20. Every character
 * opens as a practice sheet: the model at the top draws itself stroke by stroke,
 * and below it are three trace boxes. Finishing all three earns confetti, a
 * cheer and a spoken "Great job!". Finished characters get a tick on the rail
 * and are remembered on this device.
 *
 * A, B, C, a, b, c and 1, 2, 3 are free to trace. The Nursery plan, the Family
 * Pass or full access opens the remaining characters.
 */
export default function TracingScreen() {
  const router = useRouter();
  const { activeChild } = useChildren();
  const childId = activeChild?.id ?? null;
  // Nursery time is part of the active child's record, like any game screen.
  useActivityTimer('nursery');
  const { traceUnlocked, locked: trialLocked } = useEntitlement();
  const { priceFor } = useBilling();
  // Nursery is its own ₹500 plan; live Play price once it arrives.
  const nurseryPrice = priceFor('single_annual', 'nursery') ?? NURSERY_UNLOCK_PRICE;
  const { width, height } = useWindowDimensions();
  const { stroke: playStroke, pop: playPop, cheer: playCheer } = useTraceSounds();
  const { say } = useVoice();

  const [groupIndex, setGroupIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [reps, setReps] = useState<boolean[]>(() => Array(REPS).fill(false));
  const [resetKey, setResetKey] = useState(0);
  const [modelToken, setModelToken] = useState(0);
  const [modelDone, setModelDone] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [traced, setTraced] = useState<Record<string, boolean>>({});
  const [nurseryActivity, setNurseryActivity] = useState<'trace' | 'match'>('trace');

  const group = TRACE_GROUPS[groupIndex];
  const item = group.items[charIndex];
  // Nursery is included in the trial, the Family Pass and Lifetime.
  const traceAccess = traceUnlocked;
  const locked = !traceAccess && !isFreeTraceItem(item.id);
  const doneCount = reps.filter(Boolean).length;
  // The box the child should fill next — the first one still empty.
  const firstOpen = reps.findIndex((done) => !done);
  const activeRep = firstOpen === -1 ? REPS - 1 : firstOpen;

  useEffect(() => {
    let alive = true;

    readTracingProgress(childId)
      .then((saved) => {
        if (!alive) return;
        // Merge, so a character finished while the file was loading is kept.
        setTraced((previous) => ({ ...saved, ...previous }));
      })
      .catch(() => {
        // Fresh progress is fine if the saved one cannot be read.
      });

    return () => {
      alive = false;
    };
  }, [childId]);

  const rememberTraced = useCallback((id: string) => {
    setTraced((previous) => {
      if (previous[id]) return previous;
      const next = { ...previous, [id]: true };
      saveTracingProgress(childId, next);
      return next;
    });
  }, [childId]);

  const resetSheet = useCallback((note: string | null = DEFAULT_HINT) => {
    setReps(Array(REPS).fill(false));
    setResetKey((value) => value + 1);
    setCelebrating(false);
    setHint(note);
  }, []);

  const selectGroup = (index: number) => {
    if (index === groupIndex) return;
    setGroupIndex(index);
    setCharIndex(0);
    setModelDone(false);
    resetSheet();
  };

  const selectCharacter = (index: number) => {
    const selected = group.items[index];
    if (index === charIndex) {
      resetSheet();
      if (selected?.group === 'numbers') say(selected.word);
      return;
    }
    setCharIndex(index);
    setModelDone(false);
    resetSheet();
    if (selected?.group === 'numbers') say(selected.word);
  };

  const goTo = (direction: 1 | -1) => {
    setCharIndex((current) => {
      const next = (current + direction + group.items.length) % group.items.length;
      return next;
    });
    setModelDone(false);
    resetSheet();
  };

  const replayModel = () => {
    setModelDone(false);
    setModelToken((value) => value + 1);
  };

  const handleModelDrawn = useCallback(() => {
    setModelDone(true);
    say(item.voice);
  }, [item.voice, say]);

  const handleStroke = (rep: number, index: number, total: number) => {
    playStroke();
    setHint(
      index + 1 < total
        ? `Stroke ${index + 1} done! Now trace dot ${index + 2}.`
        : `Last stroke in box ${rep + 1} — trace it all the way.`,
    );
  };

  const handleRepComplete = (rep: number) => {
    const nextReps = reps.map((done, index) => (index === rep ? true : done));
    setReps(nextReps);

    const finished = nextReps.filter(Boolean).length;
    playPop();

    if (finished >= REPS) {
      setCelebrating(true);
      setHint(null);
      rememberTraced(item.id);
      playCheer();
      say(`Great job! ${item.voice}.`);
      return;
    }

    if (finished === REPS - 1) {
      setHint(`Box ${rep + 1} done! One more to go.`);
      say('One more!');
      return;
    }

    setHint(`Box ${rep + 1} done! ${REPS - finished} more to go.`);
  };

  const tracedInGroup = useMemo(
    () => group.items.filter((entry) => traced[entry.id]).length,
    [group, traced],
  );

  const instruction = celebrating
    ? `You practised ${item.label} three times.`
    : (hint ??
      (modelDone
        ? `Trace ${item.label} in box ${activeRep + 1}, then the next two.`
        : 'Watch the pen draw it, then trace below.'));

  // Room for the model, the three boxes, the rail and the buttons on a short
  // phone: everything but the model is a fixed height, so the sheet is sized
  // from the width and the banner is dropped when the screen is short.
  const pageWidth = Math.min(width, 720) - 36;
  const innerWidth = pageWidth - 24;
  const slotSize = Math.max(70, Math.min(158, Math.floor((innerWidth - 18) / 3)));
  const modelSize = Math.max(96, Math.min(168, Math.round(innerWidth * 0.4)));
  const showBanner = height >= 760;
  // Trace & Write is built for a tablet-sized page; phones get a friendly tip in
  // the header. It sits in the normal flow above the sheet, so it never covers
  // the tracing boxes, and it scrolls away with the page on a short screen.
  const showTabletTip = width < 768;

  // After the three-day trial Nursery is shut as well: straight to the plans.
  if (trialLocked) {
    return (
      <Screen>
        <TopBar
          title="Trace & write"
          subtitle={`${activeChild?.name ?? 'Nursery'} · letters and numbers`}
          accent={colors.primary}
        />
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          showsVerticalScrollIndicator={false}
        >
          <PageWrap>
            <View style={styles.lockPanel}>
              <Text style={styles.lockEmoji}>🔒</Text>
              <Text style={styles.lockTitle}>Nursery is locked</Text>
              <Text style={styles.lockText}>
                Your 3-day free trial has ended. Choose the Family Pass, Lifetime or the Nursery
                single-class plan to keep tracing.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose a plan to unlock Nursery"
                onPress={() => router.push('/paywall')}
                style={({ pressed }) => [
                  styles.lockButton,
                  { backgroundColor: colors.primary },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.lockButtonText}>Choose a plan</Text>
              </Pressable>
            </View>
          </PageWrap>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        title="Trace & write"
        subtitle={`${activeChild?.name ?? 'Nursery'} · letters and numbers`}
        accent={colors.primary}
      />

      <View style={styles.activitySwitcher}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: nurseryActivity === 'trace' }}
          onPress={() => setNurseryActivity('trace')}
          style={({ pressed }) => [
            styles.activityTab,
            nurseryActivity === 'trace' && styles.activityTabActive,
            pressed && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.activityTabText,
              nurseryActivity === 'trace' && styles.activityTabTextActive,
            ]}
          >
            ✍️ Trace & write
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: nurseryActivity === 'match' }}
          onPress={() => setNurseryActivity('match')}
          style={({ pressed }) => [
            styles.activityTab,
            nurseryActivity === 'match' && styles.activityTabActive,
            pressed && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.activityTabText,
              nurseryActivity === 'match' && styles.activityTabTextActive,
            ]}
          >
            🧩 Drag & match
          </Text>
        </Pressable>
      </View>

      {nurseryActivity === 'match' ? (
        <NurseryDragMatch />
      ) : (
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          scrollEnabled={height < 700}
          showsVerticalScrollIndicator={false}
        >
        <PageWrap>
          {showBanner ? (
            <View style={styles.milestones}>
              <Image source={nurseryGif} style={styles.milestonesGif} resizeMode="cover" />
              <View style={styles.milestonesText}>
                <Text style={styles.milestonesKicker}>NURSERY · FIRST STEPS</Text>
                <Text style={styles.milestonesTitle}>Cradle, walk, write</Text>
                <Text style={styles.milestonesSub} numberOfLines={2}>
                  Watch the model, then write it three times — just like a workbook.
                </Text>
              </View>
            </View>
          ) : null}

          {showTabletTip ? (
            <View style={styles.tabletTip}>
              <Text style={styles.tabletTipIcon}>💡</Text>
              <Text style={styles.tabletTipText}>
                Trace & Write is designed with a tablet or larger screen in mind — a wider
                page gives little hands more room to write. You can still trace normally on
                this phone.
              </Text>
            </View>
          ) : null}

          <View style={styles.tabs}>
            {TRACE_GROUPS.map((entry, index) => {
              const active = index === groupIndex;
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={entry.title}
                  onPress={() => selectGroup(index)}
                  style={({ pressed }) => [
                    styles.tab,
                    active && { backgroundColor: entry.accent, borderColor: entry.accent },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {entry.tab}
                  </Text>
                </Pressable>
              );
            })}
            <View style={styles.tabSpacer} />
            {traceAccess ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Unlock Nursery for ${nurseryPrice}`}
                onPress={() => router.push('/paywall?grade=nursery')}
                style={({ pressed }) => [styles.unlockPill, pressed && styles.pressed]}
              >
                <Text style={styles.unlockPillText}>🔒 Unlock Nursery · {nurseryPrice}</Text>
              </Pressable>
            )}
            <View style={[styles.tracedPill, { backgroundColor: group.soft }]}>
              <Text style={[styles.tracedText, { color: group.accent }]}>
                ⭐ {tracedInGroup}/{group.items.length}
              </Text>
            </View>
          </View>

          <View style={styles.sheetWrap}>
            <View style={[styles.sheet, { borderColor: group.soft }]}>
              <View style={styles.sheetHeader}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Watch the model being drawn again"
                  onPress={replayModel}
                  style={({ pressed }) => [pressed && styles.pressed]}
                >
                  <TraceModel
                    key={`${item.id}-${modelToken}`}
                    item={item}
                    accent={group.accent}
                    size={modelSize}
                    onDrawn={handleModelDrawn}
                  />
                </Pressable>

                <View style={styles.sheetInfo}>
                  <Text style={[styles.sheetKicker, { color: group.accent }]}>
                    MODEL · WATCH IT DRAW
                  </Text>
                  <Text style={styles.sheetWord} numberOfLines={1}>
                    {item.group === 'numbers'
                      ? `${item.label} · ${item.word}`
                      : `${item.emoji} ${item.word}`}
                  </Text>
                  <Text style={styles.sheetPhrase} numberOfLines={2}>
                    {item.group === 'numbers'
                      ? `Count and write ${item.label}`
                      : `${item.label} for ${item.word}`}
                  </Text>

                  <View style={styles.sheetMeter}>
                    <ProgressBar value={doneCount / REPS} color={group.accent} height={7} />
                  </View>
                  <View style={styles.sheetMeterRow}>
                    <StarRow stars={doneCount} size={13} />
                    <Text style={[styles.sheetMeterText, { color: group.accent }]}>
                      {doneCount}/{REPS} traced
                    </Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Replay the drawing"
                    onPress={replayModel}
                    style={({ pressed }) => [
                      styles.replay,
                      { borderColor: group.accent },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.replayText, { color: group.accent }]}>▶ Watch again</Text>
                  </Pressable>
                </View>
              </View>

              {locked ? (
                <View style={styles.lockPanel}>
                  <Text style={styles.lockEmoji}>🔒</Text>
                  <Text style={styles.lockTitle}>{item.caption} is part of Nursery</Text>
                  <Text style={styles.lockText}>
                    A, B, C, a, b, c and 1, 2, 3 are free. The rest open with the Nursery
                    plan, and are also included in the Family Pass and Lifetime.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Unlock Nursery for ${nurseryPrice}`}
                    onPress={() => router.push('/paywall?grade=nursery')}
                    style={({ pressed }) => [
                      styles.lockButton,
                      { backgroundColor: group.accent },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.lockButtonText}>Unlock Nursery · {nurseryPrice}</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <View style={styles.divider}>
                    <View style={[styles.dividerLine, { backgroundColor: group.soft }]} />
                    <Text style={[styles.dividerText, { color: group.accent }]}>
                      TRACE {REPS} TIMES
                    </Text>
                    <View style={[styles.dividerLine, { backgroundColor: group.soft }]} />
                  </View>

                  <View style={styles.repRow}>
                    {reps.map((done, rep) => {
                      const active = !done && rep === activeRep;
                      return (
                        <View
                          key={`rep-${rep}`}
                          style={[styles.repColumn, { width: slotSize }]}
                        >
                          <View
                            style={[
                              styles.repBadge,
                              active && { backgroundColor: group.soft },
                              done && { backgroundColor: colors.good },
                            ]}
                          >
                            <Text
                              style={[
                                styles.repBadgeText,
                                active && { color: group.accent },
                                done && styles.repBadgeTextDone,
                              ]}
                            >
                              {done ? '✓' : rep + 1}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.repBox,
                              active && { borderColor: group.accent },
                              done && { borderColor: colors.good },
                            ]}
                          >
                            <TracingCanvas
                              key={`${item.id}-${rep}-${resetKey}`}
                              item={item}
                              accent={group.accent}
                              label={`Box ${rep + 1}`}
                              onStroke={(index, total) =>
                                handleStroke(rep, index, total)
                              }
                              onHint={setHint}
                              onComplete={() => handleRepComplete(rep)}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>

                  <Text style={styles.instruction} numberOfLines={2}>
                    {instruction}
                  </Text>
                </>
              )}
            </View>

            {celebrating && !locked ? (
              <View style={styles.celebrate}>
                <Confetti animated count={26} />
                <View style={[styles.celebrateCard, { borderColor: group.accent }]}>
                  <Text style={styles.celebrateEmoji}>🎉</Text>
                  <Text style={styles.celebrateTitle}>Great job!</Text>
                  <Text style={styles.celebrateText}>
                    {item.emoji} {item.group === 'numbers' ? item.word : `${item.label} for ${item.word}`} — written{' '}
                    {REPS} times.
                  </Text>
                  <StarRow stars={3} size={22} />
                  <View style={styles.celebrateRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Practise ${item.caption} again`}
                      onPress={() => resetSheet("Let's trace it again!")}
                      style={({ pressed }) => [
                        styles.celebrateButton,
                        styles.celebrateGhost,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.celebrateGhostText}>Try again</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Next character"
                      onPress={() => goTo(1)}
                      style={({ pressed }) => [
                        styles.celebrateButton,
                        { backgroundColor: group.accent },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.celebrateButtonText}>Next →</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
            style={styles.railScroll}
          >
            {group.items.map((entry, index) => {
              const active = index === charIndex;
              const done = Boolean(traced[entry.id]);
              const chipLocked = !traceAccess && !isFreeTraceItem(entry.id);
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry.caption}${
                    done ? ', finished' : chipLocked ? ', locked' : ''
                  }`}
                  onPress={() => selectCharacter(index)}
                  style={({ pressed }) => [
                    styles.chip,
                    active && { backgroundColor: group.soft, borderColor: group.accent },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      active && { color: group.accent },
                      chipLocked && styles.chipTextLocked,
                    ]}
                  >
                    {entry.label}
                  </Text>
                  {done ? <Text style={styles.chipTick}>✓</Text> : null}
                  {chipLocked && !done ? <Text style={styles.chipLock}>🔒</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous character"
              onPress={() => goTo(-1)}
              style={({ pressed }) => [styles.control, pressed && styles.pressed]}
            >
              <Text style={styles.controlText}>←</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear the three boxes and start again"
              onPress={() => resetSheet('Boxes cleared. Start in box 1.')}
              style={({ pressed }) => [styles.controlWide, pressed && styles.pressed]}
            >
              <Text style={styles.controlLabel}>↺ Clear</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next character"
              onPress={() => goTo(1)}
              style={({ pressed }) => [
                styles.controlWide,
                styles.controlPrimary,
                { backgroundColor: group.accent },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.controlLabel, styles.controlPrimaryText]}>Next →</Text>
            </Pressable>
          </View>

          {height < 700 ? null : (
            <Text style={styles.footer}>
              Tap the model to watch it drawn again. Trace gently — lift your finger between
              strokes.
            </Text>
          )}
        </PageWrap>
      </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  bodyContent: {
    flexGrow: 1,
    paddingBottom: 12,
  },
  milestones: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderColor: '#D6C7F7',
    borderWidth: 1,
    borderRadius: 18,
    padding: 7,
    marginBottom: 10,
    overflow: 'hidden',
  },
  milestonesGif: {
    width: 92,
    height: 58,
    borderRadius: 12,
  },
  milestonesText: {
    flex: 1,
  },
  milestonesKicker: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: colors.primary,
  },
  milestonesTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 1,
  },
  milestonesSub: {
    fontSize: 10,
    lineHeight: 14,
    color: colors.muted,
    marginTop: 1,
  },
  tabletTip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D6C7F7',
    backgroundColor: colors.primarySoft,
  },
  tabletTipIcon: {
    fontSize: 14,
  },
  tabletTipText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  tab: {
    minWidth: 58,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  tabSpacer: {
    flex: 1,
  },
  tracedPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  unlockPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.goldSoft,
    borderWidth: 1.2,
    borderColor: '#F5C76B',
  },
  unlockPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.goldInk,
  },
  tracedText: {
    fontSize: 12,
    fontWeight: '900',
  },
  sheetWrap: {
    position: 'relative',
  },
  sheet: {
    backgroundColor: '#FFFDF8',
    borderRadius: 24,
    borderWidth: 2,
    padding: 12,
    ...shadow,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sheetInfo: {
    flex: 1,
  },
  sheetKicker: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  sheetWord: {
    fontSize: 19,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 2,
  },
  sheetPhrase: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 1,
  },
  sheetMeter: {
    marginTop: 8,
  },
  sheetMeterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sheetMeterText: {
    fontSize: 11,
    fontWeight: '900',
  },
  replay: {
    alignSelf: 'flex-start',
    marginTop: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.4,
    backgroundColor: colors.card,
  },
  replayText: {
    fontSize: 11,
    fontWeight: '900',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 8,
  },
  dividerLine: {
    flex: 1,
    height: 2,
    borderRadius: 1,
  },
  dividerText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  lockPanel: {
    alignItems: 'center',
    backgroundColor: '#FFF8E8',
    borderWidth: 1.5,
    borderColor: '#F5C76B',
    borderStyle: 'dashed',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 14,
    marginTop: 12,
  },
  lockEmoji: {
    fontSize: 26,
  },
  lockTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 4,
    textAlign: 'center',
  },
  lockText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 3,
    textAlign: 'center',
  },
  lockButton: {
    marginTop: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
  lockButtonText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  repRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 9,
  },
  repColumn: {
    alignItems: 'center',
  },
  repBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F4EEE2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  repBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.muted,
  },
  repBadgeTextDone: {
    color: '#FFFFFF',
  },
  repBox: {
    width: '100%',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  instruction: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 8,
    minHeight: 16,
  },
  celebrate: {
    position: 'absolute',
    top: -6,
    left: -6,
    right: -6,
    bottom: -6,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 251, 243, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  celebrateCard: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 24,
    borderWidth: 2,
    paddingHorizontal: 18,
    paddingVertical: 16,
    width: '92%',
    ...shadow,
  },
  celebrateEmoji: {
    fontSize: 30,
  },
  celebrateTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 2,
  },
  celebrateText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 3,
    marginBottom: 6,
    textAlign: 'center',
  },
  celebrateRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  celebrateButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  celebrateGhost: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  celebrateButtonText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  celebrateGhostText: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.ink,
  },
  railScroll: {
    marginTop: 10,
    marginBottom: 10,
    flexGrow: 0,
  },
  rail: {
    gap: 6,
    paddingVertical: 2,
    paddingRight: 8,
  },
  chip: {
    minWidth: 40,
    height: 42,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  chipText: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
  },
  chipTick: {
    fontSize: 9,
    color: colors.good,
    fontWeight: '900',
  },
  chipLock: {
    fontSize: 8,
  },
  chipTextLocked: {
    color: colors.muted,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  control: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlWide: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlPrimary: {
    borderWidth: 0,
  },
  controlText: {
    fontSize: 20,
    color: colors.ink,
  },
  controlLabel: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  controlPrimaryText: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.65,
    transform: [{ scale: 0.98 }],
  },
  dragMatchButton: {
    alignSelf: 'flex-start',
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  dragMatchText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.primary,
  },
  activitySwitcher: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
    justifyContent: 'center',
  },
  activityTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  activityTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  activityTabText: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.ink,
  },
  activityTabTextActive: {
    color: '#FFFFFF',
  },
  footer: {
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 8,
    paddingHorizontal: 8,
  },
});
