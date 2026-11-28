import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadow } from '@/theme';

/**
 * A small "prove you are an adult" prompt: two numbers a child is unlikely to
 * multiply quickly, answered in a text field.
 *
 * It is not authentication and is not meant to be — it is the standard
 * parental-gate pattern that stops a child who can read from tapping through to
 * a payment screen, a browser link or the account-creation flow. Real parent
 * actions inside a signed-in account stay behind the server-checked parent PIN
 * (`components/ParentGate`). This one deliberately works signed out, because it
 * is what gates the sign-up path itself.
 *
 * Mount it only while the challenge is needed (do not keep it mounted and flip
 * `visible`): a fresh mount is what produces a fresh question.
 */

type Challenge = { a: number; b: number; answer: number };

const makeChallenge = (): Challenge => {
  const a = 11 + Math.floor(Math.random() * 9); // 11–19
  const b = 4 + Math.floor(Math.random() * 6); // 4–9
  return { a, b, answer: a * b };
};

export function AdultChallenge({
  visible,
  onPass,
  onCancel,
  reason = 'Only a parent or guardian should continue.',
}: {
  visible: boolean;
  onPass: () => void;
  onCancel: () => void;
  reason?: string;
}) {
  const [challenge, setChallenge] = useState<Challenge>(makeChallenge);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (Number(value) === challenge.answer) {
      setValue('');
      setError(null);
      onPass();
      return;
    }
    setError('That answer is not right. Ask an adult to try again.');
    setChallenge(makeChallenge());
    setValue('');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.emoji}>👨‍👩‍👧</Text>
          <Text style={styles.title}>Parents only</Text>
          <Text style={styles.body}>{reason}</Text>
          <Text style={styles.question}>
            What is {challenge.a} × {challenge.b}?
          </Text>
          <TextInput
            value={value}
            onChangeText={(next) => {
              setValue(next.replace(/[^0-9]/g, '').slice(0, 4));
              setError(null);
            }}
            onSubmitEditing={submit}
            placeholder="Answer"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={4}
            style={styles.input}
            accessibilityLabel={`What is ${challenge.a} times ${challenge.b}?`}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Confirm the answer"
            onPress={submit}
            disabled={value.length === 0}
            style={({ pressed }) => [
              styles.primary,
              (pressed || value.length === 0) && styles.pressed,
            ]}
          >
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={onCancel}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 20, 40, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    alignItems: 'center',
    ...shadow,
  },
  emoji: {
    fontSize: 36,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 6,
    textAlign: 'center',
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  question: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 14,
  },
  input: {
    width: '100%',
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 20,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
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
    width: '100%',
    marginTop: 14,
    backgroundColor: colors.ink,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  link: {
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
});
