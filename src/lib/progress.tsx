import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ActivityId } from '@/data/activities';
import { useChildren } from '@/lib/children';
import type { Grade } from '@/theme';

/**
 * Stars are earned per game, per day, per child. Each game gives up to three
 * stars, those three are gone at the player's next midnight, and the running
 * total on the home screen only ever grows.
 *
 * Everything here is keyed by child profile id, so two children on one account
 * never see each other's plays, scores, stars or time.
 */
export type ActivityRecord = {
  /** Stars earned today (0 once the day is over). */
  stars: number;
  bestPercent: number;
  plays: number;
  /** Local day ("2026-10-26") the stars above belong to. */
  day?: string;
  /** When the game was last finished, used to find "Continue". */
  updatedAt?: number;
};

export type ProgressMap = Record<string, Record<string, ActivityRecord>>;

/** Nursery time is tracked too, under the `nursery` key. */
export type ProgressGrade = Grade | 'nursery';

export type LastActivity = {
  grade: Grade;
  activity: ActivityId;
  at: number;
};

export type ChildProgress = {
  /** Every star ever earned, across all days. Never reset. */
  totalStars: number;
  activities: ProgressMap;
  /** Total time in games and tracing, and the same split by class. */
  playMs: number;
  playMsByGrade: Record<string, number>;
  last: LastActivity | null;
};

type Store = Record<string, ChildProgress>;

type ProgressContextValue = {
  ready: boolean;
  /** Today's key; it changes at midnight and re-renders every screen. */
  day: string;
  progress: ProgressMap;
  totalStars: number;
  lastActivity: LastActivity | null;
  playMs: number;
  record: (grade: Grade, activity: ActivityId, stars: number, percent: number) => void;
  /** Adds time spent in a game (or tracing) to the active child. */
  addPlayTime: (grade: ProgressGrade, ms: number) => void;
  /** Any child's record, for the parent dashboard. */
  stateFor: (childId: string | null) => ChildProgress;
  /** Drops a deleted profile's record from this device. */
  forgetChild: (childId: string) => void;
};

const STORAGE_KEY = 'kalquira.progress.v3';
const LEGACY_KEY = 'kalquira.progress.v2';
const LEGACY_V1_KEY = 'kalquira.progress.v1';
/** Long single sessions are ignored rather than trusted (app left open). */
const MAX_SESSION_MS = 2 * 60 * 60 * 1000;

const ProgressContext = createContext<ProgressContextValue | null>(null);

export const emptyChildProgress = (): ChildProgress => ({
  totalStars: 0,
  activities: {},
  playMs: 0,
  playMsByGrade: {},
  last: null,
});

const EMPTY_CHILD = emptyChildProgress();

/** Local calendar day, so the reset happens at the player's own midnight. */
export function dayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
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

/** Reads either old single-child layout and turns it into one child's record. */
async function loadLegacy(): Promise<ChildProgress | null> {
  const current = await AsyncStorage.getItem(LEGACY_KEY);
  if (current) {
    const parsed = JSON.parse(current) as Partial<ChildProgress> & { activities?: ProgressMap };
    if (parsed && typeof parsed === 'object') {
      return {
        totalStars: Number(parsed.totalStars) || 0,
        activities: parsed.activities ?? {},
        playMs: 0,
        playMsByGrade: {},
        last: null,
      };
    }
  }

  const first = await AsyncStorage.getItem(LEGACY_V1_KEY);
  if (!first) return null;
  const activities = JSON.parse(first) as ProgressMap;
  if (!activities || typeof activities !== 'object') return null;
  return {
    totalStars: legacyTotal(activities),
    activities,
    playMs: 0,
    playMsByGrade: {},
    last: null,
  };
}

