import { useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ParentGate } from '@/components/ParentGate';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import { isParentSessionUnlocked, subscribeParentSession } from '@/lib/parentPin';
import { useProgress } from '@/lib/progress';
import { clearTracingProgress } from '@/lib/tracingProgress';
import {
  classLabel,
  useChildren,
  type ChildGrade,
  type ChildProfile,
} from '@/lib/children';
import { classInfo, colors, shadow } from '@/theme';

const GRADES: ChildGrade[] = ['nursery', 1, 2, 3, 4, 5];

export default function ChildrenScreen() {
  const {
    children,
    activeId,
    canAdd,
    addChild,
    updateChild,
    switchChild,
    removeChild,
    maxProfiles,
    lockedChildIds,
  } = useChildren();
  const { forgetChild } = useProgress();
  const unlocked = useSyncExternalStore(
    subscribeParentSession,
    isParentSessionUnlocked,
    isParentSessionUnlocked,
  );
  const [newName, setNewName] = useState('');
  const [newGrade, setNewGrade] = useState<ChildGrade>(1);

  // Renaming, adding and deleting profiles changes who the app is for, so it
  // sits behind the same server-checked parent PIN as the Parent tab.
  if (!unlocked) {
    return (
      <Screen>
        <TopBar title="Children" subtitle="Parents only" />
        <ParentGate title="Parents only" />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        title="Children"
        subtitle={`Up to ${maxProfiles} profile${maxProfiles === 1 ? '' : 's'} on this plan`}
      />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <Text style={styles.intro}>
            Each child has their own stars, games, scores and time. Switching a profile switches
            everything on every screen.
          </Text>

          {children.map((child) => (
            <ChildCard
              key={child.id}
              child={child}
              active={child.id === activeId}
              locked={lockedChildIds.includes(child.id)}
              canDelete={children.length > 1}
              onUse={() => switchChild(child.id)}
              onSave={(patch) => updateChild(child.id, patch)}
              onDelete={() =>
                Alert.alert(
                  `Delete ${child.name}?`,
                  'This removes this child’s profile and their saved progress on this device. It cannot be undone.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        clearTracingProgress(child.id);
                        forgetChild(child.id);
                        removeChild(child.id);
                      },
                    },
                  ],
                )
              }
            />
          ))}

          {canAdd ? (
            <View style={styles.addCard}>
              <Text style={styles.addTitle}>Add a child</Text>
              <Text style={styles.addHint}>
                {maxProfiles - children.length} of {maxProfiles} profiles still free
              </Text>
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="Child’s name (e.g. Divyansh)"
                placeholderTextColor={colors.muted}
                maxLength={24}
                style={styles.input}
                accessibilityLabel="New child name"
              />
              <Text style={styles.gradeLabel}>Their class</Text>
              <View style={styles.gradeRow}>
                {GRADES.map((grade) => {
                  const chosen = newGrade === grade;
                  const color = grade === 'nursery' ? colors.primary : classInfo[grade].color;
                  const soft = grade === 'nursery' ? colors.primarySoft : classInfo[grade].soft;
                  return (
                    <Pressable
                      key={String(grade)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: chosen }}
                      accessibilityLabel={classLabel(grade)}
                      onPress={() => setNewGrade(grade)}
                      style={({ pressed }) => [
                        styles.gradeChip,
                        { backgroundColor: soft },
                        chosen && { borderColor: color, borderWidth: 2.5 },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.gradeChipText, { color }]}>
                        {grade === 'nursery' ? 'Nursery' : grade}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add this child"
                onPress={() => {
                  addChild(newName, newGrade);
                  setNewName('');
                  setNewGrade(1);
                }}
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              >
                <Text style={styles.addButtonText}>Add child</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.fullCard}>
              <Text style={styles.fullText}>
                {maxProfiles === 1
                  ? 'The Single class plan includes one child profile. A profile already on this device is kept but locked; the Family Pass opens two more profiles.'
                  : 'Three profiles are in use. Delete one to add another child, or rename an existing profile above.'}
              </Text>
            </View>
          )}
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

function ChildCard({
  child,
  active,
  locked,
  canDelete,
  onUse,
  onSave,
  onDelete,
}: {
  child: ChildProfile;
  active: boolean;
  locked: boolean;
  canDelete: boolean;
  onUse: () => void;
  onSave: (patch: { name?: string; grade?: ChildGrade }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(child.name);
  const [grade, setGrade] = useState<ChildGrade>(child.grade);

  const cleanName = name.trim();
  const dirty = cleanName !== child.name || grade !== child.grade;

  return (
    <View style={[styles.card, active && styles.cardActive]}>
      <View style={styles.cardHead}>
        <View style={[styles.avatar, active && styles.avatarActive]}>
          <Text style={[styles.avatarText, active && styles.avatarTextActive]}>
            {child.name.slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <View style={styles.cardHeadText}>
          <Text style={styles.cardName}>{child.name}</Text>
          <Text style={styles.cardGrade}>
            {classLabel(child.grade)}
            {active ? ' · active profile' : ''}
          </Text>
        </View>
        <View
          style={[
            styles.statePill,
            locked ? styles.statePillLocked : active ? styles.statePillOn : styles.statePillOff,
          ]}
        >
          <Text style={[styles.stateText, active && !locked && styles.stateTextOn]}>
            {locked ? 'Locked' : active ? 'Active' : 'Use'}
          </Text>
        </View>
      </View>

      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Child’s name"
        placeholderTextColor={colors.muted}
        maxLength={24}
        style={styles.input}
        accessibilityLabel={`Name for ${child.name}`}
      />

      <View style={styles.gradeRow}>
        {GRADES.map((entry) => {
          const chosen = grade === entry;
          const color = entry === 'nursery' ? colors.primary : classInfo[entry].color;
          const soft = entry === 'nursery' ? colors.primarySoft : classInfo[entry].soft;
          return (
            <Pressable
              key={String(entry)}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={classLabel(entry)}
              onPress={() => setGrade(entry)}
              style={({ pressed }) => [
                styles.gradeChip,
                { backgroundColor: soft },
                chosen && { borderColor: color, borderWidth: 2.5 },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.gradeChipText, { color }]}>
                {entry === 'nursery' ? 'Nursery' : entry}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actions}>
        {active || locked ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${child.name}`}
            onPress={onUse}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Play as {child.name}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Save ${child.name}`}
          disabled={!dirty || cleanName.length === 0}
          onPress={() => onSave({ name: cleanName, grade })}
          style={({ pressed }) => [
            styles.save,
            (!dirty || cleanName.length === 0) && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.saveText}>Save</Text>
        </Pressable>
      </View>

      {canDelete ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${child.name}`}
          onPress={onDelete}
          style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
        >
          <Text style={styles.deleteText}>Delete profile</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 30,
  },
  intro: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
    fontWeight: '600',
    marginBottom: 16,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 12,
    ...shadow,
  },
  cardActive: {
    borderColor: colors.primary,
    backgroundColor: '#FBF8FF',
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarActive: {
    backgroundColor: colors.primary,
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.ink,
  },
  avatarTextActive: {
    color: '#FFFFFF',
  },
  cardHeadText: {
    flex: 1,
  },
  cardName: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.ink,
  },
  cardGrade: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 1,
  },
  statePill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  statePillOn: {
    backgroundColor: colors.primary,
  },
  statePillOff: {
    backgroundColor: colors.bg,
  },
  statePillLocked: {
    backgroundColor: colors.goldSoft,
  },
  stateText: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.muted,
  },
  stateTextOn: {
    color: '#FFFFFF',
  },
  input: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingVertical: 11,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  gradeLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.muted,
    marginTop: 12,
  },
  gradeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  gradeChip: {
    minWidth: 46,
    height: 42,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeChipText: {
    fontSize: 13,
    fontWeight: '900',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  secondary: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: colors.bg,
  },
  secondaryText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.ink,
  },
  save: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: colors.ink,
    paddingVertical: 11,
    alignItems: 'center',
  },
  saveText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  disabled: {
    opacity: 0.45,
  },
  deleteLink: {
    marginTop: 12,
    alignSelf: 'flex-start',
  },
  deleteText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.bad,
  },
  addCard: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderStyle: 'dashed',
    padding: 16,
    marginTop: 4,
  },
  addTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.ink,
  },
  addHint: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 2,
    marginBottom: 10,
  },
  addButton: {
    marginTop: 14,
    borderRadius: 14,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    alignItems: 'center',
  },
  addButtonText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  fullCard: {
    backgroundColor: colors.goldSoft,
    borderRadius: 18,
    padding: 14,
    marginTop: 4,
  },
  fullText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.goldInk,
  },
  pressed: {
    opacity: 0.7,
  },
});
