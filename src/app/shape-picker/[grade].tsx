import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LockedView } from '@/components/LockedView';
import { Confetti } from '@/components/Confetti';
import { ShapeGlyph } from '@/components/ShapeGlyph';
import { PageWrap, ProgressBar, Screen, StarRow, TopBar } from '@/components/ui';
import { ACTIVITIES } from '@/data/activities';
import { buildShapePickerQuestions, type ShapePickerQuestion } from '@/data/shape-picker';
import { SHAPES } from '@/data/shapes';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { starsForScore } from '@/lib/questions';
import { colors, shadow } from '@/theme';

const meta = ACTIVITIES['shape-picker'];
const TOTAL = 10;

export default function ShapePickerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  const [allowed] = useState(() => isUnlocked(grade, 'shape-picker'));

  const [questions, setQuestions] = useState<ShapePickerQuestion[]>(() =>
    buildShapePickerQuestions(grade, TOTAL),
  );
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const restart = () => {
    setQuestions(buildShapePickerQuestions(grade, TOTAL));
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
  };

  const current = questions[Math.min(index, questions.length - 1)];
  const stars = useMemo(() => starsForScore(score, TOTAL), [score]);

  if (!allowed) {
    return <LockedView grade={grade} activity="shape-picker" />;
  }

  const choose = (kind: string) => {
    if (selected !== null) return;
    setSelected(kind);
    if (SHAPES[kind as keyof typeof SHAPES].sides === current.answer && current.ask === 'sides') {
      setScore((value) => value + 1);
    } else if (
      SHAPES[kind as keyof typeof SHAPES].corners === current.answer &&
      current.ask === 'corners'
    ) {
      setScore((value) => value + 1);
    }
  };

  const isCorrectOption = (kind: keyof typeof SHAPES) =>
    SHAPES[kind][current.ask] === current.answer;

  const next = () => {
    if (selected === null) return;
    if (index < TOTAL - 1) {
      setIndex((value) => value + 1);
      setSelected(null);
      return;
    }
    const finalScore = score;
    record(grade, 'shape-picker', starsForScore(finalScore, TOTAL), finalScore / TOTAL);
    markTrialPlayed(grade, 'shape-picker');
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
                  ? 'Shape superstar! 🌟'
                  : stars === 2
                    ? 'Great work! Keep practising. 💪'
                    : 'Good try! Look at each shape closely. 🌱'}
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
        subtitle={`Class ${grade} · Pick the matching shape`}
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
            <Text style={styles.instructionEmoji}>🔍</Text>
            <Text style={styles.instructionText}>
              Count the sides and corners, then tap the shape that matches.
            </Text>
          </View>

          <View style={styles.questionCard}>
            <Text style={styles.prompt}>{current.prompt}</Text>
          </View>

          <View style={styles.options}>
            {current.options.map((kind) => {
              const isCorrect = isCorrectOption(kind);
              const isPicked = selected === kind;
              const revealed = selected !== null;

              let borderColor = colors.line;
              let backgroundColor = colors.card;
              let labelColor = colors.ink;

              if (revealed && isCorrect) {
                borderColor = colors.good;
                backgroundColor = colors.goodSoft;
                labelColor = colors.good;
              } else if (revealed && isPicked) {
                borderColor = colors.bad;
                backgroundColor = colors.badSoft;
                labelColor = colors.bad;
              } else if (revealed) {
                labelColor = colors.muted;
              }

              return (
                <Pressable
                  key={kind}
                  accessibilityRole="button"
                  accessibilityLabel={`Shape ${SHAPES[kind].name}`}
                  disabled={revealed}
                  onPress={() => choose(kind)}
                  style={({ pressed }) => [
                    styles.option,
                    { borderColor, backgroundColor },
                    pressed && !revealed && styles.pressed,
                  ]}
                >
                  <ShapeGlyph kind={kind} size={64} />
                  <Text style={[styles.optionLabel, { color: labelColor }]}>
                    {SHAPES[kind].name}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {selected !== null ? (
            <View style={styles.feedbackWrap}>
              <Text
                style={[
                  styles.feedback,
                  { color: isCorrectOption(selected as keyof typeof SHAPES) ? colors.good : colors.bad },
                ]}
              >
                {isCorrectOption(selected as keyof typeof SHAPES)
                  ? '🎉 Correct! Well done.'
                  : `Not quite. A ${SHAPES[selected as keyof typeof SHAPES].name} has ${
                      SHAPES[selected as keyof typeof SHAPES][current.ask]
                    } ${current.ask}.`}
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
            <Text style={styles.hint}>Tap the shape you think is right.</Text>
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
    paddingVertical: 24,
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 16,
    alignItems: 'center',
    ...shadow,
  },
  prompt: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  option: {
    width: '47%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 22,
    paddingVertical: 16,
    gap: 8,
    ...shadow,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '800',
    textTransform: 'capitalize',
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
