import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PageWrap, Screen } from '@/components/ui';
import { ageFromBirth, bandForAge, type AgeBand } from '@/lib/ageGate';
import { colors, shadow } from '@/theme';

/**
 * The neutral age screen.
 *
 * Rules this screen must keep (Google Play Families Policy):
 *   • it starts blank — no month is selected and the year is empty;
 *   • nothing suggests an answer, and no text mentions an age limit or says
 *     which age unlocks a feature;
 *   • a person answers with their own birth month and year, and the app only
 *     acts on the resulting age group.
 *
 * The answer itself is not stored. `onResult` receives the age group, and the
 * caller records that group only.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const OLDEST_YEAR = 1900;

export function NeutralAgeScreen({
  onResult,
  heading = 'Welcome',
  intro = 'Please tell us your date of birth.',
}: {
  onResult: (band: AgeBand) => void;
  heading?: string;
  intro?: string;
}) {
  // Both fields start empty on purpose. Never default them.
  const [month, setMonth] = useState<number | null>(null);
  const [yearText, setYearText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const year = Number(yearText);
  const yearComplete = yearText.length === 4;
  const monthInFuture = month !== null && year === currentYear && month > currentMonth;
  const yearValid =
    yearComplete && year >= OLDEST_YEAR && year <= currentYear && !monthInFuture;
  const ready = month !== null && yearValid;

  const submit = () => {
    if (month === null) return;
    if (!yearComplete) {
      setError('Enter your birth year as four digits.');
      return;
    }
    if (year < OLDEST_YEAR || year > currentYear) {
      setError(`Enter a year between ${OLDEST_YEAR} and ${currentYear}.`);
      return;
    }
    if (monthInFuture) {
      setError('That date is in the future. Check the month and year.');
      return;
    }
    setError(null);
    onResult(bandForAge(ageFromBirth(month, year, now)));
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <PageWrap style={styles.page}>
            <View style={styles.card}>
              <Text style={styles.emoji}>🦉</Text>
              <Text style={styles.title}>{heading}</Text>
              <Text style={styles.sub}>{intro}</Text>

              <Text style={styles.label}>Month</Text>
              <View
                style={styles.monthGrid}
                accessibilityRole="radiogroup"
                accessibilityLabel="Birth month"
              >
                {MONTHS.map((name, index) => {
                  const value = index + 1;
                  const selected = month === value;
                  return (
                    <Pressable
                      key={name}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={name}
                      onPress={() => {
                        setMonth(value);
                        setError(null);
                      }}
                      style={({ pressed }) => [
                        styles.monthCell,
                        selected && styles.monthCellSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.monthText, selected && styles.monthTextSelected]}>
                        {MONTH_SHORT[index]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Year</Text>
              <TextInput
                value={yearText}
                onChangeText={(next) => {
                  setYearText(next.replace(/[^0-9]/g, '').slice(0, 4));
                  setError(null);
                }}
                placeholder="YYYY"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                maxLength={4}
                onSubmitEditing={submit}
                style={styles.yearInput}
                accessibilityLabel="Birth year, four digits"
              />

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue"
                onPress={submit}
                disabled={!ready}
                style={({ pressed }) => [
                  styles.primary,
                  (pressed || !ready) && styles.pressed,
                  !ready && styles.primaryDisabled,
                ]}
              >
                <Text style={styles.primaryText}>Continue</Text>
              </Pressable>

              <Text style={styles.why}>
                We ask this to show the right version of kalquira on this phone. Only your age group
                is kept on this device. Your birth date is not saved.
              </Text>
            </View>
          </PageWrap>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/**
 * Text for the screen that follows a "child" answer. It is neutral and asks for
 * a grown-up; it does not tell the person which age to enter. Exported so the
 * sign-in screen and the launch check show the same words.
 */
export function childHandoffText() {
  return 'kalquira is set up by a parent or guardian. Please hand this phone to them — they can finish setup in a minute. Until then nothing is collected, and there are no sign-in, purchases or outside links.';
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingTop: 20,
    paddingBottom: 30,
  },
  page: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    ...shadow,
  },
  emoji: {
    fontSize: 40,
    textAlign: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 8,
    textAlign: 'center',
  },
  sub: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 6,
    marginBottom: 16,
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
    marginTop: 8,
    marginBottom: 8,
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthCell: {
    width: '23%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingVertical: 11,
    alignItems: 'center',
  },
  monthCellSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  monthText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.ink,
  },
  monthTextSelected: {
    color: '#FFFFFF',
  },
  yearInput: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
    letterSpacing: 2,
  },
  error: {
    color: colors.bad,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '800',
    marginTop: 10,
    textAlign: 'center',
  },
  primary: {
    marginTop: 18,
    backgroundColor: colors.primary,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryDisabled: {
    opacity: 0.45,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.75,
  },
  why: {
    marginTop: 14,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
});
