import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Confetti } from '@/components/Confetti';
import { HindiPicture } from '@/components/HindiPicture';
import { PageWrap, ProgressBar, StarRow } from '@/components/ui';
import {
  HINDI_PICTURE_QUESTION_COUNT,
  buildHindiPictureMatch,
  buildHindiPictureQuestions,
  type HindiPictureEntry,
  type HindiPictureQuestion,
} from '@/data/hindiPictures';
import { starsForMistakes, starsForScore } from '@/lib/questions';
import { shuffleList } from '@/lib/random';
import { colors, shadow, type Grade } from '@/theme';

type GameProps = {
  grade: Grade;
  accent: string;
  soft: string;
  /** Called once when a round ends, with stars (0–3) and accuracy (0–1). */
  onRecord: (stars: number, percent: number) => void;
  onBack: () => void;
};

/** Matching score only counts right answers: full marks when there are no wrong taps. */
function matchAccuracy(items: number, mistakes: number): number {
  return items + mistakes > 0 ? items / (items + mistakes) : 0;
}

/* -------------------------------------------------------------------------- */
/*                          Picture-to-letter matching                        */
/* -------------------------------------------------------------------------- */

type Board = { items: HindiPictureEntry[]; rightOrder: string[] };

function makeBoard(grade: Grade): Board {
  const items = buildHindiPictureMatch(grade);
  return { items, rightOrder: shuffleList(items.map((item) => item.id)) };
}

