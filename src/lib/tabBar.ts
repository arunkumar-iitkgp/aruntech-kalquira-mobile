import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Measurements shared by the floating tab bar and every scrollable tab screen.
 * The bar is drawn by the navigator on top of the screen, so a screen cannot
 * measure it directly -- these constants keep the scroll padding and the bar's
 * own geometry in sync.
 */

/** Height of the capsule itself, excluding the device's bottom inset. */
export const TAB_BAR_HEIGHT = 64;

/** Gap between the capsule and the bottom safe-area edge. */
export const TAB_BAR_BOTTOM_GAP = 12;

/** Side margins that detach the capsule from the screen edges. */
export const TAB_BAR_SIDE_MARGIN = 16;

/** Widest the capsule ever gets, so it stays a capsule on tablets. */
export const TAB_BAR_MAX_WIDTH = 560;

/** Rounded corners of the capsule. */
export const TAB_BAR_RADIUS = 30;

/** Empty space kept below the last card so it scrolls clear of the capsule. */
const SCROLL_BREATHING_ROOM = 20;

/**
 * Distance from the bottom of a tab screen to the top of the floating bar,
 * plus a little breathing room. Content padded by this much always scrolls
 * above the bar, whatever the device's navigation mode is.
 */
export function tabBarClearance(bottomInset: number): number {
  return TAB_BAR_HEIGHT + TAB_BAR_BOTTOM_GAP + Math.max(0, bottomInset) + SCROLL_BREATHING_ROOM;
}

export function useTabBarClearance(): number {
  const insets = useSafeAreaInsets();
  return tabBarClearance(insets.bottom);
}
