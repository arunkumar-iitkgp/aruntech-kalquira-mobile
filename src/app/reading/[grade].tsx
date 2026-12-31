import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Confetti } from '@/components/Confetti';
import { LockedView } from '@/components/LockedView';
import { SafeKeepAwake } from '@/components/SafeKeepAwake';
import { PageWrap, ProgressBar, Screen, StarRow, TopBar } from '@/components/ui';
import { ACTIVITIES } from '@/data/activities';
import { pickReadingPassage, type ReadingPassage } from '@/data/reading';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { starsForScore } from '@/lib/questions';
import { colors, shadow } from '@/theme';

const meta = ACTIVITIES.reading;

export default function ReadingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  // Decided once on open, so finishing a free game keeps the results screen.
  const [allowed] = useState(() => isUnlocked(grade, 'reading'));

  const [passage, setPassage] = useState<ReadingPassage>(() => pickReadingPassage(grade, null));
  const [setNumber, setSetNumber] = useState(1);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  if (!allowed) {
    return <LockedView grade={grade} activity="reading" />;
  }

  const total = passage.questions.length;
  const current = passage.questions[Math.min(index, total - 1)];
  const stars = starsForScore(score, total);

  /** Retry the same passage from the first question. */
  const tryAgain = () => {
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
  };

  /** Open a new passage for the class, never the one just finished. */
  const nextPassage = () => {
    const next = pickReadingPassage(grade, passage.id);
    setPassage(next);
    setSetNumber((value) => value + 1);
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
  };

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
    record(grade, 'reading', starsForScore(score, total), total ? score / total : 0);
    markTrialPlayed(grade, 'reading');
    setFinished(true);
  };

  if (finished) {
    const highScore = total > 0 && score / total >= 0.9;
    return (
      <Screen>
        <TopBar title={meta.title} subtitle={`Class ${grade}`} accent={meta.color} />
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <PageWrap>
            <View style={styles.resultCard}>
              <Text style={styles.resultEmoji}>{stars === 3 ? '🏆' : stars === 2 ? '🎉' : '🌱'}</Text>
              <Text style={styles.resultTitle}>Passage complete!</Text>
              <Text style={styles.resultPassage}>{passage.title}</Text>
              <StarRow stars={stars} size={38} />
              <Text style={styles.resultScore}>
                {score} / {total} correct
              </Text>
              <Text style={styles.resultMessage}>
                {stars === 3
                  ? 'Super reader! You understood every detail. 🌟'
                  : stars === 2
                    ? 'Great work! Read once more to catch the rest. 💪'
                    : 'Good try! Read the passage slowly and try again. 🌱'}
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next passage"
                onPress={nextPassage}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>Next Passage 📖</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try this passage again"
                onPress={tryAgain}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Try Again 🔁</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to activities"
                onPress={() => router.replace(`/class/${grade}`)}
                style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
              >
                <Text style={styles.linkText}>Back to activities</Text>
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
        subtitle={`Class ${grade} · Passage ${setNumber}`}
        accent={meta.color}
        right={
          <View style={[styles.scoreChip, { backgroundColor: meta.soft }]}>
            <Text style={[styles.scoreChipText, { color: meta.color }]}>⭐ {score}</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.passageCard}>
            <Text style={styles.passageTitle}>{passage.title}</Text>
            <Text style={styles.passageText}>{passage.text}</Text>
          </View>

          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>
              Question {index + 1} of {total}
            </Text>
            <Text style={styles.progressLabel}>{Math.round((index / total) * 100)}%</Text>
          </View>
          <ProgressBar value={index / total} color={meta.color} />

          <View style={styles.questionCard}>
            <Text style={styles.prompt}>{current.prompt}</Text>
          </View>

          <View style={styles.choices}>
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
                    { backgroundColor, borderColor },
                    pressed && !revealed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.choiceText, { color: textColor }]}>{choice}</Text>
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
                  { color: selected === current.answer ? colors.good : colors.bad },
                ]}
              >
                {selected === current.answer
                  ? '🎉 Correct! Well done.'
                  : `Not quite. The answer is "${current.answer}".`}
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
                  {index < total - 1 ? 'Next question →' : 'See my score 🏁'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.hint}>Read the passage, then tap the best answer.</Text>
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
  passageCard: {
    backgroundColor: colors.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 16,
    ...shadow,
  },
  passageTitle: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '900',
    color: colors.ink,
    marginBottom: 8,
  },
  passageText: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '500',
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
  questionCard: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginTop: 14,
    marginBottom: 14,
    ...shadow,
  },
  prompt: {
    fontSize: 17,
    lineHeight: 25,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  choices: {
    gap: 10,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 20,
    minHeight: 60,
    ...shadow,
  },
  choiceText: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '800',
    textAlign: 'center',
    paddingHorizontal: 8,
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
    lineHeight: 22,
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
    lineHeight: 21,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'center',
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
  linkButton: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 6,
  },
  linkText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: '800',
    textDecorationLine: 'underline',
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
  },
  resultPassage: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 4,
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