export function ProgressProvider({ children }: { children: ReactNode }) {
  const { ready: childrenReady, activeChild } = useChildren();
  const [store, setStore] = useState<Store>({});
  const [ready, setReady] = useState(false);
  const [day, setDay] = useState(dayKey);
  const loadedRef = useRef(false);
  const activeIdRef = useRef<string | null>(activeChild?.id ?? null);

  // Kept in a ref so record/addPlayTime stay stable and always credit the
  // profile that is active when the call happens.
  useEffect(() => {
    activeIdRef.current = activeChild?.id ?? null;
  }, [activeChild?.id]);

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
    if (!childrenReady || loadedRef.current) return;
    loadedRef.current = true;
    let alive = true;

    async function load() {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Store;
        if (alive && parsed && typeof parsed === 'object') {
          const clean: Store = {};
          for (const [childId, entry] of Object.entries(parsed)) {
            if (!entry || typeof entry !== 'object') continue;
            clean[childId] = {
              totalStars: Number(entry.totalStars) || 0,
              activities: entry.activities ?? {},
              playMs: Number(entry.playMs) || 0,
              playMsByGrade: entry.playMsByGrade ?? {},
              last:
                entry.last && typeof entry.last === 'object' && typeof entry.last.at === 'number'
                  ? entry.last
                  : null,
            };
          }
          setStore(clean);
        }
        return;
      }

      // First run on this layout: the old device-wide progress belongs to the
      // profile that is active now, so nothing a family already earned is lost.
      const legacy = await loadLegacy().catch(() => null);
      const firstId = activeChild?.id;
      if (alive && legacy && firstId) setStore({ [firstId]: legacy });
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
  }, [activeChild?.id, childrenReady]);

  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store)).catch(() => {
      // Keep the in-memory progress even if persisting fails.
    });
  }, [ready, store]);

  const record = useCallback(
    (grade: Grade, activity: ActivityId, stars: number, percent: number) => {
      const childId = activeIdRef.current;
      if (!childId) return;

      setStore((previous) => {
        const current = previous[childId] ?? emptyChildProgress();
        const gradeKey = String(grade);
        const today = dayKey();
        const gradeProgress = current.activities[gradeKey] ?? {};
        const existing = gradeProgress[activity];

        // A record from an earlier day counts as zero: the daily stars are new.
        const todayStars = existing?.day === today ? existing.stars : 0;
        const bestToday = Math.max(todayStars, stars);
        const gained = bestToday - todayStars;

        return {
          ...previous,
          [childId]: {
            ...current,
            totalStars: current.totalStars + gained,
            activities: {
              ...current.activities,
              [gradeKey]: {
                ...gradeProgress,
                [activity]: {
                  stars: bestToday,
                  day: today,
                  bestPercent: Math.max(existing?.bestPercent ?? 0, Math.round(percent * 100)),
                  plays: (existing?.plays ?? 0) + 1,
                  updatedAt: Date.now(),
                },
              },
            },
            last: { grade, activity, at: Date.now() },
          },
        };
      });
    },
    [],
  );

  const addPlayTime = useCallback((grade: ProgressGrade, ms: number) => {
    const childId = activeIdRef.current;
    if (!childId) return;
    const elapsed = Math.max(0, Math.min(MAX_SESSION_MS, Math.round(ms)));
    if (elapsed < 1000) return;

    setStore((previous) => {
      const current = previous[childId] ?? emptyChildProgress();
      const key = String(grade);
      return {
        ...previous,
        [childId]: {
          ...current,
          playMs: current.playMs + elapsed,
          playMsByGrade: {
            ...current.playMsByGrade,
            [key]: (current.playMsByGrade[key] ?? 0) + elapsed,
          },
        },
      };
    });
  }, []);

  const stateFor = useCallback(
    (childId: string | null) => (childId ? (store[childId] ?? EMPTY_CHILD) : EMPTY_CHILD),
    [store],
  );

  const forgetChild = useCallback((childId: string) => {
    setStore((previous) => {
      if (!(childId in previous)) return previous;
      const next = { ...previous };
      delete next[childId];
      return next;
    });
  }, []);

  const active = activeChild?.id ? (store[activeChild.id] ?? EMPTY_CHILD) : EMPTY_CHILD;

  const value = useMemo(
    () => ({
      ready,
      day,
      progress: active.activities,
      totalStars: active.totalStars,
      lastActivity: active.last,
      playMs: active.playMs,
      record,
      addPlayTime,
      stateFor,
      forgetChild,
    }),
    [
      ready,
      day,
      active.activities,
      active.totalStars,
      active.last,
      active.playMs,
      record,
      addPlayTime,
      stateFor,
      forgetChild,
    ],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext);
  if (!value) throw new Error('useProgress must be used inside ProgressProvider');
  return value;
}

/**
 * Counts the time a child spends on one game screen. Call it once at the top of
 * a game; the time is credited to the active child when the screen closes.
 */
export function useActivityTimer(grade: ProgressGrade) {
  const { addPlayTime } = useProgress();

  useEffect(() => {
    const startedAt = Date.now();
    return () => {
      addPlayTime(grade, Date.now() - startedAt);
    };
  }, [addPlayTime, grade]);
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
