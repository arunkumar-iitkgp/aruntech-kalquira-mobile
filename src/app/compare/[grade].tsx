import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Confetti } from '@/components/Confetti';
import { LockedView } from '@/components/LockedView';
import { SafeKeepAwake } from '@/components/SafeKeepAwake';
import { WeighingScale } from '@/components/WeighingScale';
import { PageWrap, ProgressBar, Screen, StarRow, TopBar } from '@/components/ui';
import { ACTIVITIES } from '@/data/activities';
import {
  COMPARE_QUESTION_COUNT,
  buildCompareQuestions,
  type CompareQuestion,
} from '@/data/compareScale';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { starsForScore } from '@/lib/questions';
import { colors, shadow } from '@/theme';

const meta = ACTIVITIES.compare;
const TOTAL = COMPARE_QUESTION_COUNT;

const GRADE_NOTE: Record<1 | 2, string> = {
  1: 'Look at both sides of the scale. Is Side A big, small, or equal?',
  2: 'Compare both sides of the scale. Choose Big, Small, or Equal.',
};

export default function CompareScaleScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  // Decided once on open, so finishing a free game keeps the results screen.
  const [allowed] = useState(() => isUnlocked(grade, 'compare'));

  const [setNumber, setSetNumber] = useState(1);
  const [questions, setQuestions] = useState<CompareQuestion[]>(() =>
    buildCompareQuestions(grade, TOTAL),
  );
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  if (!allowed) {
    return <LockedView grade={grade} activity="compare" />;
  }

  // Class 3–5 Compare stays on the number-sign quiz.
  if (grade > 2) {
    return <Redirect href={`/quiz/${grade}/compare`} />;
  }

  const restart = () => {
    setQuestions(buildCompareQuestions(grade, TOTAL));
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
    setSetNumber((value) => value + 1);
  };

  const current = questions[Math.min(index, questions.length - 1)];
  const revealed = selected !== null;
  const isCorrect = revealed && selected === current.answer;

  const choose = (choice: string) => {
    if (revealed || finished) return;
    setSelected(choice);
    if (choice === current.answer) setScore((value) => value + 1);
  };

  const pickSide = (side: 'left' | 'right') => {
    if (current.kind !== 'tap' || revealed || finished) return;
    choose(side);
  };

  const next = () => {
    if (!revealed) return;
    if (index < TOTAL - 1) {
      setIndex((value) => value + 1);
      setSelected(null);
      return;
    }
    const finalScore = score;
    record(grade, 'compare', starsForScore(finalScore, TOTAL), TOTAL ? finalScore / TOTAL : 0);
    markTrialPlayed(grade, 'compare');
    setFinished(true);
  };

  if (finished) {
    const stars = starsForScore(score, TOTAL);
    const highScore = TOTAL > 0 && score / TOTAL >= 0.9;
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
                  ? 'Super scale reader! 🌟'
                  : stars === 2
                    ? 'Great work! Keep comparing. 💪'
                    : 'Good try! Look at both sides and try again. 🌱'}
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try again with a new set"
                onPress={restart}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>Try Again 🔁</Text>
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
      <SafeKeepAwake />
      <TopBar
        title={meta.title}
        subtitle={`Class ${grade} · Set ${setNumber}`}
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
            <Text style={styles.instructionEmoji}>⚖️</Text>
            <Text style={styles.instructionText}>{GRADE_NOTE[grade === 1 ? 1 : 2]}</Text>
          </View>

          <View style={styles.questionCard}>
            <Text style={styles.prompt}>{current.prompt}</Text>
          </View>

          <WeighingScale
            pair={current.pair}
            tilt={revealed ? current.pair.heavier : 'even'}
            interactive={current.kind === 'tap' && !revealed}
            picked={
              current.kind === 'tap' && (selected === 'left' || selected === 'right')
                ? selected
                : null
            }
            revealed={revealed}
            onPickSide={pickSide}
            accent={meta.color}
            soft={meta.soft}
          />

          {current.kind === 'choose' ? (
            <View style={styles.choices}>
              {current.choices.map((choice) => {
                const correct = choice === current.answer;
                const picked = choice === selected;

                let backgroundColor = colors.card;
                let borderColor = colors.line;
                let textColor = colors.ink;

                if (revealed && correct) {
                  backgroundColor = colors.goodSoft;
                  borderColor = colors.good;
                  textColor = colors.good;
                } else if (revealed && picked) {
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
          ) : null}

          {revealed ? (
            <View style={styles.feedbackWrap}>
              <Text style={[styles.feedback, { color: isCorrect ? colors.good : colors.bad }]}>
                {isCorrect
                  ? '🎉 Correct! Well done.'
                  : current.kind === 'tap'
                    ? `Not quite. ${current.answer === 'left' ? 'Side A' : 'Side B'} is bigger.`
                    : `Not quite. The answer is ${current.answer}.`}
              </Text>
              <View style={styles.explanationBox}>
                <Text style={styles.explanation}>{current.explanation}</Text>
              </View>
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
            <Text style={styles.hint}>
              {current.kind === 'tap'
                ? 'Tap Side A or Side B.'
                : 'Tap the answer you think is right.'}
            </Text>
          )}
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 44,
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
    lineHeight: 19,
    fontWeight: '700',
    color: colors.ink,
  },
  questionCard: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 12,
    ...shadow,
  },
  prompt: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
    marginTop: 8,
  },
  choice: {
    minWidth: '28%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    minHeight: 60,
    ...shadow,
  },
  choiceText: {
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
  },
  feedbackWrap: {
    marginTop: 14,
  },
  feedback: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
  },
  explanationBox: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  explanation: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'center',
  },
  hint: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    marginTop: 12,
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
