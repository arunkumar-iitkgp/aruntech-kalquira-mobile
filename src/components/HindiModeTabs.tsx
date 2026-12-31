import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';

export type HindiMode = 'letters' | 'match' | 'pick';

const MODES: { id: HindiMode; label: string }[] = [
  { id: 'letters', label: 'Letters' },
  { id: 'match', label: 'Picture match' },
  { id: 'pick', label: 'Pick letter' },
];

/** Switches between the Varnamala questions and the two picture modes. */
export function HindiModeTabs({
  mode,
  onChange,
  accent,
  soft,
}: {
  mode: HindiMode;
  onChange: (mode: HindiMode) => void;
  accent: string;
  soft: string;
}) {
  return (
    <View style={styles.row}>
      {MODES.map((item) => {
        const active = item.id === mode;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
            onPress={() => onChange(item.id)}
            style={({ pressed }) => [
              styles.tab,
              active && { backgroundColor: soft, borderColor: accent },
              pressed && styles.pressed,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[styles.label, active && { color: accent, fontWeight: '900' }]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 6,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.muted,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
});
