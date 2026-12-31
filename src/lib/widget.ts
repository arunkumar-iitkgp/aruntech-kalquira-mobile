import { ACTIVITIES, type ActivityId } from '@/data/activities';
import type { Grade } from '@/theme';

/**
 * Android home screen widget state.
 *
 * Everything here is pure: the widget payload is formatted from plain numbers
 * and titles so it can be unit-tested without AsyncStorage, Firebase or native
 * code. The widget itself only ever shows a learning prompt, a streak and
 * progress counts — never a child's name, email or account id — because a home
 * screen is visible to anyone holding the phone.
 */
export type WidgetGrade = Grade | 'nursery';

export type WidgetActivity = {
  grade: Grade;
  activity: ActivityId;
} | null;

/** The shape written to Android storage and rendered by the RemoteViews layout. */
export type WidgetState = {
  version: 1;
  title: string;
  prompt: string;
  streak: string;
  progress: string;
  cta: string;
  /** `kalquira:///...` link opened when the widget is tapped. */
  deepLink: string;
  /**
   * Whole days of streak, so the native provider can pick a colour scheme
   * without parsing the `streak` label. Clamped, never trusted as-is.
   */
  streakDays: number;
  /** False on the signed-out card, which uses the neutral scheme. */
  signedIn: boolean;
  updatedAt: number;
};

/** The activity record fields the widget needs, without importing the provider. */
export type WidgetProgressMap = Record<
  string,
  Record<string, { stars?: number; day?: string; plays?: number } | undefined> | undefined
>;

export type WidgetSnapshot = {
  loggedIn: boolean;
  grade: WidgetGrade | null;
  lastActivity: WidgetActivity;
  todayActivities: number;
  todayStars: number;
  totalStars: number;
  streak: number;
  now?: number;
};

/** Shown when a signed-in child has not opened a game yet. */
export const WIDGET_EMPTY_PROMPT =
  "Ready to learn? Tap to start today's Math & English practice!";

/** Shown when nobody is signed in, so the widget never leaks a previous account. */
export const WIDGET_SIGNED_OUT_PROMPT =
  "Sign in to save stars, streaks and today's practice.";

export const WIDGET_SCHEME = 'kalquira';

/** Field limits keep a corrupted or over-long payload readable on the widget. */
export const WIDGET_LIMITS = {
  title: 48,
  prompt: 120,
  line: 64,
  cta: 32,
  deepLink: 160,
} as const;

export const EMPTY_STREAK: StreakState = { lastDay: '', count: 0 };

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type StreakState = {
  /** Local calendar day ("2026-11-28") of the latest practice. */
  lastDay: string;
  count: number;
};

/** Local calendar day, matching the `dayKey` the progress provider stores. */
export function widgetDayKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Moves a `YYYY-MM-DD` day by a number of local days, or "" when unreadable. */
export function shiftDay(day: string, days: number): string {
  if (!DAY_PATTERN.test(day)) return '';
  const [year, month, date] = day.split('-').map(Number);
  const shifted = new Date(year, month - 1, date + days);
  if (Number.isNaN(shifted.getTime())) return '';
  return widgetDayKey(shifted);
}

