import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { TracingCanvas } from '@/components/TracingCanvas';
import { PageWrap, ProgressBar, Screen, TopBar } from '@/components/ui';
import { nurseryGif } from '@/data/nurseryGif';
import { TRACE_GROUPS } from '@/data/tracing';
import { useTraceSounds } from '@/lib/sfx';
import { TRACING_PROGRESS_KEY } from '@/lib/storageKeys';
import { colors, shadow } from '@/theme';

const DEFAULT_HINT = 'Start at the green dot, then follow the arrow.';

/**
 * Tracing and handwriting practice for children below Class 1.
 *
 * A child picks capital letters, small letters or numbers 1–20, then traces
 * each dotted stroke on the canvas. Every finished stroke is remembered on this
 * device so the letter rail shows how far they have got.
 */
export default function TracingScreen() {
  const { width, height } = useWindowDimensions();
  const { stroke: playStroke, cheer: playCheer } = useTraceSounds();

  const [groupIndex, setGroupIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [resetKey, setResetKey] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [traced, setTraced] = useState<Record<string, boolean>>({});

  const group = TRACE_GROUPS[groupIndex];
  const item = group.items[charIndex];
  const totalStrokes = item.strokes.length;

  useEffect(() => {
    let alive = true;

    AsyncStorage.getItem(TRACING_PROGRESS_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === 'object') {
          // Merge, so a character finished while the file was loading is kept.
          setTraced((previous) => ({ ...parsed, ...previous }));
        }
      })
      .catch(() => {
        // Fresh progress is fine if the saved one cannot be read.
      });

    return () => {
      alive = false;
    };
  }, []);

  const rememberTraced = useCallback((id: string) => {
    setTraced((previous) => {
      if (previous[id]) return previous;
      const next = { ...previous, [id]: true };
      AsyncStorage.setItem(TRACING_PROGRESS_KEY, JSON.stringify(next)).catch(() => {
        // The tick still shows for this session.
      });
      return next;
    });
  }, []);

  const resetCanvas = useCallback((note: string | null = DEFAULT_HINT) => {
    setCompleted(0);
    setResetKey((value) => value + 1);
    setCelebrating(false);
    setHint(note);
  }, []);

  const selectGroup = (index: number) => {
    if (index === groupIndex) return;
    setGroupIndex(index);
    setCharIndex(0);
    resetCanvas();
  };

  const selectCharacter = (index: number) => {
    if (index === charIndex) {
      resetCanvas();
      return;
    }
    setCharIndex(index);
    resetCanvas();
  };

  const goTo = (direction: 1 | -1) => {
    setCharIndex((current) => {
      const next = (current + direction + group.items.length) % group.items.length;
      return next;
    });
    resetCanvas();
  };

  const handleStrokeComplete = (index: number) => {
    playStroke();
    const finished = index + 1;
    setCompleted(finished);

    if (finished >= totalStrokes) {
      setCelebrating(true);
      setHint(null);
      playCheer();
      rememberTraced(item.id);
      return;
    }

    setHint(`Stroke ${index + 1} done! Now trace dot ${index + 2}.`);
  };

  const instruction = celebrating
    ? `You wrote ${item.label} all by yourself.`
    : (hint ??
      (completed === 0
        ? DEFAULT_HINT
        : `Stroke ${completed + 1} of ${totalStrokes}. Keep going!`));

  const tracedInGroup = useMemo(
    () => group.items.filter((entry) => traced[entry.id]).length,
    [group, traced],
  );

  // Leave room for the header, milestone banner, character card, rail and
  // buttons above and below, so the canvas never pushes the controls off a
  // short phone screen.
  const compact = height < 700;
  const bannerHeight = 72;
  const canvasSize = Math.max(
    150,
    Math.min(width - 52, 440, height - (compact ? 400 : 470) - (bannerHeight + 12)),
  );

  return (
    <Screen>
      <TopBar title="Trace & write" subtitle="Nursery · letters and numbers" accent="#7048E8" />

      <View style={styles.body}>
        <PageWrap>
          <View style={styles.milestones}>
            <Image source={nurseryGif} style={styles.milestonesGif} resizeMode="cover" />
            <View style={styles.milestonesText}>
              <Text style={styles.milestonesKicker}>NURSERY · FIRST STEPS</Text>
              <Text style={styles.milestonesTitle}>Cradle, walk, write</Text>
              <Text style={styles.milestonesSub} numberOfLines={2}>
                Baby wakes up, walks, then writes letters and numbers.
              </Text>
            </View>
          </View>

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
            <View style={[styles.tracedPill, { backgroundColor: group.soft }]}>
              <Text style={[styles.tracedText, { color: group.accent }]}>
                ⭐ {tracedInGroup}/{group.items.length}
              </Text>
            </View>
          </View>

          <View style={[styles.characterCard, { borderColor: group.accent }]}>
            <View style={[styles.characterBubble, { backgroundColor: group.soft }]}>
              <Text style={[styles.character, { color: group.accent }]} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
            <View style={styles.characterText}>
              <Text style={styles.characterTitle}>
                {item.caption}
              </Text>
              <Text style={styles.characterSub} numberOfLines={2}>
                {instruction}
              </Text>
              <View style={styles.strokeRow}>
                <Text style={styles.strokeLabel}>
                  Stroke {Math.min(completed + 1, totalStrokes)} of {totalStrokes}
                </Text>
                <View style={styles.strokeBar}>
                  <ProgressBar value={completed / totalStrokes} color={group.accent} height={8} />
                </View>
              </View>
            </View>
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
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry.caption}${done ? ', finished' : ''}`}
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
                    ]}
                  >
                    {entry.label}
                  </Text>
                  {done ? <Text style={styles.chipTick}>✓</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={[styles.canvasWrap, { width: canvasSize, height: canvasSize }]}>
            <TracingCanvas
              key={`${item.id}-${completed}-${resetKey}`}
              item={item}
              completed={completed}
              accent={group.accent}
              onStrokeComplete={handleStrokeComplete}
              onHint={setHint}
            />

            {celebrating ? (
              <View style={styles.success}>
                {canvasSize > 240 ? <Confetti count={40} /> : null}
                {canvasSize > 200 ? <Text style={styles.successEmoji}>🎉</Text> : null}
                <Text style={styles.successTitle}>Great job!</Text>
                <Text style={styles.successText} numberOfLines={2}>
                  {item.group === 'numbers'
                    ? `You wrote number ${item.label}.`
                    : `You wrote the letter "${item.label}".`}
                </Text>
                <View style={styles.successRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Trace ${item.caption} again`}
                    onPress={() => resetCanvas("Let's trace it again!")}
                    style={({ pressed }) => [
                      styles.successButton,
                      styles.successButtonGhost,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.successGhostText}>Try again</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Next character"
                    onPress={() => goTo(1)}
                    style={({ pressed }) => [
                      styles.successButton,
                      { backgroundColor: group.accent },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.successButtonText}>Next →</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>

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
              accessibilityLabel="Clear the canvas and start again"
              onPress={() => resetCanvas('Canvas cleared. Start at dot 1.')}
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

          {compact ? null : (
            <Text style={styles.footer}>
              Lift your finger after each stroke. Grown-ups: tracing works best with a stylus or
              a gentle finger.
            </Text>
          )}
        </PageWrap>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  milestones: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F3EEFF',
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
    color: '#7048E8',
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
  tracedText: {
    fontSize: 12,
    fontWeight: '900',
  },
  characterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1,
    padding: 12,
    ...shadow,
  },
  characterBubble: {
    width: 74,
    height: 74,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  character: {
    fontSize: 60,
    fontWeight: '900',
    lineHeight: 72,
  },
  characterText: {
    flex: 1,
  },
  characterTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  characterSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
  },
  strokeRow: {
    marginTop: 8,
  },
  strokeLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.muted,
    marginBottom: 4,
  },
  strokeBar: {
    width: '100%',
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
  canvasWrap: {
    alignSelf: 'center',
    position: 'relative',
  },
  success: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 251, 243, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  successEmoji: {
    fontSize: 26,
    marginBottom: 2,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
  },
  successText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
    marginBottom: 12,
    textAlign: 'center',
  },
  successRow: {
    flexDirection: 'row',
    gap: 8,
  },
  successButton: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  successButtonGhost: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  successButtonText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  successGhostText: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.ink,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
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
  footer: {
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 10,
    paddingHorizontal: 8,
  },
});
