import { Tabs } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { colors } from '@/theme';
import { useAgeMode } from '@/components/AgeGateGuard';
import { FloatingTabBar } from '@/components/FloatingTabBar';

/** Emoji icons keep the tab bar dependency-free and readable for kids. */
function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={[styles.icon, focused ? styles.iconActive : styles.iconIdle]}>{glyph}</Text>;
}

/**
 * The four main sections. Games and class pages are pushed on top of this
 * navigator as full-screen stack routes, so the bar stays out of the way while
 * a child plays and is one back-tap away afterwards.
 *
 * The bar floats above the page as a rounded capsule, drawn by
 * `FloatingTabBar` so it stays centred on every screen width. Screens add the
 * clearance from `useTabBarClearance()` to their scroll padding so their last
 * card can always be scrolled above it.
 */
export default function TabsLayout() {
  // The parent dashboard holds account and billing controls, so a child device
  // never shows it. A grown-up reaches setup from the child screen itself.
  const { childSafe } = useAgeMode();

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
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
      {childSafe ? null : (
        <Tabs.Screen
          name="parent"
          options={{
            title: 'Parent',
            tabBarIcon: ({ focused }) => <TabIcon glyph="👨‍👩‍👧" focused={focused} />,
            tabBarAccessibilityLabel: 'Parent dashboard',
          }}
        />
      )}
    </Tabs>
  );
}

const styles = StyleSheet.create({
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