/** Collapses whitespace so a widget line can never wrap into an empty card. */
export function cleanWidgetText(value: unknown, max: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const text = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return fallback;
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

export const classLabel = (grade: WidgetGrade) =>
  grade === 'nursery' ? 'Nursery' : `Class ${grade}`;

/** The same route the home and class screens use for each game. */
export function activityRoute(grade: Grade, activity: ActivityId): string {
  if (activity === 'match') return `/match/${grade}`;
  if (activity === 'pictures') return `/picture-match/${grade}`;
  if (activity === 'sides-corners') return `/sides-corners/${grade}`;
  if (activity === 'shape-picker') return `/shape-picker/${grade}`;
  if (activity === 'compare' && grade <= 2) return `/compare/${grade}`;
  if (activity === 'hindi') return `/hindi/${grade}`;
  if (activity === 'reading') return `/reading/${grade}`;
  return `/quiz/${grade}/${activity}`;
}

/**
 * Where a tap should land. Signed-out taps go home so the login guard decides;
 * otherwise the last game (or the tracing screen for nursery) opens directly.
 */
export function widgetRoute(input: {
  loggedIn: boolean;
  grade: WidgetGrade | null;
  lastActivity: WidgetActivity;
}): string {
  if (!input.loggedIn) return '/';
  if (input.lastActivity) {
    return activityRoute(input.lastActivity.grade, input.lastActivity.activity);
  }
  if (input.grade === 'nursery') return '/tracing';
  return '/';
}

export function widgetDeepLink(route: string): string {
  const clean = cleanWidgetText(route, WIDGET_LIMITS.deepLink, '/');
  const path = clean.startsWith('/') ? clean : `/${clean}`;
  return `${WIDGET_SCHEME}://${path}`;
}

/** Only a Kalquira app link is allowed into the widget's tap intent. */
export function sanitizeWidgetDeepLink(value: unknown): string {
  const link = cleanWidgetText(value, WIDGET_LIMITS.deepLink);
  if (!link.startsWith(`${WIDGET_SCHEME}://`)) return widgetDeepLink('/');
  if (!/^kalquira:\/\/\/[A-Za-z0-9/_?=&.-]*$/.test(link)) return widgetDeepLink('/');
  return link;
}

function streakLabel(streak: number): string {
  const days = Math.max(0, Math.floor(Number(streak) || 0));
  if (days <= 0) return 'Start your streak today';
  return `🔥 ${days}-day streak`;
}

function progressLabel(snapshot: WidgetSnapshot): string {
  if (!snapshot.loggedIn) return 'Sign in to save progress';
  const activities = Math.max(0, Math.floor(Number(snapshot.todayActivities) || 0));
  const todayStars = Math.max(0, Math.floor(Number(snapshot.todayStars) || 0));
  const totalStars = Math.max(0, Math.floor(Number(snapshot.totalStars) || 0));

  if (activities > 0 || todayStars > 0) {
    const activityWord = activities === 1 ? 'activity' : 'activities';
    const starWord = todayStars === 1 ? 'star' : 'stars';
    return `${activities} ${activityWord} today · ${todayStars} ${starWord}`;
  }
  if (totalStars > 0) return `No practice today yet · ${totalStars} stars earned`;
  return 'No practice yet · 0 stars';
}

function promptFor(snapshot: WidgetSnapshot): string {
  if (!snapshot.loggedIn) return WIDGET_SIGNED_OUT_PROMPT;
  if (snapshot.grade === 'nursery' && !snapshot.lastActivity) {
    return 'Trace & Write · Nursery';
  }
  if (snapshot.lastActivity) {
    const { grade, activity } = snapshot.lastActivity;
    return `${ACTIVITIES[activity].title} · ${classLabel(grade)}`;
  }
  return WIDGET_EMPTY_PROMPT;
}

/** Builds the display strings and deep link the widget will render. */
export function formatWidgetState(snapshot: WidgetSnapshot): WidgetState {
  const route = widgetRoute(snapshot);
  return normalizeWidgetState({
    version: 1,
    title: snapshot.loggedIn
      ? snapshot.grade
        ? `kalquira · ${classLabel(snapshot.grade)}`
        : 'kalquira'
      : 'kalquira',
    prompt: promptFor(snapshot),
    streak: snapshot.loggedIn ? streakLabel(snapshot.streak) : 'Sign in to keep your streak',
    progress: progressLabel(snapshot),
    cta: snapshot.loggedIn
      ? snapshot.lastActivity || snapshot.grade === 'nursery'
        ? 'Continue practice'
        : 'Start practice'
      : 'Open Kalquira',
    deepLink: widgetDeepLink(route),
    streakDays: snapshot.loggedIn ? Math.max(0, Math.floor(Number(snapshot.streak) || 0)) : 0,
    signedIn: snapshot.loggedIn,
    updatedAt: snapshot.now ?? Date.now(),
  });
}

/** The safe card shown when the app has never written a payload. */
export function fallbackWidgetState(now = Date.now()): WidgetState {
  return {
    version: 1,
    title: 'kalquira',
    prompt: WIDGET_EMPTY_PROMPT,
    streak: 'Start your streak today',
    progress: 'No practice yet · 0 stars',
    cta: 'Start practice',
    deepLink: `${WIDGET_SCHEME}:///`,
    streakDays: 0,
    signedIn: false,
    updatedAt: now,
  };
}

/** Clamps every field and drops anything that is not a safe app link. */
export function normalizeWidgetState(state: Partial<WidgetState>): WidgetState {
  const fallback = fallbackWidgetState();
  const updatedAt =
    typeof state.updatedAt === 'number' && Number.isFinite(state.updatedAt)
      ? state.updatedAt
      : fallback.updatedAt;
  return {
    version: 1,
    title: cleanWidgetText(state.title, WIDGET_LIMITS.title, fallback.title),
    prompt: cleanWidgetText(state.prompt, WIDGET_LIMITS.prompt, fallback.prompt),
    streak: cleanWidgetText(state.streak, WIDGET_LIMITS.line, fallback.streak),
    progress: cleanWidgetText(state.progress, WIDGET_LIMITS.line, fallback.progress),
    cta: cleanWidgetText(state.cta, WIDGET_LIMITS.cta, fallback.cta),
    deepLink: sanitizeWidgetDeepLink(state.deepLink),
    streakDays:
      typeof state.streakDays === 'number' && Number.isFinite(state.streakDays)
        ? Math.min(9999, Math.max(0, Math.floor(state.streakDays)))
        : fallback.streakDays,
    signedIn: typeof state.signedIn === 'boolean' ? state.signedIn : fallback.signedIn,
    updatedAt,
  };
}

export function serializeWidgetState(state: WidgetState): string {
  return JSON.stringify(normalizeWidgetState(state));
}

/**
 * Reads a payload coming from native storage or a previous app version. Any
 * missing, malformed or hostile field degrades to the friendly fallback card
 * instead of making the widget blank or crashing the launcher.
 */
export function parseWidgetState(raw: string | null | undefined): WidgetState {
  if (!raw) return fallbackWidgetState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fallbackWidgetState();
    }
    return normalizeWidgetState(parsed as Partial<WidgetState>);
  } catch {
    return fallbackWidgetState();
  }
}

