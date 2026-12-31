import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Confetti } from '@/components/Confetti';
import { HindiModeTabs, type HindiMode } from '@/components/HindiModeTabs';
import { HindiPickLetter, HindiPictureMatch } from '@/components/HindiPictureGame';
import { LockedView } from '@/components/LockedView';
import { SafeKeepAwake } from '@/components/SafeKeepAwake';
import { PageWrap, ProgressBar, Screen, StarRow, TopBar } from '@/components/ui';
import { HINDI_GRADE_NOTE, HINDI_QUESTION_COUNT } from '@/data/hindi';
import { useEntitlement } from '@/lib/entitlement';
import { buildHindiQuestions, type HindiQuestion } from '@/lib/hindiQuestions';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { starsForScore } from '@/lib/questions';
import { ACTIVITIES } from '@/data/activities';
import { colors, shadow } from '@/theme';

const meta = ACTIVITIES.hindi;

/** Devanagari text needs a taller line box so matras never clip on Android. */
function devanagariFont(length: number) {
  const fontSize = length > 22 ? 22 : length > 12 ? 28 : length > 6 ? 34 : 42;
  return { fontSize, lineHeight: Math.round(fontSize * 1.75) };
}

export default function HindiScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  // Decided once on open, so finishing a free game keeps the results screen.
  const [allowed] = useState(() => isUnlocked(grade, 'hindi'));
  const total = HINDI_QUESTION_COUNT[grade];

  const [setNumber, setSetNumber] = useState(1);
  const [questions, setQuestions] = useState<HindiQuestion[]>(() => buildHindiQuestions(grade, total));
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [mode, setMode] = useState<HindiMode>('letters');

  if (!allowed) {
    return <LockedView grade={grade} activity="hindi" />;
  }

  /** Picture modes share the Hindi activity slot, so access and stars stay in one place. */
  const recordPictureGame = (stars: number, percent: number) => {
    record(grade, 'hindi', stars, percent);
    markTrialPlayed(grade, 'hindi');
  };

  const modeSubtitle =
    mode === 'letters'
      ? `Class ${grade} · Set ${setNumber}`
      : `Class ${grade} · ${mode === 'match' ? 'Picture match' : 'Pick the letter'}`;

  const restart = () => {
    setQuestions(buildHindiQuestions(grade, total));
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
    setSetNumber((value) => value + 1);
  };

  const current = questions[Math.min(index, questions.length - 1)];
  const stars = starsForScore(score, total);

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
    record(grade, 'hindi', starsForScore(score, total), total ? score / total : 0);
    markTrialPlayed(grade, 'hindi');
    setFinished(true);
  };

  if (finished) {
    const highScore = total > 0 && score / total >= 0.9;
    return (
      <Screen>
        <TopBar title={meta.title} subtitle={`Class ${grade}`} accent={meta.color} />
        <PageWrap style={styles.modeWrap}>
          <HindiModeTabs mode={mode} onChange={setMode} accent={meta.color} soft={meta.soft} />
        </PageWrap>
        {mode === 'match' ? (
          <HindiPictureMatch
            grade={grade}
            accent={meta.color}
            soft={meta.soft}
            onRecord={recordPictureGame}
            onBack={() => router.replace(`/class/${grade}`)}
          />
        ) : mode === 'pick' ? (
          <HindiPickLetter
            grade={grade}
            accent={meta.color}
            soft={meta.soft}
            onRecord={recordPictureGame}
            onBack={() => router.replace(`/class/${grade}`)}
          />
        ) : (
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
                    : 'Good try! Practise the letters again. 🌱'}
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next set"
                onPress={restart}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: meta.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>Next Set 🔁</Text>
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
        )}
        {highScore ? (
          <View pointerEvents="none" style={styles.confetti}>
            <Confetti animated count={40} />
          </View>
        ) : null}
      </Screen>
    );
  }

  const displayLength = [...current.display].length;

  return (
    <Screen>
      <SafeKeepAwake />
      <TopBar
        title={meta.title}
        subtitle={modeSubtitle}
        accent={meta.color}
        right={
          mode === 'letters' ? (
            <View style={[styles.scoreChip, { backgroundColor: meta.soft }]}>
              <Text style={[styles.scoreChipText, { color: meta.color }]}>⭐ {score}</Text>
            </View>
          ) : undefined
        }
      />
      <PageWrap style={styles.modeWrap}>
        <HindiModeTabs mode={mode} onChange={setMode} accent={meta.color} soft={meta.soft} />
      </PageWrap>
      {mode === 'match' ? (
        <HindiPictureMatch
          grade={grade}
          accent={meta.color}
          soft={meta.soft}
          onRecord={recordPictureGame}
          onBack={() => router.replace(`/class/${grade}`)}
        />
      ) : mode === 'pick' ? (
        <HindiPickLetter
          grade={grade}
          accent={meta.color}
          soft={meta.soft}
          onRecord={recordPictureGame}
          onBack={() => router.replace(`/class/${grade}`)}
        />
      ) : (
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>
              Question {index + 1} of {total}
            </Text>
            <Text style={styles.progressLabel}>{Math.round((index / total) * 100)}%</Text>
          </View>
          <ProgressBar value={index / total} color={meta.color} />

          <View style={[styles.instruction, { backgroundColor: meta.soft }]}>
            <Text style={styles.instructionEmoji}>✍️</Text>
            <Text style={styles.instructionText}>{HINDI_GRADE_NOTE[grade]}</Text>
          </View>

          <View style={styles.questionCard}>
            <Text style={styles.prompt}>{current.prompt}</Text>
            <Text style={[styles.display, devanagariFont(displayLength)]}>{current.display}</Text>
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

              const longChoice = [...choice].length > 8;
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
                  <Text
                    style={[
                      styles.choiceText,
                      longChoice && styles.longChoiceText,
                      { color: textColor },
                    ]}
                  >
                    {choice}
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
                  { color: selected === current.answer ? colors.good : colors.bad },
                ]}
              >
                {selected === current.answer
                  ? '🎉 Correct! शाबाश!'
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
                  {index < total - 1 ? 'Next question →' : 'See my score 🏁'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.hint}>Tap the answer you think is right.</Text>
          )}
        </PageWrap>
      </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  modeWrap: {
    paddingTop: 2,
    paddingBottom: 4,
  },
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
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 28,
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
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
  display: {
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    paddingHorizontal: 4,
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
    paddingVertical: 14,
    paddingHorizontal: 14,
    minHeight: 62,
    ...shadow,
  },
  choiceText: {
    fontSize: 28,
    lineHeight: 42,
    fontWeight: '800',
    textAlign: 'center',
  },
  longChoiceText: {
    fontSize: 17,
    lineHeight: 26,
  },
  feedbackWrap: {
    marginTop: 18,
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
