import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout } from '@/theme';

/**
 * Faint symbols printed behind every screen, so the app looks like a workbook
 * instead of a plain sheet: sums on one line, digits on the next, letters and a
 * couple of game names further down. Decorative only — never tappable and
 * hidden from screen readers.
 */
const backdropRows = [
  ['+', '−', '×', '÷', '=', '+'],
  ['1', '2', '3', '4', '5', '6'],
  ['A', 'B', 'C', 'D', 'E'],
  ['÷', '7', '×', '8', '−', '9'],
  ['match'],
  ['0', '=', '+', '−', '×'],
  ['B', 'D', 'A', 'C', 'E'],
  ['following'],
  ['×', '÷', '2', '4', '6', '8'],
  ['F', 'G', 'H', 'A', 'B'],
  ['+', '−', '×', '÷', '='],
  ['match', 'the', 'pair'],
  ['3', '5', '7', '9', '0'],
];

function Backdrop() {
  return (
    <View
      pointerEvents="none"
      style={styles.backdrop}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {backdropRows.map((row, rowIndex) => (
        <View
          key={`row-${rowIndex}`}
          style={[styles.backdropRow, rowIndex % 2 === 1 && styles.backdropRowShift]}
        >
          {row.map((symbol, index) => (
            <Text
              key={`${rowIndex}-${index}`}
              style={[
                styles.backdropSymbol,
                symbol.length > 1 && styles.backdropWord,
                (rowIndex + index) % 3 === 0 && styles.backdropTilt,
              ]}
            >
              {symbol}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

export function Screen({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.screen, style]}>
      <Backdrop />
      {children}
    </SafeAreaView>
  );
}

export function TopBar({
  title,
  subtitle,
  accent = colors.ink,
  right,
}: {
  title: string;
  subtitle?: string;
  accent?: string;
  right?: ReactNode;
}) {
  const router = useRouter();

  return (
    <View style={styles.topBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
        style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
      >
        <Text style={styles.backText}>←</Text>
      </Pressable>
      <View style={styles.topBarTitles}>
        <Text style={[styles.topBarTitle, { color: accent }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.topBarSubtitle}>{subtitle}</Text> : null}
      </View>
      {right ?? <View style={styles.backButtonGhost} />}
    </View>
  );
}

export function StarRow({ stars, size = 18 }: { stars: number; size?: number }) {
  return (
    <View style={styles.starRow}>
      {[1, 2, 3].map((index) => (
        <Text
          key={index}
          style={[
            styles.star,
            { fontSize: size },
            index > stars && styles.starEmpty,
          ]}
        >
          ⭐
        </Text>
      ))}
    </View>
  );
}

export function ProgressBar({
  value,
  color,
  height = 10,
}: {
  value: number;
  color: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }]}>
      <View
        style={{
          width: `${clamped * 100}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function Chip({ children, background }: { children: ReactNode; background: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: background }]}>
      <Text style={styles.chipText}>{children}</Text>
    </View>
  );
}

export const Page = Screen;

export function PageWrap({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[pageStyles.wrap, style]}>{children}</View>;
}

export const pageStyles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: 18,
  },
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
    justifyContent: 'space-around',
    paddingVertical: 12,
  },
  backdropRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  backdropRowShift: {
    paddingLeft: 26,
  },
  backdropSymbol: {
    fontSize: 40,
    fontWeight: '900',
    color: colors.ink,
    opacity: 0.16,
  },
  backdropWord: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 3,
    opacity: 0.18,
  },
  backdropTilt: {
    transform: [{ rotate: '-12deg' }],
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  backButtonGhost: {
    width: 44,
    height: 44,
  },
  backText: {
    fontSize: 24,
    lineHeight: 28,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.6,
  },
  topBarTitles: {
    flex: 1,
  },
  topBarTitle: {
    fontSize: 21,
    fontWeight: '800',
  },
  topBarSubtitle: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  starRow: {
    flexDirection: 'row',
    gap: 2,
  },
  star: {
    lineHeight: undefined,
  },
  starEmpty: {
    opacity: 0.22,
  },
  track: {
    width: '100%',
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
});
