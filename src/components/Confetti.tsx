import { StyleSheet, Text, View } from 'react-native';

type ConfettiProps = {
  count?: number;
  colors?: string[];
};

const PIECES = ['🎉', '✨', '🎊', '⭐', '✨', '🎉'];

/**
 * Static celebration row shown on the results screen.
 * Intentionally animation-free and dependency-free (no Skia / no native code).
 */
export function Confetti({ count = 50 }: ConfettiProps) {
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
