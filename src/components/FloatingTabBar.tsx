import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, shadow } from '@/theme';
import {
  TAB_BAR_BOTTOM_GAP,
  TAB_BAR_HEIGHT,
  TAB_BAR_MAX_WIDTH,
  TAB_BAR_RADIUS,
  TAB_BAR_SIDE_MARGIN,
} from '@/lib/tabBar';

const ACTIVE_COLOR = colors.primary;

/**
 * The floating capsule that replaces the default tab bar.
 *
 * The navigator's own bar anchors itself to the start/end edges, which made the
 * capsule sit against the left on some widths. Rendering the bar ourselves keeps
 * it dead-centre: the outer layer spans the full screen width and centres its
 * child, and the pill itself is a row of evenly spaced tabs capped at a readable
 * width on tablets. Floating geometry, shadow and safe-area offset are unchanged.
 */
export function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.layer, { bottom: insets.bottom + TAB_BAR_BOTTOM_GAP }]}
    >
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key] ?? {};
          const focused = state.index === index;
          const tint = focused ? ACTIVE_COLOR : colors.muted;
          const label = options?.title ?? route.name;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
              onPress={onPress}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              {options?.tabBarIcon?.({ focused, color: tint, size: 20 })}
              <Text numberOfLines={1} style={[styles.label, { color: tint }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Full-width layer: the pill inside is what gets the margins, so the bar is
  // always centred whatever the device width is.
  layer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: TAB_BAR_SIDE_MARGIN,
    zIndex: 20,
  },
  bar: {
    width: '100%',
    maxWidth: TAB_BAR_MAX_WIDTH,
    height: TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: colors.card,
    borderRadius: TAB_BAR_RADIUS,
    paddingVertical: 8,
    paddingHorizontal: 6,
    elevation: 12,
    shadowColor: shadow.shadowColor,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: Platform.OS === 'android' ? 0 : 0.16,
    shadowRadius: 18,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 2,
    borderRadius: 20,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.6,
  },
});
