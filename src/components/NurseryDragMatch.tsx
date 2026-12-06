import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Confetti } from '@/components/Confetti';
import { NURSERY_UNLOCK_PRICE } from '@/lib/billing/catalog';
import { useBilling } from '@/lib/billing';
import { useEntitlement } from '@/lib/entitlement';
import { useTraceSounds } from '@/lib/sfx';
import { useVoice } from '@/lib/voice';
import {
  NURSERY_MATCH_MODES,
  findNearestTarget,
  getNurseryTargets,
  getPlayableNurseryTargets,
  isFreeNurseryTarget,
  isNurseryMatch,
  nurseryNumberWord,
  type NurseryMatchMode,
  type TargetLayout,
} from '@/lib/nurseryMatch';
import { shuffleList } from '@/lib/random';
import { colors, shadow } from '@/theme';

export default function NurseryDragMatch() {
  const router = useRouter();
  const { pop: playPop, cheer: playCheer } = useTraceSounds();
  const { say } = useVoice();
  const { traceUnlocked } = useEntitlement();
  const { priceFor } = useBilling();
  const { width } = useWindowDimensions();
  // Live Play price once it arrives; the list price until then.
  const nurseryPrice = priceFor('single_annual', 'nursery') ?? NURSERY_UNLOCK_PRICE;
  // The board is laid out like a tablet game: on a phone a friendly, non-blocking
  // tip sits in the header. It never covers the board or stops a tap.
  const showTabletTip = width < 768;

  const [mode, setMode] = useState<NurseryMatchMode>('numbers');
  const targets = useMemo(() => getNurseryTargets(mode), [mode]);
  // Only 1–3, A–C and a–c are free; the rest are part of Nursery access.
  const playableTargets = useMemo(
    () => getPlayableNurseryTargets(mode, traceUnlocked),
    [mode, traceUnlocked],
  );
  const lockedCount = targets.length - playableTargets.length;
  const [tray, setTray] = useState<string[]>(() => shuffleList(targets));
  const [solved, setSolved] = useState<Set<string>>(() => new Set());
  const [dragging, setDragging] = useState<string | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [celebrating, setCelebrating] = useState(false);

  const [pan] = useState(() => new Animated.ValueXY());
  const [wiggle] = useState(() => new Animated.Value(0));
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const startPointerRef = useRef({ x: 0, y: 0 });
  const tileOriginRef = useRef<{ x: number; y: number; width: number; height: number } | null>(
    null,
  );
  const dragValueRef = useRef<string | null>(null);
  const targetRefs = useRef<Record<string, any>>({});
  const tileRefs = useRef<Record<string, any>>({});
  const targetLayoutsRef = useRef<TargetLayout[]>([]);
  const tileLayoutsRef = useRef<Record<string, { x: number; y: number; width: number; height: number }>>({});

  const useNativeDriver = Platform.OS !== 'web';

  // The wiggle rides the native driver on its own inner view, while the outer
  // view keeps the JS-driven `pan`. Two nodes, so neither one drags the other's
  // props onto its driver: that is what used to make `finishDrag` throw
  // "Attempting to run JS driven animation on animated node that has been moved
  // to native" in a release build, closing the app on every drop.
  //
  // Starting in an effect (rather than inside `beginDrag`) guarantees the tile
  // is already mounted with `wiggle` in its style before the native node is
  // created.
  useEffect(() => {
    if (!dragging) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wiggle, { toValue: 1, duration: 110, useNativeDriver }),
        Animated.timing(wiggle, { toValue: -1, duration: 110, useNativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [dragging, useNativeDriver, wiggle]);

  const switchMode = useCallback(
    (newMode: NurseryMatchMode) => {
      const nextTargets = getNurseryTargets(newMode);
      setMode(newMode);
      setTray(shuffleList(nextTargets));
      setSolved(new Set());
      setDragging(null);
      setCelebrating(false);
      dragValueRef.current = null;
      pan.setValue({ x: 0, y: 0 });
      wiggle.setValue(0);
      targetLayoutsRef.current = [];
      tileLayoutsRef.current = {};
    },
    [pan, wiggle],
  );

  const beginDrag = useCallback(
    (value: string, event: { nativeEvent: { pageX: number; pageY: number } }) => {
      if (solved.has(value)) return;
      if (!traceUnlocked && !isFreeNurseryTarget(value)) return;
      if (dragValueRef.current && dragValueRef.current !== value) return;
      const origin = tileLayoutsRef.current[value];
      if (!origin) return;

      tileOriginRef.current = origin;
      dragOffsetRef.current = { x: 0, y: 0 };
      startPointerRef.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      pan.setValue({ x: 0, y: 0 });
      dragValueRef.current = value;
      setDragging(value);
      setScrollEnabled(false);

      if (mode === 'numbers') say(nurseryNumberWord(value));

      wiggle.stopAnimation();
      wiggle.setValue(0);
    },
    [mode, pan, say, solved, traceUnlocked, wiggle],
  );

  const moveDrag = useCallback(
    (value: string, event: { nativeEvent: { pageX: number; pageY: number } }) => {
      if (dragValueRef.current !== value) return;
      const dx = event.nativeEvent.pageX - startPointerRef.current.x;
      const dy = event.nativeEvent.pageY - startPointerRef.current.y;
      dragOffsetRef.current = { x: dx, y: dy };
      pan.x.setValue(dx);
      pan.y.setValue(dy);
    },
    [pan],
  );

  const finishDrag = useCallback(
    (value: string) => {
      if (dragValueRef.current !== value) return;
      const origin = tileOriginRef.current;
      wiggle.stopAnimation();
      wiggle.setValue(0);

      if (!origin) {
        dragValueRef.current = null;
        setDragging(null);
        setScrollEnabled(true);
        pan.setValue({ x: 0, y: 0 });
        return;
      }

      const point = {
        x: origin.x + origin.width / 2 + dragOffsetRef.current.x,
        y: origin.y + origin.height / 2 + dragOffsetRef.current.y,
      };
      const targetValue = findNearestTarget(point, targetLayoutsRef.current, 70);

      if (targetValue && isNurseryMatch(value, targetValue) && !solved.has(targetValue)) {
        const target = targetLayoutsRef.current.find((entry) => entry.value === targetValue);
        if (target) {
          const snapX = target.x + target.width / 2 - (origin.x + origin.width / 2);
          const snapY = target.y + target.height / 2 - (origin.y + origin.height / 2);
          Animated.spring(pan, {
            toValue: { x: snapX, y: snapY },
            useNativeDriver: false,
            speed: 20,
            bounciness: 4,
          }).start(() => {
            const nextSolved = new Set(solved);
            nextSolved.add(value);
            setSolved(nextSolved);
            pan.setValue({ x: 0, y: 0 });
            dragValueRef.current = null;
            setDragging(null);
            setScrollEnabled(true);
            playPop();
            if (nextSolved.size === playableTargets.length) {
              setCelebrating(true);
              playCheer();
            }
          });
          return;
        }
      }

      Animated.spring(pan, {
        toValue: { x: 0, y: 0 },
        useNativeDriver: false,
        speed: 20,
        bounciness: 8,
      }).start(() => {
        dragValueRef.current = null;
        setDragging(null);
        setScrollEnabled(true);
      });
    },
    [pan, playPop, playCheer, playableTargets.length, solved, wiggle],
  );

  const cancelDrag = useCallback(
    (value: string) => {
      if (dragValueRef.current !== value) return;
      wiggle.stopAnimation();
      wiggle.setValue(0);
      dragValueRef.current = null;
      setDragging(null);
      setScrollEnabled(true);
      pan.setValue({ x: 0, y: 0 });
    },
    [pan, wiggle],
  );

  const resetRound = useCallback(() => {
    setTray(shuffleList(targets));
    setSolved(new Set());
    setCelebrating(false);
    dragValueRef.current = null;
    setDragging(null);
    pan.setValue({ x: 0, y: 0 });
    wiggle.setValue(0);
  }, [pan, targets, wiggle]);

  const measureTarget = useCallback((value: string, ref: any) => {
    if (!ref) return;
    ref.measureInWindow((x: number, y: number, windowWidth: number, windowHeight: number) => {
      const entry: TargetLayout = { value, x, y, width: windowWidth, height: windowHeight };
      const index = targetLayoutsRef.current.findIndex((item) => item.value === value);
      if (index >= 0) targetLayoutsRef.current[index] = entry;
      else targetLayoutsRef.current.push(entry);
    });
  }, []);

  const measureTile = useCallback((value: string, ref: any) => {
    if (!ref) return;
    ref.measureInWindow((x: number, y: number, windowWidth: number, windowHeight: number) => {
      tileLayoutsRef.current[value] = { x, y, width: windowWidth, height: windowHeight };
    });
  }, []);

  const wiggleScale = wiggle.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [1.06, 1, 1.08],
  });
  const wiggleRotate = wiggle.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-4deg', '4deg'],
  });

  const tileCount = tray.filter(
    (value) => !solved.has(value) && (traceUnlocked || isFreeNurseryTarget(value)),
  ).length;
  const completedLabel = traceUnlocked
    ? mode === 'numbers'
      ? 'Numbers 1 to 20'
      : mode === 'uppercase'
        ? 'Capital letters A to Z'
        : 'Small letters a to z'
    : mode === 'numbers'
      ? 'Free numbers 1 to 3'
      : mode === 'uppercase'
        ? 'Free capital letters A to C'
        : 'Free small letters a to c';

  return (
    <View style={styles.wrap}>
      <View style={styles.modeRow}>
        {NURSERY_MATCH_MODES.map((entry) => {
          const active = entry.id === mode;
          return (
            <Pressable
              key={entry.id}
              accessibilityRole="button"
              accessibilityLabel={entry.label}
              onPress={() => switchMode(entry.id)}
              style={({ pressed }) => [
                styles.modePill,
                active && styles.modePillActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.modeEmoji}>{entry.emoji}</Text>
              <Text style={[styles.modeLabel, active && styles.modeLabelActive]}>{entry.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {showTabletTip ? (
        <View style={styles.tabletTip}>
          <Text style={styles.tabletTipIcon}>💡</Text>
          <Text style={styles.tabletTipText}>
            Drag & Match is best on a tablet or a larger screen — the roomy board gives little
            fingers more space. You can play normally right here on this phone.
          </Text>
        </View>
      ) : null}

      {traceUnlocked ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Unlock every number and letter for ${nurseryPrice}`}
          onPress={() => router.push('/paywall?grade=nursery')}
          style={({ pressed }) => [styles.unlockPill, pressed && styles.pressed]}
        >
          <Text style={styles.unlockPillText}>🔒 Unlock all of Nursery · {nurseryPrice}</Text>
        </Pressable>
      )}

      <Text style={styles.progressText}>
        {solved.size} of {playableTargets.length} matched
        {lockedCount > 0 ? ` · ${lockedCount} locked` : ''}
      </Text>

      <ScrollView
        style={styles.targetScroll}
        contentContainerStyle={styles.targetContent}
        scrollEnabled={scrollEnabled}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.targetGrid}>
          {targets.map((value) => {
            const done = solved.has(value);
            const targetLocked = !traceUnlocked && !isFreeNurseryTarget(value);
            return (
              <Pressable
                key={`target-${value}`}
                accessibilityRole="button"
                accessibilityLabel={
                  targetLocked
                    ? `${value} slot, locked. Unlock Nursery to play it.`
                    : `${value} slot`
                }
                disabled={!targetLocked}
                onPress={() => router.push('/paywall?grade=nursery')}
                ref={(ref) => {
                  targetRefs.current[value] = ref;
                }}
                onLayout={() => {
                  const ref = targetRefs.current[value];
                  if (ref) measureTarget(value, ref);
                }}
                style={[
                  styles.targetSlot,
                  done && styles.targetSlotDone,
                  targetLocked && styles.targetSlotLocked,
                ]}
              >
                <Text
                  style={[
                    styles.targetText,
                    done && styles.targetTextDone,
                    targetLocked && styles.targetTextLocked,
                  ]}
                >
                  {value}
                </Text>
                {targetLocked ? <Text style={styles.targetLock}>🔒</Text> : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.trayWrap}>
        <Text style={styles.activeDisplay}>
          {dragging
            ? `Dragging ${dragging}${mode === 'numbers' ? ` · ${nurseryNumberWord(dragging)}` : ''}`
            : 'Drag a tile to its matching slot'}
        </Text>
        <Text style={styles.trayTitle}>Drag from here</Text>
        <View style={styles.trayGrid}>
          {tray.map((value) => {
            if (solved.has(value)) return null;
            // Paid tiles only enter the tray once Nursery is unlocked.
            if (!traceUnlocked && !isFreeNurseryTarget(value)) return null;
            const active = dragging === value;
            return (
              <Animated.View
                key={`tile-${value}`}
                ref={(ref) => {
                  tileRefs.current[value] = ref;
                }}
                onLayout={() => {
                  const ref = tileRefs.current[value];
                  if (ref) measureTile(value, ref);
                }}
                style={[
                  styles.tile,
                  active && {
                    transform: [{ translateX: pan.x }, { translateY: pan.y }],
                    zIndex: 10,
                    elevation: 10,
                  },
                ]}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(event) => beginDrag(value, event)}
                onResponderMove={(event) => moveDrag(value, event)}
                onResponderRelease={() => finishDrag(value)}
                onResponderTerminate={() => cancelDrag(value)}
              >
                <Animated.View
                  style={[
                    styles.tileInner,
                    active && {
                      transform: [{ scale: wiggleScale }, { rotate: wiggleRotate }],
                    },
                  ]}
                >
                  <Text style={styles.tileText}>{value}</Text>
                </Animated.View>
              </Animated.View>
            );
          })}
        </View>
        {tileCount === 0 && !celebrating ? (
          <Text style={styles.allDoneHint}>All matched!</Text>
        ) : null}
      </View>

      {celebrating ? (
        <View style={styles.celebrateOverlay}>
          <Confetti count={40} colors={['#FF6B6B', colors.gold, colors.good, colors.clay, colors.primary]} />
          <View style={styles.celebrateCard}>
            <Text style={styles.celebrateEmoji}>🎉</Text>
            <Text style={styles.celebrateTitle}>All matched!</Text>
            <Text style={styles.celebrateText}>{completedLabel} complete.</Text>
            {traceUnlocked ? null : (
              <Text style={styles.celebrateUnlock}>
                Numbers 4–20, D–Z and d–z open with Nursery · {nurseryPrice}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Play again"
              onPress={resetRound}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>Play again 🔁</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
    justifyContent: 'center',
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  modePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeEmoji: {
    fontSize: 16,
  },
  modeLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  modeLabelActive: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.7,
  },
  tabletTip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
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
  unlockPill: {
    alignSelf: 'center',
    marginBottom: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft,
  },
  unlockPillText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.ink,
  },
  progressText: {
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
    paddingBottom: 6,
  },
  targetScroll: {
    flex: 1,
  },
  targetContent: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  targetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  targetSlot: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  targetSlotDone: {
    backgroundColor: colors.goodSoft,
    borderColor: colors.good,
  },
  targetSlotLocked: {
    backgroundColor: colors.panel,
    borderStyle: 'dashed',
    borderColor: colors.line,
  },
  targetText: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.muted,
    opacity: 0.55,
  },
  targetTextDone: {
    color: colors.good,
    opacity: 1,
  },
  targetTextLocked: {
    opacity: 0.35,
  },
  targetLock: {
    position: 'absolute',
    right: 3,
    bottom: 1,
    fontSize: 9,
  },
  trayWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: colors.panel,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  activeDisplay: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.muted,
    textAlign: 'center',
    marginBottom: 6,
  },
  trayTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  trayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    minHeight: 56,
  },
  tile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  tileInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.ink,
  },
  allDoneHint: {
    textAlign: 'center',
    color: colors.good,
    fontWeight: '900',
    marginTop: 8,
  },
  celebrateOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(251, 241, 224, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  celebrateCard: {
    width: '90%',
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: colors.good,
    padding: 22,
    alignItems: 'center',
    ...shadow,
  },
  celebrateEmoji: {
    fontSize: 40,
  },
  celebrateTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 4,
  },
  celebrateText: {
    fontSize: 14,
    color: colors.muted,
    marginTop: 6,
    textAlign: 'center',
  },
  celebrateUnlock: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink,
    opacity: 0.7,
    marginTop: 6,
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: 14,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
});