export function parseStreak(raw: unknown): StreakState {
  if (typeof raw !== 'string' || !raw) return { ...EMPTY_STREAK };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_STREAK };
    const value = parsed as Partial<StreakState>;
    const lastDay = typeof value.lastDay === 'string' && DAY_PATTERN.test(value.lastDay)
      ? value.lastDay
      : '';
    const count = Math.max(0, Math.floor(Number(value.count) || 0));
    return { lastDay, count };
  } catch {
    return { ...EMPTY_STREAK };
  }
}

/**
 * Advances a persisted streak.
 *
 * Practising on a new day right after the previous one extends the streak; a
 * missed day starts again at one. A day with no practice keeps yesterday's
 * streak visible (there is still time left in the day) but drops a streak that
 * is already older than that.
 */
export function nextStreak(
  previous: StreakState,
  today: string,
  practicedToday: boolean,
): StreakState {
  const safe = parseStreak(JSON.stringify(previous));
  const yesterday = shiftDay(today, -1);

  if (practicedToday) {
    if (safe.lastDay === today) return { lastDay: today, count: Math.max(1, safe.count) };
    if (safe.lastDay === yesterday) return { lastDay: today, count: safe.count + 1 };
    return { lastDay: today, count: 1 };
  }

  if (safe.lastDay === today || safe.lastDay === yesterday) return safe;
  return { lastDay: safe.lastDay, count: 0 };
}

/** Today's finished activities and stars, ignoring records from other days. */
export function summarizeToday(
  progress: WidgetProgressMap | null | undefined,
  day: string,
): { activities: number; stars: number } {
  let activities = 0;
  let stars = 0;
  if (!progress || typeof progress !== 'object') return { activities, stars };

  for (const grade of Object.values(progress)) {
    if (!grade || typeof grade !== 'object') continue;
    for (const record of Object.values(grade)) {
      if (!record || record.day !== day) continue;
      const recordStars = Math.max(0, Math.floor(Number(record.stars) || 0));
      const plays = Math.max(0, Math.floor(Number(record.plays) || 0));
      if (recordStars > 0 || plays > 0) activities += 1;
      stars += recordStars;
    }
  }
  return { activities, stars };
}
