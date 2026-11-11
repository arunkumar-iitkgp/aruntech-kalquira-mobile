import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { AppState } from 'react-native';
import { freeActivitiesPerClass } from '@/config/firebase';
import { isOwnerEmail } from '@/config/owner';
import { CLASS_ACTIVITIES, type ActivityId } from '@/data/activities';
import { useAuth } from '@/lib/auth';
import { ENTITLEMENT_CACHE_KEY as CACHE_KEY } from '@/lib/storageKeys';
import type { Grade } from '@/theme';

/**
 * The ₹499 plan unlocks every class for a year. The server writes a `premium`
 * custom claim with an expiry, plus the older per-class `classAccess` claim for
 * accounts that bought a single class before this plan existed:
 *
 *   premium: true, premiumUntil: 1830000000000
 *   classAccess: { "2": 1830000000000 }
 *
 * Only the server can write claims, so the app just reads them from its signed
 * ID token.
 */
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BACKGROUND_RECHECK_MS = 60 * 1000;
/** Which free games have been played, per class, on this device. */
const TRIAL_KEY = 'kalquira.trial.v1';

export const CLASS_GRADES: Grade[] = [1, 2, 3, 4, 5];

export const freeActivitiesFor = (grade: Grade): ActivityId[] =>
  CLASS_ACTIVITIES[grade].slice(0, freeActivitiesPerClass);

export type ClassAccess = Partial<Record<Grade, number>>;

/**
 * A user can ask the owner for full access (or one class). `pending` awaits a
 * decision and `denied` means the owner said no; the user may ask again later.
 */
export type AccessRequestStatus = 'none' | 'pending' | 'denied';

type EntitlementState = {
  /** Classes with a running paid year; every class for the owner. */
  unlockedClasses: Grade[];
  /** Expiry timestamp for each class the server has granted. */
  classAccess: ClassAccess;
  /** The ₹499 plan: every class is open. */
  fullAccess: boolean;
  /** End of the full-access year; `null` while the plan is active with no end. */
  fullAccessUntil: number | null;
  checking: boolean;
  checkedAt: number | null;
  offline: boolean;
  error: string | null;
  /** The signed-in account is the app owner: always unlocked, always free. */
  owner: boolean;
  requestStatus: AccessRequestStatus;
  requestedAt: number | null;
  requestedGrade: Grade | null;
};

type EntitlementContextValue = EntitlementState & {
  /** Re-reads the signed token and returns the classes unlocked afterwards. */
  refresh: (force?: boolean) => Promise<Grade[]>;
  isUnlocked: (grade: Grade, activity: ActivityId) => boolean;
  isClassUnlocked: (grade: Grade) => boolean;
  classUntil: (grade: Grade) => number | null;
  freeActivities: (grade: Grade) => ActivityId[];
  /** Both free games of that class have been played, so the class has closed. */
  trialExhausted: (grade: Grade) => boolean;
  /** Remembers a free game as played. Replays do not use up another game. */
  markTrialPlayed: (grade: Grade, activity: ActivityId) => void;
};

const EMPTY_STATE: EntitlementState = {
  unlockedClasses: [],
  classAccess: {},
  fullAccess: false,
  fullAccessUntil: null,
  checking: false,
  checkedAt: null,
  offline: false,
  error: null,
  owner: false,
  requestStatus: 'none',
  requestedAt: null,
  requestedGrade: null,
};

const OWNER_STATE: EntitlementState = {
  unlockedClasses: CLASS_GRADES,
  classAccess: {},
  fullAccess: true,
  fullAccessUntil: null,
  checking: false,
  checkedAt: null,
  offline: false,
  error: null,
  owner: true,
  requestStatus: 'none',
  requestedAt: null,
  requestedGrade: null,
};

const EntitlementContext = createContext<EntitlementContextValue | null>(null);

const isFullActive = (premium: unknown, premiumUntil: number | null) =>
  premium === true && (premiumUntil === null || premiumUntil > Date.now());

const readClassAccess = (raw: unknown): ClassAccess => {
  const access: ClassAccess = {};
  if (!raw || typeof raw !== 'object') return access;

  for (const grade of CLASS_GRADES) {
    const until = (raw as Record<string, unknown>)[String(grade)];
    if (typeof until === 'number' && Number.isFinite(until)) access[grade] = until;
  }
  return access;
};

