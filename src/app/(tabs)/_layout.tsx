import { Tabs } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { colors } from '@/theme';

/** Emoji icons keep the tab bar dependency-free and readable for kids. */
function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={[styles.icon, focused ? styles.iconActive : styles.iconIdle]}>{glyph}</Text>;
}

/**
 * The four main sections. Games and class pages are pushed on top of this
 * navigator as full-screen stack routes, so the bar stays out of the way while
 * a child plays and is one back-tap away afterwards.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#7048E8',
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: styles.label,
        tabBarStyle: styles.bar,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Play',
          tabBarIcon: ({ focused }) => <TabIcon glyph="🎮" focused={focused} />,
          tabBarAccessibilityLabel: 'Play',
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progress',
          tabBarIcon: ({ focused }) => <TabIcon glyph="📈" focused={focused} />,
          tabBarAccessibilityLabel: 'Progress',
        }}
      />
      <Tabs.Screen
        name="rewards"
        options={{
          title: 'Rewards',
          tabBarIcon: ({ focused }) => <TabIcon glyph="🏆" focused={focused} />,
          tabBarAccessibilityLabel: 'Rewards',
        }}
      />
      <Tabs.Screen
        name="parent"
        options={{
          title: 'Parent',
          tabBarIcon: ({ focused }) => <TabIcon glyph="👨‍👩‍👧" focused={focused} />,
          tabBarAccessibilityLabel: 'Parent dashboard',
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.card,
    borderTopColor: colors.line,
    borderTopWidth: 1,
    paddingTop: 6,
    height: 62,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
  },
  icon: {
    fontSize: 20,
    lineHeight: 24,
  },
  iconActive: {
    opacity: 1,
  },
  iconIdle: {
    opacity: 0.55,
  },
});
