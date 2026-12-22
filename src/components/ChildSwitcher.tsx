import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAgeMode } from '@/components/AgeGateGuard';
import { classLabel, useChildren } from '@/lib/children';
import { colors, shadow } from '@/theme';

/**
 * The profiles on this account, as tappable chips. Switching here changes the
 * active child for the whole app, so every screen shows that child's record.
 * Tapping the profile that is already active opens the profile screen, where
 * the child's name and class can be edited or another child picked.
 */
export function ChildSwitcher({ subtitle = 'Playing as' }: { subtitle?: string }) {
  const router = useRouter();
  const { childSafe } = useAgeMode();
  const { children, activeId, switchChild, canAdd, ready, lockedChildIds } = useChildren();

  if (!ready || children.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={styles.kicker}>{subtitle.toUpperCase()}</Text>
        {childSafe ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Manage child profiles"
            onPress={() => router.push('/children')}
            style={({ pressed }) => [styles.manage, pressed && styles.pressed]}
          >
            <Text style={styles.manageText}>{canAdd ? '+ Add child' : 'Manage'}</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {children.map((child) => {
          const active = child.id === activeId;
          const locked = lockedChildIds.includes(child.id);
          return (
            <Pressable
              key={child.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: locked }}
              accessibilityLabel={`${child.name}, ${classLabel(child.grade)}${
                active
                  ? ', selected. Opens the profile screen to edit or switch'
                  : locked
                    ? ', locked on the Single class plan'
                    : ''
              }`}
              onPress={() => {
                if (locked) {
                  if (!childSafe) router.push('/paywall');
                  return;
                }
                // The active profile is already the child being played as, so
                // its tap goes to the profile screen instead of doing nothing.
                // Child mode keeps that parent-only screen shut.
                if (active) {
                  if (!childSafe) router.push('/children');
                  return;
                }
                switchChild(child.id);
              }}
              style={({ pressed }) => [
                styles.chip,
                active && styles.chipActive,
                locked && styles.chipLocked,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.avatar, active && styles.avatarActive]}>
                <Text style={[styles.avatarText, active && styles.avatarTextActive]}>
                  {child.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={styles.chipText}>
                <Text
                  style={[styles.name, active && styles.nameActive, locked && styles.nameLocked]}
                  numberOfLines={1}
                >
                  {locked ? '🔒 ' : ''}
                  {child.name}
                  {active ? ' ✎' : ''}
                </Text>
                <Text
                  style={[styles.grade, active && styles.gradeActive, locked && styles.nameLocked]}
                  numberOfLines={1}
                >
                  {locked ? 'Family Pass only' : classLabel(child.grade)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 18,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: colors.muted,
  },
  manage: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  manageText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.primary,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
    ...shadow,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  chipLocked: {
    opacity: 0.65,
    borderStyle: 'dashed',
  },
  nameLocked: {
    color: colors.muted,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarActive: {
    backgroundColor: colors.primary,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
  },
  avatarTextActive: {
    color: '#FFFFFF',
  },
  chipText: {
    maxWidth: 110,
  },
  name: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.ink,
  },
  nameActive: {
    color: colors.primary,
  },
  grade: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 1,
  },
  gradeActive: {
    color: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
});