export function HindiPictureMatch({ grade, accent, soft, onRecord, onBack }: GameProps) {
  const [board, setBoard] = useState<Board>(() => makeBoard(grade));
  const [solved, setSolved] = useState<string[]>([]);
  const [pickedPicture, setPickedPicture] = useState<string | null>(null);
  const [pickedLetter, setPickedLetter] = useState<string | null>(null);
  const [wrongPair, setWrongPair] = useState<[string, string] | null>(null);
  const [lastSolved, setLastSolved] = useState<HindiPictureEntry | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [finished, setFinished] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items = board.items;

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const restart = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setBoard(makeBoard(grade));
    setSolved([]);
    setPickedPicture(null);
    setPickedLetter(null);
    setWrongPair(null);
    setLastSolved(null);
    setMistakes(0);
    setFinished(false);
  };

  const select = (side: 'picture' | 'letter', id: string) => {
    if (finished || solved.includes(id)) return;

    const nextPicture = side === 'picture' ? id : pickedPicture;
    const nextLetter = side === 'letter' ? id : pickedLetter;

    if (side === 'picture') setPickedPicture(id);
    else setPickedLetter(id);

    if (!nextPicture || !nextLetter) return;

    setPickedPicture(null);
    setPickedLetter(null);

    if (nextPicture === nextLetter) {
      const entry = items.find((item) => item.id === nextPicture) ?? null;
      const nextSolved = [...solved, nextPicture];
      setSolved(nextSolved);
      setLastSolved(entry);
      setWrongPair(null);
      if (nextSolved.length === items.length) {
        const nextMistakes = mistakes;
        setFinished(true);
        onRecord(starsForMistakes(nextMistakes), matchAccuracy(items.length, nextMistakes));
      }
      return;
    }

    setMistakes((value) => value + 1);
    setLastSolved(null);
    setWrongPair([nextPicture, nextLetter]);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setWrongPair(null), 600);
  };

  const isWrong = (id: string) => wrongPair?.includes(id) ?? false;
  const isPicked = (side: 'picture' | 'letter', id: string) =>
    side === 'picture' ? pickedPicture === id : pickedLetter === id;

  const itemStyle = (id: string, side: 'picture' | 'letter') => {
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

  const rightItems = board.rightOrder
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is HindiPictureEntry => Boolean(item));

  const stars = starsForMistakes(mistakes);
  const perfect = items.length > 0 && mistakes === 0;

  if (finished) {
    return (
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.resultCard}>
            <Text style={styles.resultEmoji}>{stars === 3 ? '🏆' : stars === 2 ? '🎉' : '🌱'}</Text>
            <Text style={styles.resultTitle}>All matched!</Text>
            <StarRow stars={stars} size={38} />
            <Text style={styles.resultScore}>
              {items.length} of {items.length} pictures matched
            </Text>
            <Text style={styles.resultMessage}>
              {perfect
                ? 'Perfect! No wrong picks. शाबाश! 🌟'
                : `${mistakes} wrong ${mistakes === 1 ? 'pick' : 'picks'}. Try again for full stars!`}
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Try again with a new set"
              onPress={restart}
              style={({ pressed }) => [
                styles.primary,
                { backgroundColor: accent },
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>Try Again 🔁</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to activities"
              onPress={onBack}
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Back to activities</Text>
            </Pressable>
          </View>
        </PageWrap>
        {stars === 3 ? (
          <View pointerEvents="none" style={styles.confetti}>
            <Confetti animated count={40} />
          </View>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <PageWrap>
        <View style={[styles.banner, { backgroundColor: soft }]}>
          <Text style={styles.bannerEmoji}>🖼️</Text>
          <Text style={styles.bannerText}>
            Say the picture&apos;s name, then tap the Hindi letter it starts with.
          </Text>
        </View>

        <View style={styles.progressRow}>
          <Text style={styles.progressLabel}>
            {solved.length} of {items.length} matched
          </Text>
          <Text style={styles.progressLabel}>✕ {mistakes}</Text>
        </View>
        <ProgressBar value={items.length ? solved.length / items.length : 0} color={accent} />

        <View style={styles.board}>
          <View style={styles.column}>
            <Text style={styles.columnTitle}>Picture</Text>
            {items.map((item) => (
              <Pressable
                key={`picture-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Picture ${item.transliteration}, ${item.meaning}`}
                onPress={() => select('picture', item.id)}
                disabled={solved.includes(item.id)}
                style={({ pressed }) => [
                  styles.matchCard,
                  itemStyle(item.id, 'picture'),
                  pressed && !solved.includes(item.id) && styles.pressed,
                ]}
              >
                <HindiPicture visual={item.visual} size={40} />
                <Text style={styles.pictureLabel} numberOfLines={1}>
                  {item.transliteration}
                </Text>
                {solved.includes(item.id) ? <Text style={styles.tick}>✓</Text> : null}
              </Pressable>
            ))}
          </View>

          <View style={styles.column}>
            <Text style={styles.columnTitle}>Starting letter</Text>
            {rightItems.map((item) => (
              <Pressable
                key={`letter-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Letter ${item.letter}`}
                onPress={() => select('letter', item.id)}
                disabled={solved.includes(item.id)}
                style={({ pressed }) => [
                  styles.matchCard,
                  itemStyle(item.id, 'letter'),
                  pressed && !solved.includes(item.id) && styles.pressed,
                ]}
              >
                <Text style={styles.matchLetter}>{item.letter}</Text>
                {solved.includes(item.id) ? <Text style={styles.tick}>✓</Text> : null}
              </Pressable>
            ))}
          </View>
        </View>

        {lastSolved ? (
          <View style={styles.explanationBox}>
            <Text style={styles.feedbackGood}>🎉 Correct! शाबाश!</Text>
            <Text style={styles.explanation}>{lastSolved.explanation}</Text>
          </View>
        ) : (
          <Text style={styles.hint}>Tap a picture, then tap its starting letter.</Text>
        )}
      </PageWrap>
    </ScrollView>
  );
}

/* -------------------------------------------------------------------------- */
/*                     Starting-letter: four-option MCQ                       */
/* -------------------------------------------------------------------------- */

export function HindiPickLetter({ grade, accent, soft, onRecord, onBack }: GameProps) {
  const total = HINDI_PICTURE_QUESTION_COUNT[grade];

  const [setNumber, setSetNumber] = useState(1);
  const [questions, setQuestions] = useState<HindiPictureQuestion[]>(() =>
    buildHindiPictureQuestions(grade, total),
  );
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const restart = () => {
    setQuestions(buildHindiPictureQuestions(grade, total));
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
    setSetNumber((value) => value + 1);
  };

  if (questions.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>No pictures for this class yet.</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to activities"
              onPress={onBack}
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Back to activities</Text>
            </Pressable>
          </View>
        </PageWrap>
      </ScrollView>
    );
  }

  const safeIndex = Math.min(index, questions.length - 1);
  const current = questions[safeIndex];
  const stars = starsForScore(score, total);

  const choose = (choice: string) => {
    if (selected !== null || finished) return;
    setSelected(choice);
    if (choice === current.entry.answer) setScore((value) => value + 1);
  };

  const next = () => {
    if (selected === null) return;
    if (index < total - 1) {
      setIndex((value) => value + 1);
      setSelected(null);
      return;
    }
    const finalScore = score;
    setFinished(true);
    onRecord(starsForScore(finalScore, total), total ? finalScore / total : 0);
  };

  if (finished) {
    const highScore = total > 0 && score / total >= 0.9;
    return (
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.resultCard}>
            <Text style={styles.resultEmoji}>{stars === 3 ? '🏆' : stars === 2 ? '🎉' : '🌱'}</Text>
            <Text style={styles.resultTitle}>अभ्यास पूरा! Set complete!</Text>
            <StarRow stars={stars} size={38} />
            <Text style={styles.resultScore}>
              {score} / {total} correct
            </Text>
            <Text style={styles.resultMessage}>
              {stars === 3
                ? 'Superstar! तुमने बहुत अच्छा किया! 🌟'
                : stars === 2
                  ? 'Great work! Keep practising. 💪'
                  : 'Good try! Listen to the first sound and try again. 🌱'}
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next set"
              onPress={restart}
              style={({ pressed }) => [
                styles.primary,
                { backgroundColor: accent },
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>Next Set 🔁</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to activities"
              onPress={onBack}
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Back to activities</Text>
            </Pressable>
          </View>
        </PageWrap>
        {highScore ? (
          <View pointerEvents="none" style={styles.confetti}>
            <Confetti animated count={40} />
          </View>
        ) : null}
      </ScrollView>
    );
  }

  const correct = selected === current.entry.answer;

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <PageWrap>
        <View style={styles.progressRow}>
          <Text style={styles.progressLabel}>
            Question {safeIndex + 1} of {total}
          </Text>
          <Text style={styles.progressLabel}>
            Set {setNumber} · ⭐ {score}
          </Text>
        </View>
        <ProgressBar value={total ? safeIndex / total : 0} color={accent} />

        <View style={[styles.banner, { backgroundColor: soft }]}>
          <Text style={styles.bannerEmoji}>🔤</Text>
          <Text style={styles.bannerText}>
            Look at the picture. Tap the Hindi letter that makes its first sound.
          </Text>
        </View>

        <View style={styles.questionCard}>
          <Text style={styles.prompt}>Which letter does this word start with?</Text>
          <View style={styles.pictureWrap}>
            <HindiPicture visual={current.entry.visual} size={72} />
          </View>
          <Text style={styles.wordLabel}>
            {current.entry.transliteration} · {current.entry.meaning}
          </Text>
        </View>

        <View style={styles.choices}>
          {current.choices.map((choice) => {
            const isCorrect = choice === current.entry.answer;
            const isPicked = choice === selected;
            const revealed = selected !== null;

            let backgroundColor = colors.card;
            let borderColor = colors.line;
            let textColor = colors.ink;

            if (revealed && isCorrect) {
              backgroundColor = colors.goodSoft;
              borderColor = colors.good;
              textColor = colors.good;
            } else if (revealed && isPicked) {
              backgroundColor = colors.badSoft;
              borderColor = colors.bad;
              textColor = colors.bad;
            } else if (revealed) {
              textColor = colors.muted;
            }

            return (
              <Pressable
                key={choice}
                accessibilityRole="button"
                accessibilityLabel={`Answer ${choice}`}
                disabled={revealed}
                onPress={() => choose(choice)}
                style={({ pressed }) => [
                  styles.choice,
                  { backgroundColor, borderColor },
                  pressed && !revealed && styles.pressed,
                ]}
              >
                <Text style={[styles.choiceLetter, { color: textColor }]}>{choice}</Text>
              </Pressable>
            );
          })}
        </View>

        {selected !== null ? (
          <View style={styles.feedbackWrap}>
            <Text style={[styles.feedback, { color: correct ? colors.good : colors.bad }]}>
              {correct ? '🎉 Correct! शाबाश!' : `Not quite. ${current.entry.word} starts with ${current.entry.answer}.`}
            </Text>
            <View style={styles.explanationBox}>
              <Text style={styles.explanation}>{current.entry.explanation}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next question"
              onPress={next}
              style={({ pressed }) => [
                styles.primary,
                { backgroundColor: accent },
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>
                {safeIndex < total - 1 ? 'Next question →' : 'See my score 🏁'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.hint}>Say the word aloud, then tap the first letter.</Text>
        )}
      </PageWrap>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 44,
    paddingTop: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    padding: 12,
    marginTop: 12,
    marginBottom: 14,
  },
  bannerEmoji: {
    fontSize: 22,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.ink,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
  },
  board: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  column: {
    flex: 1,
    gap: 10,
  },
  columnTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  matchCard: {
    minHeight: 78,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    ...shadow,
  },
  pictureLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 2,
  },
  matchLetter: {
    fontSize: 30,
    lineHeight: 52,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  tick: {
    position: 'absolute',
    top: 4,
    right: 8,
    fontSize: 11,
    fontWeight: '900',
    color: colors.good,
  },
  hint: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    marginTop: 16,
  },
  questionCard: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 22,
    paddingHorizontal: 18,
    marginTop: 4,
    marginBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  prompt: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '800',
    color: colors.muted,
    textAlign: 'center',
    marginBottom: 10,
  },
  pictureWrap: {
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordLabel: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 8,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  choice: {
    minWidth: '44%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 68,
    ...shadow,
  },
  choiceLetter: {
    fontSize: 34,
    lineHeight: 58,
    fontWeight: '900',
    textAlign: 'center',
  },
  feedbackWrap: {
    marginTop: 16,
  },
  feedback: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
  },
  feedbackGood: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    color: colors.good,
    marginBottom: 6,
  },
  explanationBox: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 12,
    marginBottom: 14,
  },
  explanation: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'center',
  },
  primary: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    minHeight: 64,
    borderRadius: 22,
    paddingVertical: 20,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  secondary: {
    justifyContent: 'center',
    minHeight: 60,
    borderRadius: 22,
    paddingVertical: 18,
    paddingHorizontal: 22,
    alignItems: 'center',
    marginTop: 12,
    alignSelf: 'stretch',
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.75,
  },
  resultCard: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    marginTop: 16,
    alignItems: 'center',
    ...shadow,
  },
  resultEmoji: {
    fontSize: 52,
  },
  resultTitle: {
    fontSize: 22,
    lineHeight: 34,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 8,
    marginBottom: 12,
    textAlign: 'center',
  },
  resultScore: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.muted,
    marginTop: 10,
  },
  resultMessage: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.ink,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
  },
  confetti: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
  },
});
