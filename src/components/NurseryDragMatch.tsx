import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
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

/** How far a tile centre may land from a slot centre and still snap. */
const SNAP_DISTANCE = 70;
/** Must match `targetContent.paddingHorizontal` below. */
const TARGET_CONTENT_PADDING = 16;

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
  const [dragOrigin, setDragOrigin] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [wrapOrigin, setWrapOrigin] = useState({ x: 0, y: 0 });
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [celebrating, setCelebrating] = useState(false);
  // Tiles shrink a little on narrow phones so a full A–Z tray always fits on
  // screen without scrolling and never steals height from the target grid.
  const trayTileSize = width >= 768 ? 52 : width >= 420 ? 48 : width >= 360 ? 40 : 34;
  const trayGap = trayTileSize >= 48 ? 8 : 6;

  const [pan] = useState(() => new Animated.ValueXY());
  const [wiggle] = useState(() => new Animated.Value(0));
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const startPointerRef = useRef({ x: 0, y: 0 });
  const tileOriginRef = useRef<{ x: number; y: number; width: number; height: number } | null>(
    null,
  );
  const dragValueRef = useRef<string | null>(null);
  // Slot geometry inside the scroll content. Window coordinates are derived at
  // drop time from the board's fixed frame and the live scroll offset, so a
  // scrolled board can never leave stale hitboxes behind.
  const targetOffsetsRef = useRef<
    Record<string, { x: number; y: number; width: number; height: number }>
  >({});
  const targetScrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const targetFrameRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const scrollOffsetRef = useRef(0);
  // The dragged tile is drawn in this container's overlay, never inside the
  // scrolling tray, so it is not clipped as it leaves the tray.
  const wrapRef = useRef<ComponentRef<typeof View> | null>(null);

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

  const measureBoardFrame = useCallback(() => {
    targetScrollRef.current?.measureInWindow(
      (x: number, y: number, width: number, height: number) => {
        targetFrameRef.current = { x, y, width, height };
      },
    );
  }, []);

  const scrollToTarget = useCallback(
    (value: string) => {
      // Numbers fit at a glance; the 26-slot letter boards are the ones that
      // need to travel to keep the matching slot in view.
      if (mode === 'numbers') return;
      const offset = targetOffsetsRef.current[value];
      const viewport = targetFrameRef.current.height;
      if (!offset || viewport <= 0) return;
      const y = Math.max(0, offset.y - (viewport - offset.height) / 2);
      targetScrollRef.current?.scrollTo({ y, animated: true });
    },
    [mode],
  );

  const switchMode = useCallback(
    (newMode: NurseryMatchMode) => {
      const nextTargets = getNurseryTargets(newMode);
      setMode(newMode);
      setTray(shuffleList(nextTargets));
      setSolved(new Set());
      setDragging(null);
      setDragOrigin(null);
      setScrollEnabled(true);
      setCelebrating(false);
      dragValueRef.current = null;
      pan.setValue({ x: 0, y: 0 });
      wiggle.setValue(0);
      targetOffsetsRef.current = {};
      scrollOffsetRef.current = 0;
      targetScrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [pan, wiggle],
  );

  const beginDrag = useCallback(
    (
      value: string,
      event: {
        nativeEvent: {
          pageX: number;
          pageY: number;
          locationX?: number;
          locationY?: number;
        };
      },
    ) => {
      if (solved.has(value)) return;
      if (!traceUnlocked && !isFreeNurseryTarget(value)) return;
      if (dragValueRef.current && dragValueRef.current !== value) return;
      if (!wrapRef.current) return;

      const { pageX, pageY, locationX, locationY } = event.nativeEvent;
      const touchX = locationX ?? trayTileSize / 2;
      const touchY = locationY ?? trayTileSize / 2;
      // Anchor on the real touch point instead of a cached layout, so the tile
      // lifts from exactly where the child pressed it.
      tileOriginRef.current = {
        x: pageX - touchX,
        y: pageY - touchY,
        width: trayTileSize,
        height: trayTileSize,
      };
      dragOffsetRef.current = { x: 0, y: 0 };
      startPointerRef.current = { x: pageX, y: pageY };
      pan.setValue({ x: 0, y: 0 });
      dragValueRef.current = value;
      setDragOrigin(tileOriginRef.current);
      setDragging(value);
      setScrollEnabled(false);

      // Refresh the board frame, then bring the matching slot into view for the
      // letter boards.
      measureBoardFrame();
      scrollToTarget(value);

      if (mode === 'numbers') say(nurseryNumberWord(value));

      wiggle.stopAnimation();
      wiggle.setValue(0);
    },
    [measureBoardFrame, mode, pan, say, scrollToTarget, solved, traceUnlocked, trayTileSize, wiggle],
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
        setDragOrigin(null);
        setScrollEnabled(true);
        pan.setValue({ x: 0, y: 0 });
        return;
      }

      const point = {
        x: origin.x + origin.width / 2 + dragOffsetRef.current.x,
        y: origin.y + origin.height / 2 + dragOffsetRef.current.y,
      };
      // Convert each slot's in-content layout to live window coordinates using
      // the board frame and the scroll offset right now (not when it mounted).
      const frame = targetFrameRef.current;
      const scrollTop = scrollOffsetRef.current;
      const layouts: TargetLayout[] = [];
      for (const targetValue of targets) {
        const offset = targetOffsetsRef.current[targetValue];
        if (!offset) continue;
        layouts.push({
          value: targetValue,
          x: frame.x + TARGET_CONTENT_PADDING + offset.x,
          y: frame.y + offset.y - scrollTop,
          width: offset.width,
          height: offset.height,
        });
      }
      const targetValue = findNearestTarget(point, layouts, SNAP_DISTANCE);

      if (targetValue && isNurseryMatch(value, targetValue) && !solved.has(targetValue)) {
        const target = layouts.find((entry) => entry.value === targetValue);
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
            setDragOrigin(null);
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
        setDragOrigin(null);
        setScrollEnabled(true);
      });
    },
    [pan, playPop, playCheer, playableTargets.length, solved, targets, wiggle],
  );

  const cancelDrag = useCallback(
    (value: string) => {
      if (dragValueRef.current !== value) return;
      wiggle.stopAnimation();
      wiggle.setValue(0);
      dragValueRef.current = null;
      setDragging(null);
      setDragOrigin(null);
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
    setDragOrigin(null);
    pan.setValue({ x: 0, y: 0 });
    wiggle.setValue(0);
    scrollOffsetRef.current = 0;
    targetScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [pan, targets, wiggle]);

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
    <View
      ref={wrapRef}
      style={styles.wrap}
      onLayout={() => {
        wrapRef.current?.measureInWindow((x: number, y: number) => {
          setWrapOrigin({ x, y });
        });
      }}
    >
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
        ref={targetScrollRef}
        style={styles.targetScroll}
        contentContainerStyle={styles.targetContent}
        scrollEnabled={scrollEnabled}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onLayout={measureBoardFrame}
        onScroll={(event) => {
          scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
        }}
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
                onLayout={(event) => {
                  // Position inside the grid, used for both hit-testing and
                  // scrolling the slot into view.
                  const { x, y, width: slotWidth, height: slotHeight } = event.nativeEvent.layout;
                  targetOffsetsRef.current[value] = {
                    x,
                    y,
                    width: slotWidth,
                    height: slotHeight,
                  };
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
        <View style={[styles.trayGrid, { gap: trayGap }]}>
          {tray.map((value) => {
            if (solved.has(value)) return null;
            // Paid tiles only enter the tray once Nursery is unlocked.
            if (!traceUnlocked && !isFreeNurseryTarget(value)) return null;
            const active = dragging === value;
            return (
              <View
                key={`tile-${value}`}
                style={[
                  styles.tile,
                  {
                    width: trayTileSize,
                    height: trayTileSize,
                    borderRadius: Math.round(trayTileSize * 0.3),
                  },
                  active && styles.tileGhost,
                ]}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(event) => beginDrag(value, event)}
                onResponderMove={(event) => moveDrag(value, event)}
                onResponderRelease={() => finishDrag(value)}
                onResponderTerminate={() => cancelDrag(value)}
              >
                <View style={styles.tileInner}>
                  <Text style={[styles.tileText, { fontSize: Math.round(trayTileSize * 0.38) }]}>
                    {value}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
        {tileCount === 0 && !celebrating ? (
          <Text style={styles.allDoneHint}>All matched!</Text>
        ) : null}
      </View>

      {dragging && dragOrigin ? (
        // Follows the finger above the board and is never clipped by the tray.
        <Animated.View
          pointerEvents="none"
          style={[
            styles.dragLayer,
            {
              left: dragOrigin.x - wrapOrigin.x,
              top: dragOrigin.y - wrapOrigin.y,
              width: dragOrigin.width,
              height: dragOrigin.height,
              transform: [{ translateX: pan.x }, { translateY: pan.y }],
            },
          ]}
        >
          <Animated.View
            style={[
              styles.tile,
              styles.tileLifted,
              {
                width: dragOrigin.width,
                height: dragOrigin.height,
                borderRadius: Math.round(dragOrigin.width * 0.3),
                transform: [{ scale: wiggleScale }, { rotate: wiggleRotate }],
              },
            ]}
          >
            <Animated.View style={styles.tileInner}>
              <Text style={[styles.tileText, { fontSize: Math.round(dragOrigin.width * 0.38) }]}>
                {dragging}
              </Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      ) : null}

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
    justifyContent: 'center',
    minHeight: 34,
  },
  dragLayer: {
    position: 'absolute',
    zIndex: 30,
    elevation: 30,
  },
  tileGhost: {
    opacity: 0.25,
  },
  tileLifted: {
    flex: 1,
  },
  tile: {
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