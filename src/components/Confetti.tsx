import { useEffect, useMemo, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';

type ConfettiProps = {
  count?: number;
  colors?: string[];
  /** Pieces fall across the parent while it is on screen. */
  animated?: boolean;
};

const PIECES = ['🎉', '✨', '🎊', '⭐', '✨', '🎉'];
const FALLING = ['🎉', '✨', '🎊', '⭐', '🎈', '💫', '✨', '🎉'];

/**
 * Celebration confetti.
 *
 * The default is a static row of emoji, as used on the results screens. With
 * `animated` the pieces fall and spin for as long as the parent stays mounted,
 * which is what the tracing practice sheet uses when a child finishes three
 * repetitions. Animation only — no Skia, no extra native code.
 */
export function Confetti({ count = 50, animated = false }: ConfettiProps) {
  if (animated) return <FallingConfetti count={count} />;

  const shown = Math.min(Math.max(Math.round(count / 10), 3), PIECES.length);

  return (
    <View style={styles.row} accessible={false}>
      {PIECES.slice(0, shown).map((piece, index) => (
        <Text key={`${piece}-${index}`} style={styles.piece}>
          {piece}
        </Text>
      ))}
    </View>
  );
}

function FallingConfetti({ count }: { count: number }) {
  const pieces = useMemo(() => {
    const total = Math.min(30, Math.max(8, Math.round(count)));
    return Array.from({ length: total }, (_, index) => ({
      id: index,
      emoji: FALLING[index % FALLING.length],
      left: (index * 100) / total + ((index * 37) % 9),
      delay: (index % 7) * 160,
      duration: 2200 + ((index * 271) % 900),
      size: 16 + ((index * 13) % 12),
      spin: index % 2 === 0 ? 1 : -1,
      tilt: ((index * 29) % 40) - 20,
    }));
  }, [count]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece) => (
        <FallingPiece key={piece.id} piece={piece} />
      ))}
    </View>
  );
}

function FallingPiece({
  piece,
}: {
  piece: {
    emoji: string;
    left: number;
    delay: number;
    duration: number;
    size: number;
    spin: number;
    tilt: number;
  };
}) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay(piece.delay),
        Animated.timing(progress, {
          toValue: 1,
          duration: piece.duration,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [piece.delay, piece.duration, progress]);

  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: -32,
        left: `${piece.left}%`,
        opacity: progress.interpolate({
          inputRange: [0, 0.08, 0.82, 1],
          outputRange: [0, 1, 1, 0],
        }),
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 620],
            }),
          },
          {
            translateX: progress.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0, piece.tilt, 0],
            }),
          },
          {
            rotate: progress.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', `${piece.spin * 320}deg`],
            }),
          },
        ],
      }}
    >
      <Text style={{ fontSize: piece.size }}>{piece.emoji}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 18,
  },
  piece: {
    fontSize: 26,
  },
});
