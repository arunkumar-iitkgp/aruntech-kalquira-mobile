import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PageWrap, ProgressBar, Screen, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isRequestCancelled, requestErrorMessage } from '@/lib/network';
import { starsForScore } from '@/lib/questions';
import {
  fetchPaper,
  readOfflinePaper,
  subjectStyle,
  type TestPaper,
} from '@/lib/testSeries';
import { colors, shadow } from '@/theme';

export default function TestPaperScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; grade?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { user } = useAuth();

  const [paper, setPaper] = useState<TestPaper | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(
    id ? null : 'That test paper was not found.',
  );

  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!id) {
      setLoading(false);
      setError('This paper link is missing an id.');
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const cloudPaper = await fetchPaper(id, controller.signal);
      if (controller.signal.aborted) return;
      setPaper(cloudPaper);
      setOffline(false);
    } catch (loadError) {
      if (isRequestCancelled(loadError) || controller.signal.aborted) return;
      const downloaded = user ? await readOfflinePaper(id, user.uid) : null;
      if (controller.signal.aborted) return;
      if (downloaded) {
        setPaper(downloaded);
        setOffline(true);
      } else {
        setError(
          requestErrorMessage(
            loadError,
            'This paper is not available. Download it from the test papers page first.',
          ),
        );
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }, [id, user]);

  useEffect(() => {
    // Defer the state-setting fetch out of the effect body so React does not
    // cascade a second render on first paint.
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [load]);

  const cancel = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setLoading(false);
    setError('Loading cancelled. Tap Try again or go back.');
  };

  const restart = useCallback(() => {
    setIndex(0);
    setScore(0);
    setSelected(null);
    setFinished(false);
  }, []);

  if (loading) {
    return (
      <Screen>
        <TopBar title="Test paper" accent={colors.primary} />
        <View style={styles.center}>
          <ActivityIndicator color={colors.ink} />
          <Text style={styles.centerText}>Loading the paper…</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel loading the paper"
            onPress={cancel}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Cancel</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  if (!paper) {
    return (
      <Screen>
        <TopBar title="Test paper" accent={colors.primary} />
        <View style={styles.center}>
          <Text style={styles.centerEmoji}>📄</Text>
          <Text style={styles.centerTitle}>Paper unavailable</Text>
          <Text style={styles.centerText}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try loading the paper again"
            onPress={() => void load()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Try again</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to test papers"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Back to test papers</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  const style = subjectStyle(paper.subject);
  const total = paper.questions.length;
  const current = paper.questions[Math.min(index, total - 1)];

  if (finished) {
    const stars = starsForScore(score, total);
    return (
      <Screen>
        <TopBar title={paper.title} subtitle={`Class ${paper.grade}`} accent={style.color} />
        <ScrollView contentContainerStyle={styles.scroll}>
          <PageWrap>
            <View style={styles.resultCard}>
              <Text style={styles.resultEmoji}>
                {stars === 3 ? '🏆' : stars === 2 ? '🎉' : '🌱'}
              </Text>
              <Text style={styles.resultTitle}>Paper complete!</Text>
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
              <Text style={styles.resultMessage}>
                {stars === 3
                  ? 'Almost perfect! Superstar! 🌟'
                  : stars === 2
                    ? 'Great work! Keep practising. 💪'
                    : 'Good try! Read the answers and try again. 🌱'}
              </Text>
              {offline ? (
                <Text style={styles.offlineBadge}>Opened from your offline download</Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try this paper again"
                onPress={restart}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: style.color },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.primaryText}>Try again 🔁</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to test papers"
                onPress={() => router.back()}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Back to test papers</Text>
              </Pressable>
            </View>
          </PageWrap>
        </ScrollView>
      </Screen>
    );
  }

  const choose = (choice: string) => {
    if (selected !== null) return;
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
    setFinished(true);
  };

  const displaySize =
    current.display.length > 60
      ? 19
      : current.display.length > 28
        ? 24
        : current.display.length > 14
          ? 30
          : 38;

  return (
    <Screen>
      <TopBar
        title={paper.title}
        subtitle={`Class ${paper.grade} · ${paper.durationMinutes} min`}
        accent={style.color}
        right={
          <View style={[styles.scoreChip, { backgroundColor: style.soft }]}>
            <Text style={[styles.scoreChipText, { color: style.color }]}>⭐ {score}</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          {offline ? (
            <View style={styles.offlineStrip}>
              <Text style={styles.offlineStripText}>📥 Offline copy · expires automatically</Text>
            </View>
          ) : null}

          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>
              Question {index + 1} of {total}
            </Text>
            <Text style={styles.progressLabel}>{Math.round((index / total) * 100)}%</Text>
          </View>
          <ProgressBar value={index / total} color={style.color} />

          <View style={styles.questionCard}>
            <Text style={styles.prompt}>{current.prompt}</Text>
            <Text
              style={[
                styles.display,
                { fontSize: displaySize, lineHeight: Math.round(displaySize * 1.35) },
                current.display.length > 20 && styles.wordDisplay,
              ]}
            >
              {current.display}
            </Text>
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
                  : `Not quite. The answer is ${current.answer}.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next question"
                onPress={next}
                style={({ pressed }) => [
                  styles.primary,
                  { backgroundColor: style.color },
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 30,
    paddingTop: 4,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  centerEmoji: {
    fontSize: 42,
  },
  centerTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
  },
  centerText: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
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
  offlineStrip: {
    backgroundColor: colors.goodSoft,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  offlineStripText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.good,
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
  choiceText: {
    fontSize: 22,
    fontWeight: '800',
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
  hint: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
    marginTop: 16,
  },
  primary: {
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 22,
    alignItems: 'center',
    backgroundColor: colors.primary,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondary: {
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 10,
    alignSelf: 'stretch',
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontSize: 15,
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
  },
  resultStars: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
  },
  bigStar: {
    fontSize: 34,
  },
  bigStarEmpty: {
    opacity: 0.2,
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
  offlineBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: -10,
    marginBottom: 16,
  },
});