const unlockedFrom = (access: ClassAccess, fullAccess: boolean): Grade[] =>
  fullAccess
    ? [...CLASS_GRADES]
    : CLASS_GRADES.filter((grade) => (access[grade] ?? 0) > Date.now());

const readRequest = (
  raw: unknown,
): { status: AccessRequestStatus; at: number | null; grade: Grade | null } => {
  if (!raw || typeof raw !== 'object') return { status: 'none', at: null, grade: null };
  const claim = raw as { status?: unknown; at?: unknown; grade?: unknown };
  const status =
    claim.status === 'pending' || claim.status === 'denied' ? claim.status : 'none';
  const gradeNumber = Number(claim.grade);
  const grade =
    Number.isInteger(gradeNumber) && gradeNumber >= 1 && gradeNumber <= 5
      ? (gradeNumber as Grade)
      : null;
  return { status, at: typeof claim.at === 'number' ? claim.at : null, grade };
};

export function EntitlementProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const owner = isOwnerEmail(user?.email);
  const [state, setState] = useState<EntitlementState>(EMPTY_STATE);
  const [trial, setTrial] = useState<Record<string, ActivityId[]>>({});
  const lastCheckedRef = useRef(0);
  const lastUnlockedRef = useRef<Grade[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(TRIAL_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, ActivityId[]>;
        if (parsed && typeof parsed === 'object') setTrial(parsed);
      })
      .catch(() => {
        // A missing trial file just means no free game has been played yet.
      });
  }, []);

  const markTrialPlayed = useCallback((grade: Grade, activity: ActivityId) => {
    setTrial((previous) => {
      const used = previous[String(grade)] ?? [];
      if (used.includes(activity)) return previous;
      const next = { ...previous, [String(grade)]: [...used, activity] };
      AsyncStorage.setItem(TRIAL_KEY, JSON.stringify(next)).catch(() => {
        // In-memory is enough for this session; the class still locks.
      });
      return next;
    });
  }, []);

  const trialExhausted = useCallback(
    (grade: Grade) => {
      const used = trial[String(grade)] ?? [];
      const free = freeActivitiesFor(grade);
      return free.length > 0 && free.every((activity) => used.includes(activity));
    },
    [trial],
  );

  const refresh = useCallback(
    async (force = true): Promise<Grade[]> => {
      const current = user;
      if (!current) {
        lastUnlockedRef.current = [];
        setState(EMPTY_STATE);
        return [];
      }

      // The owner never pays and never waits on a network round-trip.
      if (owner) {
        lastCheckedRef.current = Date.now();
        lastUnlockedRef.current = [...CLASS_GRADES];
        setState({ ...OWNER_STATE, checkedAt: lastCheckedRef.current });
        return [...CLASS_GRADES];
      }

      setState((previous) => ({ ...previous, checking: true, error: null }));
      try {
        const token = await current.getIdTokenResult(force);
        const claims = token.claims as {
          premium?: unknown;
          premiumUntil?: unknown;
          classAccess?: unknown;
          accessRequest?: unknown;
        };
        const premiumUntil =
          typeof claims.premiumUntil === 'number' ? claims.premiumUntil : null;
        const fullAccess = isFullActive(claims.premium, premiumUntil);
        const classAccess = readClassAccess(claims.classAccess);
        const unlockedClasses = unlockedFrom(classAccess, fullAccess);
        const request = readRequest(claims.accessRequest);

        lastCheckedRef.current = Date.now();
        lastUnlockedRef.current = unlockedClasses;
        setState({
          unlockedClasses,
          classAccess,
          fullAccess,
          fullAccessUntil: fullAccess ? premiumUntil : null,
          checking: false,
          checkedAt: lastCheckedRef.current,
          offline: false,
          error: null,
          owner: false,
          requestStatus: request.status,
          requestedAt: request.at,
          requestedGrade: request.grade,
        });
        await AsyncStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            uid: current.uid,
            classAccess,
            fullAccess,
            fullAccessUntil: fullAccess ? premiumUntil : null,
            requestStatus: request.status,
            requestedAt: request.at,
            requestedGrade: request.grade,
            verifiedAt: lastCheckedRef.current,
          }),
        );
        return unlockedClasses;
      } catch (error) {
        // Offline: keep whatever access we already know about instead of
        // locking a paying family out of a game they opened on a bus.
        setState((previous) => ({
          ...previous,
          checking: false,
          offline: true,
          error: error instanceof Error ? error.message : 'Could not check your classes.',
        }));
        return lastUnlockedRef.current;
      }
    },
    [owner, user],
  );

  useEffect(() => {
    let alive = true;
    if (!user) {
      lastUnlockedRef.current = [];
      setState(EMPTY_STATE);
      return;
    }

    if (owner) {
      lastCheckedRef.current = Date.now();
      lastUnlockedRef.current = [...CLASS_GRADES];
      setState({ ...OWNER_STATE, checkedAt: lastCheckedRef.current });
      return;
    }

    const restore = async () => {
      try {
        const raw = await AsyncStorage.getItem(CACHE_KEY);
        if (!alive || !raw) return;
        const cached = JSON.parse(raw) as {
          uid?: string;
          classAccess?: unknown;
          fullAccess?: boolean;
          /** Older cache entries used this name for the same full pack. */
          legacyFullAccess?: boolean;
          fullAccessUntil?: number | null;
          requestStatus?: AccessRequestStatus;
          requestedAt?: number | null;
          requestedGrade?: Grade | null;
          verifiedAt?: number;
        };
        const fresh =
          typeof cached.verifiedAt === 'number' &&
          Date.now() - cached.verifiedAt < CACHE_TTL_MS;
        if (cached.uid !== user.uid || !fresh) return;

        const classAccess = readClassAccess(cached.classAccess);
        const cachedUntil =
          typeof cached.fullAccessUntil === 'number' ? cached.fullAccessUntil : null;
        // A cached plan can expire before the cache itself does.
        const fullAccess =
          (cached.fullAccess === true || cached.legacyFullAccess === true) &&
          (cachedUntil === null || cachedUntil > Date.now());
        const unlockedClasses = unlockedFrom(classAccess, fullAccess);
        lastUnlockedRef.current = unlockedClasses;
        setState({
          unlockedClasses,
          classAccess,
          fullAccess,
          fullAccessUntil: fullAccess ? cachedUntil : null,
          checking: false,
          checkedAt: cached.verifiedAt ?? null,
          offline: false,
          error: null,
          owner: false,
          requestStatus: cached.requestStatus ?? 'none',
          requestedAt: cached.requestedAt ?? null,
          requestedGrade: cached.requestedGrade ?? null,
        });
      } catch {
        // Ignore a corrupt cache; the live check below is the source of truth.
      }
    };

    restore().finally(() => {
      if (alive) void refresh(false);
    });

    return () => {
      alive = false;
    };
  }, [owner, user, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status !== 'active' || !user) return;
      if (Date.now() - lastCheckedRef.current < BACKGROUND_RECHECK_MS) return;
      // Force a fresh token so an owner approval or a payment made while the
      // app was in the background shows up on this return, not an hour later.
      void refresh(true);
    });
    return () => subscription.remove();
  }, [refresh, user]);

  const isUnlocked = useCallback(
    (grade: Grade, activity: ActivityId) =>
      owner ||
      state.unlockedClasses.includes(grade) ||
      // Both free games played: the class closes until it is bought.
      (!trialExhausted(grade) && freeActivitiesFor(grade).includes(activity)),
    [owner, state.unlockedClasses, trialExhausted],
  );

  const isClassUnlocked = useCallback(
    (grade: Grade) => owner || state.unlockedClasses.includes(grade),
    [owner, state.unlockedClasses],
  );

  const classUntil = useCallback(
    (grade: Grade) => {
      // The full-access plan covers every class with a single expiry.
      if (state.fullAccess) return state.fullAccessUntil;
      const until = state.classAccess[grade];
      return typeof until === 'number' && until > Date.now() ? until : null;
    },
    [state.classAccess, state.fullAccess, state.fullAccessUntil],
  );

  const value = useMemo(
    () => ({
      ...state,
      // Owner access is known locally, so it is true from the very first render.
      unlockedClasses: owner ? [...CLASS_GRADES] : state.unlockedClasses,
      owner,
      refresh,
      isUnlocked,
      isClassUnlocked,
      classUntil,
      freeActivities: freeActivitiesFor,
      trialExhausted,
      markTrialPlayed,
    }),
    [owner, state, refresh, isUnlocked, isClassUnlocked, classUntil, trialExhausted, markTrialPlayed],
  );

  return <EntitlementContext.Provider value={value}>{children}</EntitlementContext.Provider>;
}

export function useEntitlement(): EntitlementContextValue {
  const value = useContext(EntitlementContext);
  if (!value) throw new Error('useEntitlement must be used inside EntitlementProvider');
  return value;
}
