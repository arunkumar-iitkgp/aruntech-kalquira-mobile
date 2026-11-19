import { Tabs } from 'expo-router';
import { Platform, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import {
  TAB_BAR_BOTTOM_GAP,
  TAB_BAR_HEIGHT,
  TAB_BAR_RADIUS,
  TAB_BAR_SIDE_MARGIN,
} from '@/lib/tabBar';

/** Emoji icons keep the tab bar dependency-free and readable for kids. */
function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={[styles.icon, focused ? styles.iconActive : styles.iconIdle]}>{glyph}</Text>;
}

/**
 * The four main sections. Games and class pages are pushed on top of this
 * navigator as full-screen stack routes, so the bar stays out of the way while
 * a child plays and is one back-tap away afterwards.
 *
 * The bar floats above the page as a rounded capsule. Screens add the clearance
 * from `useTabBarClearance()` to their scroll padding so their last card can
 * always be scrolled above it.
 */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Full-width minus the side margins on a phone; capped and centred on a
  // tablet so the capsule still sits inside the page content.
  const barWidth = Math.min(width - TAB_BAR_SIDE_MARGIN * 2, 560);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#7048E8',
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: styles.label,
        tabBarStyle: [
          styles.bar,
          {
            // Absolute positioning takes the bar out of the layout, leaving the
            // page full-height behind it. The safe-area inset is added to the
            // bottom offset, so the capsule clears the Android navigation bar
            // and the iOS home indicator whether the system bars are shown or
            // hidden.
            bottom: insets.bottom + TAB_BAR_BOTTOM_GAP,
            width: barWidth,
            left: (width - barWidth) / 2,
          },
        ],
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
    position: 'absolute',
    height: TAB_BAR_HEIGHT,
    backgroundColor: colors.card,
    borderTopWidth: 0,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 6,
    borderRadius: TAB_BAR_RADIUS,
    // Sits above page content on every platform, including Android, where
    // elevation also draws the shadow.
    zIndex: 20,
    elevation: 12,
    shadowColor: '#0B1B33',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: Platform.OS === 'android' ? 0 : 0.16,
    shadowRadius: 18,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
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
