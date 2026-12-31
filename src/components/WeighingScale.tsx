import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CompareGlyph } from '@/components/CompareGlyph';
import {
  compareItemCaption,
  type CompareItem,
  type ComparePair,
  type CompareSideKey,
} from '@/data/compareScale';
import { colors, shadow } from '@/theme';

type ScaleProps = {
  pair: ComparePair;
  /** Which side should sit lower: the bigger side, or 'even' for a level scale. */
  tilt: 'left' | 'right' | 'even';
  /** True only for "tap the bigger side" questions before an answer is given. */
  interactive?: boolean;
  picked?: CompareSideKey | null;
  revealed?: boolean;
  onPickSide?: (side: CompareSideKey) => void;
  accent: string;
  soft: string;
};

/**
 * Icon size for a pan item. Count rounds pass the larger count of both sides
 * so equal items look the same size on both pans; only the count changes.
 */
function glyphSize(item: CompareItem, sharedCount?: number): number {
  if (item.count <= 1) return item.size === 'big' ? 62 : 40;
  const count = sharedCount ?? item.count;
  const base = count <= 2 ? 34 : count <= 4 ? 26 : 20;
  return item.size === 'big' ? Math.round(base * 1.15) : base;
}

function sideName(side: CompareSideKey): string {
  return side === 'left' ? 'Side A' : 'Side B';
}

/**
 * Two-sided weighing scale. The beam stays level while the child thinks, then
 * tilts gently to show the bigger side after an answer is given. Equal pairs
 * stay level.
 */
export function WeighingScale({
  pair,
  tilt,
  interactive = false,
  picked = null,
  revealed = false,
  onPickSide,
  accent,
  soft,
}: ScaleProps) {
  const [tiltValue] = useState(() => new Animated.Value(0));
  const target = tilt === 'left' ? 1 : tilt === 'right' ? -1 : 0;

  useEffect(() => {
    Animated.spring(tiltValue, {
      toValue: target,
      useNativeDriver: Platform.OS !== 'web',
      friction: 6,
      tension: 40,
    }).start();
  }, [target, tiltValue]);

  const rotate = tiltValue.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['7deg', '0deg', '-7deg'],
  });
  const leftY = tiltValue.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [-10, 0, 10],
  });
  const rightY = tiltValue.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [10, 0, -10],
  });

  const panStyle = (side: CompareSideKey) => {
    if (revealed) {
      if (pair.heavier === side) {
        return { backgroundColor: colors.goodSoft, borderColor: colors.good };
      }
      if (interactive && picked === side) {
        return { backgroundColor: colors.badSoft, borderColor: colors.bad };
      }
      if (pair.heavier === 'even') {
        return { backgroundColor: colors.card, borderColor: colors.line };
      }
      return { backgroundColor: colors.card, borderColor: colors.line, opacity: 0.55 };
    }
    if (interactive && picked === side) {
      return { backgroundColor: soft, borderColor: accent };
    }
    return { backgroundColor: colors.card, borderColor: colors.line };
  };

  const renderPan = (side: CompareSideKey) => {
    const item = side === 'left' ? pair.left : pair.right;
    const isHeavier = revealed && pair.heavier === side;
    const isWrongPick = revealed && interactive && picked === side && pair.heavier !== side;
    const itemCount = Math.max(1, item.count);
    const sharedCount =
      pair.left.label === pair.right.label
        ? Math.max(pair.left.count, pair.right.count)
        : undefined;

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${sideName(side)}, ${compareItemCaption(item)}, ${item.size}`}
        disabled={!interactive || revealed}
        onPress={() => onPickSide?.(side)}
        style={({ pressed }) => [
          styles.panCard,
          panStyle(side),
          pressed && interactive && !revealed && styles.pressed,
        ]}
      >
        <Text style={styles.sideTag}>{sideName(side)}</Text>
        <View style={styles.itemsRow}>
          {Array.from({ length: itemCount }, (_, index) => (
            <CompareGlyph
              key={`${side}-${index}`}
              kind={item.glyph}
              size={glyphSize(item, sharedCount)}
            />
          ))}
        </View>
        <Text style={styles.panCaption} numberOfLines={1}>
          {compareItemCaption(item)}
        </Text>
        {isHeavier ? <Text style={styles.tickGood}>✓</Text> : null}
        {isWrongPick ? <Text style={styles.tickBad}>✗</Text> : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.scaleWrap}>
      <View pointerEvents="none" style={styles.postWrap}>
        <View style={styles.post} />
        <View style={styles.base} />
      </View>

      <Animated.View
        pointerEvents="none"
        style={[styles.beam, { transform: [{ rotate }] }]}
      />

      <View pointerEvents="none" style={styles.pivotWrap}>
        <View style={styles.pivot} />
      </View>

      <View style={styles.panRow}>
        <Animated.View style={[styles.panColumn, { transform: [{ translateY: leftY }] }]}>
          <View style={styles.string} />
          {renderPan('left')}
        </Animated.View>
        <Animated.View style={[styles.panColumn, { transform: [{ translateY: rightY }] }]}>
          <View style={styles.string} />
          {renderPan('right')}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scaleWrap: {
    height: 224,
    marginTop: 12,
    marginBottom: 6,
  },
  postWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 17,
    bottom: 2,
    alignItems: 'center',
  },
  post: {
    flex: 1,
    width: 12,
    borderRadius: 6,
    backgroundColor: colors.clay,
  },
  base: {
    width: 112,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.clay,
    marginTop: 2,
  },
  beam: {
    position: 'absolute',
    top: 12,
    left: 10,
    right: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.clay,
  },
  pivotWrap: {
    position: 'absolute',
    top: 9,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pivot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.gold,
    borderWidth: 2,
    borderColor: colors.clay,
  },
  panRow: {
    position: 'absolute',
    top: 22,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  panColumn: {
    flex: 1,
    alignItems: 'stretch',
  },
  string: {
    alignSelf: 'center',
    width: 2,
    height: 14,
    backgroundColor: colors.clay,
    opacity: 0.55,
  },
  panCard: {
    minHeight: 118,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    ...shadow,
  },
  sideTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  itemsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 4,
    minHeight: 66,
    maxWidth: '100%',
    marginTop: 2,
  },
  panCaption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 2,
  },
  tickGood: {
    position: 'absolute',
    top: 4,
    right: 8,
    fontSize: 12,
    fontWeight: '900',
    color: colors.good,
  },
  tickBad: {
    position: 'absolute',
    top: 4,
    right: 8,
    fontSize: 12,
    fontWeight: '900',
    color: colors.bad,
  },
  pressed: {
    opacity: 0.75,
  },
});
