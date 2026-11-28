import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import KalquiraWidget from '../../modules/kalquira-widget';
import {
  EMPTY_STREAK,
  formatWidgetState,
  nextStreak,
  parseStreak,
  serializeWidgetState,
  summarizeToday,
  widgetDayKey,
  type StreakState,
  type WidgetActivity,
  type WidgetGrade,
  type WidgetProgressMap,
} from '@/lib/widget';

/**
 * Pushes the active child's learning state to the Android home screen widget.
 *
 * Only Android calls the native module; iOS and web resolve it to null and this
 * file becomes a no-op there. Every failure is swallowed because the widget is
 * a convenience, never a reason to interrupt a lesson.
 */
const STREAK_PREFIX = 'kalquira.widget.streak.v1';
const streakKey = (childId: string) => `${STREAK_PREFIX}.${childId}`;

/** Last content written, so foregrounding does not rewrite an unchanged card. */
let lastContent: string | null = null;

export type WidgetSyncInput = {
  loggedIn: boolean;
  childId: string | null;
  grade: WidgetGrade | null;
  lastActivity: WidgetActivity;
  progress: WidgetProgressMap | null;
  totalStars: number;
  today?: string;
};

async function readStreak(childId: string): Promise<StreakState> {
  const raw = await AsyncStorage.getItem(streakKey(childId)).catch(() => null);
  return parseStreak(raw);
}

async function storeStreak(childId: string, streak: StreakState): Promise<void> {
  await AsyncStorage.setItem(streakKey(childId), JSON.stringify(streak)).catch(() => {
    // A lost streak is cosmetic; the next sync recalculates it from today.
  });
}

export async function syncAndroidWidget(input: WidgetSyncInput): Promise<void> {
  if (Platform.OS !== 'android' || !KalquiraWidget) return;

  try {
    const today = input.today ?? widgetDayKey();
    const { activities, stars } = summarizeToday(input.progress, today);
    const practicedToday = activities > 0 || stars > 0;

    let streak = EMPTY_STREAK;
    if (input.loggedIn && input.childId) {
      const previous = await readStreak(input.childId);
      streak = nextStreak(previous, today, practicedToday);
      if (streak.lastDay !== previous.lastDay || streak.count !== previous.count) {
        await storeStreak(input.childId, streak);
      }
    }

    const state = formatWidgetState({
      loggedIn: input.loggedIn,
      grade: input.grade,
      lastActivity: input.lastActivity,
      todayActivities: activities,
      todayStars: stars,
      totalStars: input.totalStars,
      streak: streak.count,
    });
    const payload = serializeWidgetState(state);
    const content = [
      state.title,
      state.prompt,
      state.streak,
      state.progress,
      state.cta,
      state.deepLink,
    ].join('|');

    if (content === lastContent) {
      // Same card: just ask the launcher to repaint, e.g. after a resize.
      await KalquiraWidget.refresh();
      return;
    }

    lastContent = content;
    await KalquiraWidget.setState(payload);
  } catch {
    // Widget sync must never break the app, and the next change retries it.
  }
}
