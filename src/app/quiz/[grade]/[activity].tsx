import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ACTIVITIES } from '@/data/activities';
import { Clock } from '@/components/Clock';
import { LockedView } from '@/components/LockedView';
import { BaseTenBlocks, ColumnSum, SolutionCards } from '@/components/QuestionVisual';
import { useEntitlement } from '@/lib/entitlement';
import { parseActivity, parseGrade } from '@/lib/params';
import { buildQuiz, starsForScore, type Question } from '@/lib/questions';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { PageWrap, ProgressBar, Screen, TopBar } from '@/components/ui';
import { Confetti } from '@/components/Confetti';
import { SafeKeepAwake } from '@/components/SafeKeepAwake';
import { colors, layout, shadow } from '@/theme';

const TOTAL_QUESTIONS = 10;

export default function QuizScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string; activity?: string }>();
  const grade = parseGrade(params.grade);
  const activity = parseActivity(params.activity);
  useActivityTimer(grade);
  const meta = ACTIVITIES[activity];
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();

  // Decided once when the screen opens: finishing the second free game must not
  // swap the results screen for the paywall.
  const [allowed] = useState(() => isUnlocked(grade, activity));

  const [questions, setQuestions] = useState<Question[]>(() =>
    buildQuiz(grade, activity, TOTAL_QUESTIONS),
  );
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const { width } = useWindowDimensions();

  const current = questions[Math.min(index, questions.length - 1)];
  // Fill the card on phones, capped on tablets so the dial never gets cut off.
  const clockSize = Math.min(Math.max(Math.min(width, 720) - 76, 220), 340);
  const total = questions.length;

  const choose = (choice: string) => {
    if (selected !== null || finished) return;
    setSelected(choice);
    if (choice === current.answer) setScore((value) => value + 1);
  };

  const next = () => {
    if (selected === null) return;

    if (index < total - 1) {
      setIndex((value) => value + 1);
      setSelected(null);
      return;
    }

    const stars = starsForScore(score, total);
    record(grade, activity, stars, total ? score / total : 0);
    markTrialPlayed(grade, activity);
    setFinished(true);
  };

  const playAgain = () => {
    setQuestions(buildQuiz(grade, activity, TOTAL_QUESTIONS));
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
  };

  const backToActivities = () => {
    router.replace(`/class/${grade}`);
  };

  // Deep links and back-stack restores must not skip the paywall either.
  if (!allowed) {
    return <LockedView grade={grade} activity={activity} />;
  }

  if (finished) {
    const stars = starsForScore(score, total);
    const message =
      stars === 3 ? 'Superstar! Almost perfect! 🌟' : stars === 2 ? 'Great work! Keep going! 💪' : 'Good try! Practise again! 🌱';
    // 9 or 10 out of 10 is the 3-star score, and the only one worth confetti.
    const highScore = total > 0 && score / total >= 0.9;

    return (
      <Screen>
        <TopBar title={meta.title} subtitle={`Class ${grade}`} accent={meta.color} />
        <ScrollView contentContainerStyle={styles.scroll}>
          <PageWrap>
            <View style={styles.resultCard}>
              <Text style={styles.resultEmoji}>{stars === 3 ? '🏆' : stars === 2 ? '🎉' : '🌱'}</Text>
              <Text style={styles.resultTitle}>Game complete!</Text>
              <View style={styles.resultStars}>
                {[1, 2, 3].map((value) => (
                  <Text
                    key={value}
                    style={[styles.bigStar, value > stars && styles.bigStarEmpty]}
                  >
                    ⭐
                  </Text>
                ))}
              </View>
              <Text style={styles.resultScore}>
                {score} / {total} correct
              </Text>
              <Text style={styles.resultMessage}>{message}</Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Play again"
                onPress={playAgain}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>Play again 🔁</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to activities"
                onPress={backToActivities}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Back to activities</Text>
              </Pressable>
            </View>
          </PageWrap>
        </ScrollView>
        {highScore ? (
          // Above the card so the pieces fall over the whole screen, and out of
          // the way of taps on the buttons underneath.
          <View pointerEvents="none" style={styles.confetti}>
            <Confetti animated count={40} />
          </View>
        ) : null}
      </Screen>
    );
  }

  const displaySize =
    current.display.length > 60 ? 19 : current.display.length > 28 ? 24 : current.display.length > 14 ? 30 : 38;
  const hasLongChoices = current.choices.some((choice) => choice.length > 10);
  // Compare gets two real boxes instead of one space-separated string, sized to
  // the narrower phone width so neither value can be pushed out of view.
  const compareSideWidth = Math.max(
    84,
    (Math.min(width, layout.maxWidth) - 36 - 40 - 60) / 2 - 16,
  );
  const compareLongest = current.compare
    ? Math.max(current.compare.left.length, current.compare.right.length)
    : 0;
  const compareFontSize = current.compare
    ? Math.max(20, Math.min(40, compareSideWidth / (compareLongest * 0.58)))
    : 0;

  return (
    <Screen>
      {/* Only the live question view holds the screen awake; the locked and
          results views above return before this point and never take a lock. */}
      <SafeKeepAwake />
      <TopBar
        title={meta.title}
        subtitle={`Class ${grade} · ${meta.description}`}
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
              Question {index + 1} of {total}
            </Text>
            <Text style={styles.progressLabel}>{Math.round((index / total) * 100)}%</Text>
          </View>
          <ProgressBar value={index / total} color={meta.color} />

          <View style={styles.questionCard}>
            <Text style={styles.prompt}>{current.prompt}</Text>
            {current.solutions ? (
              <SolutionCards solutions={current.solutions} />
            ) : current.columns ? (
              <ColumnSum columns={current.columns} />
            ) : current.blocks ? (
              <BaseTenBlocks tens={current.blocks.tens} ones={current.blocks.ones} />
            ) : current.compare ? (
              <View style={styles.compareRow}>
                <View
                  style={[
                    styles.compareSide,
                    { borderColor: meta.color, backgroundColor: meta.soft },
                  ]}
                >
                  <Text
                    style={[
                      styles.compareValue,
                      {
                        fontSize: compareFontSize,
                        lineHeight: Math.round(compareFontSize * 1.25),
                      },
                    ]}
                  >
                    {current.compare.left}
                  </Text>
                </View>
                <Text style={[styles.compareQuestion, { color: meta.color }]}>?</Text>
                <View
                  style={[
                    styles.compareSide,
                    { borderColor: meta.color, backgroundColor: meta.soft },
                  ]}
                >
                  <Text
                    style={[
                      styles.compareValue,
                      {
                        fontSize: compareFontSize,
                        lineHeight: Math.round(compareFontSize * 1.25),
                      },
                    ]}
                  >
                    {current.compare.right}
                  </Text>
                </View>
              </View>
            ) : current.clock ? (
              <Clock
                hour={current.clock.hour}
                minute={current.clock.minute}
                size={clockSize}
                minuteOnly={current.clock.minuteOnly}
              />
            ) : (
              <Text
                style={[
                  styles.display,
                  { fontSize: displaySize, lineHeight: Math.round(displaySize * 1.35) },
                  activity === 'word' && styles.wordDisplay,
                ]}
              >
                {current.display}
              </Text>
            )}
          </View>

          <View style={[styles.choices, activity === 'compare' && styles.choicesRow]}>
            {current.choices.map((choice) => {
              const isCorrect = choice === current.answer;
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
                    activity === 'compare' && styles.choiceWide,
                    { backgroundColor, borderColor },
                    pressed && !revealed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceText,
                      { color: textColor },
                      hasLongChoices && styles.longChoiceText,
                      activity === 'compare' && styles.compareText,
                    ]}
                  >
                    {choice}
                  </Text>
                  {revealed && isCorrect ? <Text style={styles.choiceMark}>✓</Text> : null}
                  {revealed && isPicked && !isCorrect ? (
                    <Text style={styles.choiceMark}>✕</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {selected !== null ? (
            <View style={styles.feedbackWrap}>
              <Text
                style={[
                  styles.feedback,
                  {
                    color: selected === current.answer ? colors.good : colors.bad,
                  },
                ]}
              >
                {selected === current.answer
                  ? '🎉 Correct! Well done.'
                  : `Not quite. The answer is ${current.answer}.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next question"
                onPress={next}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>
                  {index < total - 1 ? 'Next question →' : 'See my score 🏁'}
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
  scoreChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  scoreChipText: {
    fontSize: 13,
    fontWeight: '800',
  },
  questionCard: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 34,
    paddingHorizontal: 20,
    marginTop: 16,
    marginBottom: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 190,
    ...shadow,
  },
  prompt: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    marginBottom: 12,
  },
  display: {
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  wordDisplay: {
    fontWeight: '700',
  },
  choices: {
    gap: 10,
  },
  choicesRow: {
    flexDirection: 'row',
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 20,
    minHeight: 62,
    ...shadow,
  },
  choiceWide: {
    flex: 1,
  },
  choiceText: {
    fontSize: 24,
    fontWeight: '800',
  },
  compareText: {
    fontSize: 32,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 10,
  },
  compareSide: {
    flex: 1,
    minWidth: 0,
    borderWidth: 2,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareValue: {
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  compareQuestion: {
    fontSize: 34,
    fontWeight: '900',
    paddingHorizontal: 2,
  },
  longChoiceText: {
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
  choiceMark: {
    position: 'absolute',
    right: 14,
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
    opacity: 0.5,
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
  primaryButton: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    minHeight: 64,
    borderRadius: 22,
    paddingVertical: 20,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  secondaryButton: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    minHeight: 60,
    borderRadius: 22,
    paddingVertical: 18,
    paddingHorizontal: 22,
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  hint: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.muted,
    marginTop: 18,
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
    fontSize: 64,
  },
  resultTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 6,
  },
  resultStars: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
  },
  bigStar: {
    fontSize: 38,
  },
  bigStarEmpty: {
    opacity: 0.2,
  },
  resultScore: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 10,
  },
  resultMessage: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 22,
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
