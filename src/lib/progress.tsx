import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ActivityId } from '@/data/activities';
import type { Grade } from '@/theme';

/**
 * Stars are earned per game, per day. Each game gives up to three stars, those
 * three are gone at the player's next midnight, and the running total on the
 * home screen only ever grows: three today plus three tomorrow is six.
 */
export type ActivityRecord = {
  /** Stars earned today (0 once the day is over). */
  stars: number;
  bestPercent: number;
  plays: number;
  /** Local day ("2026-10-26") the stars above belong to. */
  day?: string;
};

export type ProgressMap = Record<string, Record<string, ActivityRecord>>;

type ProgressState = {
  /** Every star ever earned, across all days. Never reset. */
  totalStars: number;
  activities: ProgressMap;
};

type ProgressContextValue = {
  ready: boolean;
  /** Today's key; it changes at midnight and re-renders every screen. */
  day: string;
  progress: ProgressMap;
  totalStars: number;
  record: (grade: Grade, activity: ActivityId, stars: number, percent: number) => void;
};

const STORAGE_KEY = 'kalquira.progress.v2';
const LEGACY_KEY = 'kalquira.progress.v1';
const ProgressContext = createContext<ProgressContextValue | null>(null);

/** Local calendar day, so the reset happens at the player's own midnight. */
export function dayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

const emptyState: ProgressState = { totalStars: 0, activities: {} };

function persist(state: ProgressState) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {
    // Keep the in-memory progress even if persisting fails.
  });
}

/** Sum of every star stored, used once when upgrading the old layout. */
function legacyTotal(activities: ProgressMap) {
  let total = 0;
  for (const grade of Object.values(activities)) {
    for (const record of Object.values(grade ?? {})) {
      total += record?.stars ?? 0;
    }
  }
  return total;
}

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ProgressState>(emptyState);
  const [ready, setReady] = useState(false);
  const [day, setDay] = useState(dayKey);

  // Stars belong to the day they were earned, so an app left open overnight has
  // to notice the date change: check on every minute and whenever it comes back
  // to the foreground, then let the new value re-render the screens.
  useEffect(() => {
    const sync = () => {
      const current = dayKey();
      setDay((previous) => (previous === current ? previous : current));
    };

    const timer = setInterval(sync, 60_000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync();
    });

    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let alive = true;

    async function load() {
      const current = await AsyncStorage.getItem(STORAGE_KEY);
      if (current) {
        const parsed = JSON.parse(current) as Partial<ProgressState>;
        if (alive && parsed && typeof parsed === 'object') {
          setState({
            totalStars: Number(parsed.totalStars) || 0,
            activities: parsed.activities ?? {},
          });
        }
        return;
      }

      // First run on this layout: keep the stars earned under the old format.
      const legacy = await AsyncStorage.getItem(LEGACY_KEY);
      if (!legacy) return;

      const activities = JSON.parse(legacy) as ProgressMap;
      if (!alive || !activities || typeof activities !== 'object') return;
      const upgraded: ProgressState = { totalStars: legacyTotal(activities), activities };
      setState(upgraded);
      persist(upgraded);
    }

    load()
      .catch(() => {
        // Progress is a nice-to-have; start fresh if storage is unavailable.
      })
      .finally(() => {
        if (alive) setReady(true);
      });

    return () => {
      alive = false;
    };
  }, []);

  const record = useCallback(
    (grade: Grade, activity: ActivityId, stars: number, percent: number) => {
      setState((previous) => {
        const gradeKey = String(grade);
        const day = dayKey();
        const gradeProgress = previous.activities[gradeKey] ?? {};
        const existing = gradeProgress[activity];

        // A record from an earlier day counts as zero: the daily stars are new.
        const todayStars = existing?.day === day ? existing.stars : 0;
        const bestToday = Math.max(todayStars, stars);
        const gained = bestToday - todayStars;

        const next: ProgressState = {
          totalStars: previous.totalStars + gained,
          activities: {
            ...previous.activities,
            [gradeKey]: {
              ...gradeProgress,
              [activity]: {
                stars: bestToday,
                day,
                bestPercent: Math.max(existing?.bestPercent ?? 0, Math.round(percent * 100)),
                plays: (existing?.plays ?? 0) + 1,
              },
            },
          },
        };

        persist(next);
        return next;
      });
    },
    [],
  );

  const value = useMemo(
    () => ({ ready, day, progress: state.activities, totalStars: state.totalStars, record }),
    [ready, day, state, record],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext);
  if (!value) throw new Error('useProgress must be used inside ProgressProvider');
  return value;
}

/** The record for one game, with yesterday's stars already dropped to zero. */
export function getActivityRecord(
  progress: ProgressMap,
  grade: Grade,
  activity: ActivityId,
): ActivityRecord | undefined {
  const record = progress[String(grade)]?.[activity];
  if (!record) return undefined;
  if (record.day !== dayKey()) return { ...record, stars: 0 };
  return record;
}
