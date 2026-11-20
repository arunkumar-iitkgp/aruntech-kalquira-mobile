import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { starsForMistakes } from '@/lib/questions';
import { shuffleList } from '@/lib/random';
import { colors, shadow } from '@/theme';
import { Confetti } from '@/components/Confetti';
import { PageWrap, Screen, StarRow, TopBar } from './ui';

export type MatchingBoardItem = {
  id: string;
  left: string;
  right: string;
  leftLabel: string;
  rightLabel: string;
};

type MatchingGameProps = {
  title: string;
  subtitle: string;
  accent: string;
  soft: string;
  instruction: string;
  leftTitle: string;
  rightTitle: string;
  items: MatchingBoardItem[];
  resultEmoji: string;
  resultTitle?: string;
  leftVariant?: 'text' | 'picture';
  rightVariant?: 'text' | 'letter';
  onRecord: (stars: number, percent: number, mistakes: number) => void;
  onRestart: () => void;
  onBack: () => void;
  celebrate?: boolean;
};

export function MatchingGame({
  title,
  subtitle,
  accent,
  soft,
  instruction,
  leftTitle,
  rightTitle,
  items,
  resultEmoji,
  resultTitle = 'All matched!',
  leftVariant = 'text',
  rightVariant = 'text',
  onRecord,
  onRestart,
  onBack,
  celebrate,
}: MatchingGameProps) {
  const [rightOrder] = useState<string[]>(() => shuffleList(items.map((item) => item.id)));
  const [solved, setSolved] = useState<string[]>([]);
  const [pickedLeft, setPickedLeft] = useState<string | null>(null);
  const [pickedRight, setPickedRight] = useState<string | null>(null);
  const [wrongPair, setWrongPair] = useState<[string, string] | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [finished, setFinished] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const pick = (side: 'left' | 'right', id: string) => {
    if (finished || solved.includes(id)) return;

    const nextLeft = side === 'left' ? id : pickedLeft;
    const nextRight = side === 'right' ? id : pickedRight;

    if (side === 'left') setPickedLeft(id);
    else setPickedRight(id);

    if (!nextLeft || !nextRight) return;

    setPickedLeft(null);
    setPickedRight(null);

    if (nextLeft === nextRight) {
      const nextSolved = [...solved, nextLeft];
      setSolved(nextSolved);
      if (nextSolved.length === items.length) {
        onRecord(
          starsForMistakes(mistakes),
          items.length / (items.length + mistakes),
          mistakes,
        );
        setFinished(true);
      }
      return;
    }

    setMistakes((value) => value + 1);
    setWrongPair([nextLeft, nextRight]);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setWrongPair(null), 600);
  };

  const isWrong = (id: string) => wrongPair?.includes(id) ?? false;
  const isPicked = (side: 'left' | 'right', id: string) =>
    side === 'left' ? pickedLeft === id : pickedRight === id;

  const rightItems = rightOrder
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is MatchingBoardItem => Boolean(item));
  const stars = starsForMistakes(mistakes);

  const itemStyle = (id: string, side: 'left' | 'right') => {
    if (solved.includes(id)) {
      return { backgroundColor: colors.goodSoft, borderColor: colors.good };
    }
    if (isWrong(id)) {
      return { backgroundColor: colors.badSoft, borderColor: colors.bad };
    }
    if (isPicked(side, id)) {
      return { backgroundColor: soft, borderColor: accent };
    }
    return { backgroundColor: colors.card, borderColor: colors.line };
  };

  return (
    <Screen>
      <TopBar
        title={title}
        subtitle={subtitle}
        accent={accent}
        right={
          <View style={styles.mistakeChip}>
            <Text style={styles.mistakeText}>✕ {mistakes}</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          {finished ? (
            <View style={styles.resultCard}>
              <Text style={styles.resultEmoji}>{resultEmoji}</Text>
              <Text style={styles.resultTitle}>{resultTitle}</Text>
              <StarRow stars={stars} size={38} />
              <Text style={styles.resultScore}>
                {mistakes === 0
                  ? 'Perfect! No mistakes!'
                  : `${mistakes} wrong ${mistakes === 1 ? 'pick' : 'picks'}`}
              </Text>
              {celebrate && (
                <Confetti
                  count={50}
                  colors={['#FF6B6B', colors.gold, colors.good, colors.clay, colors.primary]}
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Play again"
                onPress={onRestart}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: accent },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>Play again 🔁</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to activities"
                onPress={onBack}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Back to activities</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={[styles.banner, { backgroundColor: soft }]}>
                <Text style={styles.bannerEmoji}>🔗</Text>
                <Text style={styles.bannerText}>{instruction}</Text>
              </View>

              <View style={styles.board}>
                <View style={styles.column}>
                  <Text style={styles.columnTitle}>{leftTitle}</Text>
                  {items.map((item) => (
                    <Pressable
                      key={`left-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={item.leftLabel}
                      onPress={() => pick('left', item.id)}
                      disabled={solved.includes(item.id)}
                      style={({ pressed }) => [
                        styles.item,
                        itemStyle(item.id, 'left'),
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.itemText,
                          leftVariant === 'picture' && styles.pictureText,
                        ]}
                      >
                        {item.left}
                      </Text>
                      {solved.includes(item.id) ? <Text style={styles.tick}>✓</Text> : null}
                    </Pressable>
                  ))}
                </View>

                <View style={styles.column}>
                  <Text style={styles.columnTitle}>{rightTitle}</Text>
                  {rightItems.map((item) => (
                    <Pressable
                      key={`right-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={item.rightLabel}
                      onPress={() => pick('right', item.id)}
                      disabled={solved.includes(item.id)}
                      style={({ pressed }) => [
                        styles.item,
                        itemStyle(item.id, 'right'),
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.itemText,
                          rightVariant === 'letter' && styles.letterText,
                        ]}
                      >
                        {item.right}
                      </Text>
                      {solved.includes(item.id) ? <Text style={styles.tick}>✓</Text> : null}
                    </Pressable>
                  ))}
                </View>
              </View>

              <Text style={styles.tip}>
                {solved.length} of {items.length} matched
              </Text>
            </>
          )}
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 30,
    paddingTop: 4,
  },
  mistakeChip: {
    backgroundColor: colors.badSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  mistakeText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.bad,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    padding: 14,
    marginBottom: 16,
  },
  bannerEmoji: {
    fontSize: 28,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
    opacity: 0.8,
  },
  board: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    flex: 1,
    gap: 10,
  },
  columnTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  item: {
    minHeight: 58,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    ...shadow,
  },
  itemText: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  pictureText: {
    fontSize: 34,
    lineHeight: 42,
  },
  letterText: {
    fontSize: 26,
    fontWeight: '900',
  },
  tick: {
    position: 'absolute',
    top: 4,
    right: 8,
    fontSize: 11,
    fontWeight: '900',
    color: colors.good,
  },
  tip: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.muted,
    marginTop: 16,
  },
  pressed: {
    opacity: 0.7,
  },
  resultCard: {
    backgroundColor: colors.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 26,
    alignItems: 'center',
    marginTop: 20,
    ...shadow,
  },
  resultEmoji: {
    fontSize: 62,
  },
  resultTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 4,
    marginBottom: 10,
    textAlign: 'center',
  },
  resultScore: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 12,
    marginBottom: 22,
  },
  primaryButton: {
    width: '100%',
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryButton: {
    width: '100%',
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
});
