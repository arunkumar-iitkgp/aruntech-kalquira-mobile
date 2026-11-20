import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LockedView } from '@/components/LockedView';
import { Confetti } from '@/components/Confetti';
import { ShapeGlyph } from '@/components/ShapeGlyph';
import { PageWrap, ProgressBar, Screen, StarRow, TopBar } from '@/components/ui';
import { ACTIVITIES } from '@/data/activities';
import { buildSidesQuestions, type SidesQuestion } from '@/data/shapes-sides';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { starsForScore } from '@/lib/questions';
import { colors, shadow } from '@/theme';

const meta = ACTIVITIES['sides-corners'];
const TOTAL = 10;

export default function SidesCornersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  // Decided once on open, so finishing a free game keeps the results.
  const [allowed] = useState(() => isUnlocked(grade, 'sides-corners'));

  const [round, setRound] = useState(0);
  const [questions, setQuestions] = useState<SidesQuestion[]>(() => buildSidesQuestions(grade, TOTAL));
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const restart = () => {
    setQuestions(buildSidesQuestions(grade, TOTAL));
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
    setRound((value) => value + 1);
  };

  const current = questions[Math.min(index, questions.length - 1)];
  const stars = useMemo(() => starsForScore(score, TOTAL), [score]);

  if (!allowed) {
    return <LockedView grade={grade} activity="sides-corners" />;
  }

  const choose = (choice: string) => {
    if (selected !== null) return;
    setSelected(choice);
    if (choice === String(current.answer)) setScore((value) => value + 1);
  };

  const next = () => {
    if (selected === null) return;
    if (index < TOTAL - 1) {
      setIndex((value) => value + 1);
      setSelected(null);
      return;
    }
    const finalScore = score;
    record(
      grade,
      'sides-corners',
      starsForScore(finalScore, TOTAL),
      finalScore / TOTAL,
    );
    markTrialPlayed(grade, 'sides-corners');
    setFinished(true);
  };

  if (finished) {
    // 9 or 10 out of 10 is the 3-star score, and the only one worth confetti.
    const highScore = score / TOTAL >= 0.9;

    return (
      <Screen>
        <TopBar title={meta.title} subtitle={`Class ${grade}`} accent={meta.color} />
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <PageWrap>
            <View style={styles.resultCard}>
              <Text style={styles.resultEmoji}>
                {stars === 3 ? '🏆' : stars === 2 ? '🎉' : '🌱'}
              </Text>
              <Text style={styles.resultTitle}>Game complete!</Text>
              <StarRow stars={stars} size={38} />
              <Text style={styles.resultScore}>
                {score} / {TOTAL} correct
              </Text>
              <Text style={styles.resultMessage}>
                {stars === 3
                  ? 'Super shape counter! 🌟'
                  : stars === 2
                    ? 'Great work! Keep counting. 💪'
                    : 'Good try! Count again slowly. 🌱'}
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Play again"
                onPress={restart}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>Play again 🔁</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to activities"
                onPress={() => router.replace(`/class/${grade}`)}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Back to activities</Text>
              </Pressable>
            </View>
          </PageWrap>
        </ScrollView>
        {highScore ? (
          <View pointerEvents="none" style={styles.confetti}>
            <Confetti animated count={40} />
          </View>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        title={meta.title}
        subtitle={`Class ${grade} · Count sides and corners`}
        accent={meta.color}
        right={
          <View style={[styles.scoreChip, { backgroundColor: meta.soft }]}>
            <Text style={[styles.scoreChipText, { color: meta.color }]}>⭐ {score}</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>
              Question {index + 1} of {TOTAL}
            </Text>
            <Text style={styles.progressLabel}>{Math.round((index / TOTAL) * 100)}%</Text>
          </View>
          <ProgressBar value={index / TOTAL} color={meta.color} />

          <View style={[styles.instruction, { backgroundColor: meta.soft }]}>
            <Text style={styles.instructionEmoji}>📐</Text>
            <Text style={styles.instructionText}>
              Count all the sides and corners of the given shapes.
            </Text>
          </View>

          <View style={styles.questionCard} key={`${round}-${index}-${current.left}-${current.right}`}>
            <View style={styles.shapesRow}>
              <View style={styles.shapeSlot}>
                <ShapeGlyph kind={current.left} />
              </View>
              {current.right ? (
                <>
                  <Text style={styles.plus}>+</Text>
                  <View style={styles.shapeSlot}>
                    <ShapeGlyph kind={current.right} />
                  </View>
                </>
              ) : null}
            </View>
            <Text style={styles.prompt}>{current.prompt}</Text>
          </View>

          <View style={styles.choices}>
            {current.choices.map((choice) => {
              const isCorrect = choice === String(current.answer);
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
                  <Text style={[styles.choiceText, { color: textColor }]}>{choice}</Text>
                </Pressable>
              );
            })}
          </View>

          {selected !== null ? (
            <View style={styles.feedbackWrap}>
              <Text
                style={[
                  styles.feedback,
                  { color: selected === String(current.answer) ? colors.good : colors.bad },
                ]}
              >
                {selected === String(current.answer)
                  ? '🎉 Correct! Well done.'
                  : `Not quite. The answer is ${current.answer}.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next question"
                onPress={next}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>
                  {index < TOTAL - 1 ? 'Next question →' : 'See my score 🏁'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.hint}>Tap the answer you think is right.</Text>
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
  scoreChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  scoreChipText: {
    fontSize: 13,
    fontWeight: '800',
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
  instruction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    padding: 12,
    marginTop: 14,
  },
  instructionEmoji: {
    fontSize: 22,
  },
  instructionText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  questionCard: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 28,
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 18,
    alignItems: 'center',
    ...shadow,
  },
  shapesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    minHeight: 84,
  },
  shapeSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 96,
    height: 84,
  },
  plus: {
    fontSize: 30,
    fontWeight: '900',
    color: colors.muted,
  },
  prompt: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 16,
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
    paddingVertical: 16,
    paddingHorizontal: 18,
    ...shadow,
  },
  choiceText: {
    fontSize: 24,
    fontWeight: '900',
  },
  feedbackWrap: {
    marginTop: 18,
  },
  feedback: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 12,
  },
  hint: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    marginTop: 16,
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
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 8,
    marginBottom: 12,
  },
  resultScore: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.muted,
    marginTop: 10,
  },
  resultMessage: {
    fontSize: 14,
    lineHeight: 21,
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
