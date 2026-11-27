import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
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
import { paymentServerUrl } from '@/config/firebase';
import { isOwnerEmail } from '@/config/owner';
import { CLASS_ACTIVITIES, type ActivityId } from '@/data/activities';
import { useAuth } from '@/lib/auth';
import { firebaseDb } from '@/lib/firebase';
import { fetchWithTimeout } from '@/lib/network';
import { ENTITLEMENT_CACHE_KEY } from '@/lib/storageKeys';
import {
  FREE_DAILY_LIMIT,
  MAX_PROFILES,
  planIncludesNursery,
  TRIAL_DAYS,
  type PlanId,
} from '@/lib/billing/catalog';
import type { Grade } from '@/theme';

/**
 * The app reads its own `entitlements/{uid}` Firestore document, written only
 * by the server. The stored document has both the raw purchase history and the
 * resolved entitlement; this module mirrors the server's resolution rules so
 * plan, trial and daily allowance keep working offline.
 *
 * Resolution priority: lifetime > family_annual > single_annual > trial > free.
 * Durations are never stacked. The reverse trial lasts TRIAL_DAYS from the
 * recorded start and allows three activity starts per day (Asia/Kolkata). Once
 * it ends without a paid plan, every class, Nursery and game is locked and the
 * app sends the parent to the plan chooser.
 */
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BACKGROUND_RECHECK_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const CLASS_GRADES: Grade[] = [1, 2, 3, 4, 5];

export type EntitlementStatus =
  | 'trial'
  | 'active'
  | 'grace'
  | 'expired'
  | 'refunded'
  | 'blocked';

export type AccessRequestStatus = 'none' | 'pending' | 'denied';

export type ChildClass = Grade | 'nursery';

export type EntitlementProfile = {
  id: string;
  name: string;
  class: ChildClass;
};

export type EntitlementRecord = {
  uid: string;
  profiles: EntitlementProfile[];
  plan: PlanId;
  status: EntitlementStatus;
  classes: number[];
  source: string;
  purchasedAt: string | null;
  expiresAt: string | null;
  graceUntil: string | null;
  trial: { startedAt: string; endsAt: string } | null;
  allowance: { date: string; used: number; limit: number; keys?: string[] };
  lastVerifiedAt: string | null;
  nursery?: boolean;
  nurseryUntil?: string | null;
  maxProfiles?: number;
  accessRequest?: {
    status?: AccessRequestStatus;
    at?: number;
    grade?: number | null;
    plan?: 'full' | 'class';
  } | null;
  purchases?: unknown[];
};

export type ClassAccess = Partial<Record<Grade, number>>;

type Allowance = {
  date: string;
  used: number;
  limit: number;
  keys: string[];
};

type EntitlementState = {
  plan: PlanId;
  status: EntitlementStatus;
  /** Classes the plan opens without the daily allowance. Empty on free. */
  classes: Grade[];
  nursery: boolean;
  source: string;
  purchasedAt: number | null;
  expiresAt: number | null;
  graceUntil: number | null;
  trialStartedAt: number | null;
  trialEndsAt: number | null;
  trialActive: boolean;
  /** The three-day trial has run out and no paid plan replaced it. */
  trialExpired: boolean;
  /** Every class, Nursery and game is shut: no paid plan and no trial left. */
  locked: boolean;
  /** Whole days left in the reverse trial; 0 when not on a trial. */
  trialDaysLeft: number;
  allowance: Allowance;
  allowanceRemaining: number;
  maxProfiles: number;
  /** Classes with unlimited access (paid or trial); empty for the free plan. */
  unlockedClasses: Grade[];
  classAccess: ClassAccess;
  traceUnlocked: boolean;
  traceUntil: number | null;
  fullAccess: boolean;
  fullAccessUntil: number | null;
  checking: boolean;
  checkedAt: number | null;
  offline: boolean;
  error: string | null;
  owner: boolean;
  requestStatus: AccessRequestStatus;
  requestedAt: number | null;
  requestedGrade: Grade | null;
};

/** What one refresh found: the paid classes and Nursery. */
export type EntitlementSnapshot = { classes: Grade[]; trace: boolean };

type EntitlementContextValue = EntitlementState & {
  /** Re-reads the record from Firestore/Play and reports what is unlocked. */
  refresh: (force?: boolean) => Promise<EntitlementSnapshot>;
  isUnlocked: (grade: Grade, activity: ActivityId) => boolean;
  isClassUnlocked: (grade: Grade) => boolean;
  classUntil: (grade: Grade) => number | null;
  freeActivities: (grade: Grade) => ActivityId[];
  /** The free plan's three daily activity starts are used up. */
  trialExhausted: (grade: Grade) => boolean;
  /** Remembers a free activity; replays in the same day are free. */
  markTrialPlayed: (grade: Grade, activity: ActivityId) => void;
  /** Mirrors the device's child profiles into the server record. */
  syncProfiles: (profiles: EntitlementProfile[]) => void;
};

const EMPTY_ALLOWANCE = (): Allowance => ({
  date: todayKey(),
  used: 0,
  limit: FREE_DAILY_LIMIT,
  keys: [],
});

const EMPTY_STATE: EntitlementState = {
  plan: 'free',
  status: 'active',
  classes: [],
  nursery: false,
  source: 'none',
  purchasedAt: null,
  expiresAt: null,
  graceUntil: null,
  trialStartedAt: null,
  trialEndsAt: null,
  trialActive: false,
  trialExpired: false,
  locked: false,
  trialDaysLeft: 0,
  allowance: EMPTY_ALLOWANCE(),
  allowanceRemaining: FREE_DAILY_LIMIT,
  maxProfiles: MAX_PROFILES,
  unlockedClasses: [],
  classAccess: {},
  traceUnlocked: false,
  traceUntil: null,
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
  ...EMPTY_STATE,
  plan: 'lifetime',
  status: 'active',
  classes: CLASS_GRADES,
  nursery: true,
  source: 'owner',
  maxProfiles: MAX_PROFILES,
  unlockedClasses: CLASS_GRADES,
  traceUnlocked: true,
  fullAccess: true,
  owner: true,
};

const EntitlementContext = createContext<EntitlementContextValue | null>(null);

/** The allowance day is the Indian calendar day, matching the server. */
export function todayKey(at = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));
}

const toMs = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const isPlan = (value: unknown): value is PlanId =>
  value === 'free' ||
  value === 'trial' ||
  value === 'single_annual' ||
  value === 'family_annual' ||
  value === 'lifetime';

const isStatus = (value: unknown): value is EntitlementStatus =>
  value === 'trial' ||
  value === 'active' ||
  value === 'grace' ||
  value === 'expired' ||
  value === 'refunded' ||
  value === 'blocked';

const isGrade = (value: unknown): value is Grade =>
  value === 1 || value === 2 || value === 3 || value === 4 || value === 5;

const readClass = (value: unknown): ChildClass =>
  value === 'nursery' ? 'nursery' : isGrade(value) ? value : 1;

const normaliseProfiles = (raw: unknown): EntitlementProfile[] => {
  if (!Array.isArray(raw)) return [];
  const profiles: EntitlementProfile[] = [];
  // Collect valid profiles until the cap: a malformed entry must not consume
  // one of the child slots.
  for (const entry of raw.slice(0, MAX_PROFILES * 4)) {
    if (!entry || typeof entry !== 'object') continue;
    const profile = entry as Partial<EntitlementProfile> & { grade?: unknown };
    if (typeof profile.id !== 'string' || !profile.id) continue;
    profiles.push({
      id: profile.id,
      name: typeof profile.name === 'string' ? profile.name.slice(0, 24) : 'Child',
      class: readClass(profile.class ?? profile.grade),
    });
    if (profiles.length >= MAX_PROFILES) break;
  }
  return profiles;
};

const normaliseRecord = (raw: unknown): EntitlementRecord | null => {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<EntitlementRecord>;
  if (typeof value.uid !== 'string' || !value.uid) return null;
  const trial =
    value.trial && typeof value.trial === 'object'
      ? {
          startedAt: String(value.trial.startedAt ?? ''),
          endsAt: String(value.trial.endsAt ?? ''),
        }
      : null;
  const allowance =
    value.allowance && typeof value.allowance === 'object'
      ? {
          date: String(value.allowance.date ?? todayKey()),
          used: Math.max(0, Number(value.allowance.used) || 0),
          limit: Math.max(1, Number(value.allowance.limit) || FREE_DAILY_LIMIT),
          keys: Array.isArray(value.allowance.keys)
            ? value.allowance.keys.map(String)
            : [],
        }
      : EMPTY_ALLOWANCE();

  return {
    uid: value.uid,
    profiles: normaliseProfiles(value.profiles),
    plan: isPlan(value.plan) ? value.plan : 'free',
    status: isStatus(value.status) ? value.status : 'active',
    classes: Array.isArray(value.classes)
      ? value.classes.map(Number).filter(isGrade)
      : [],
    source: typeof value.source === 'string' ? value.source : 'none',
    purchasedAt: typeof value.purchasedAt === 'string' ? value.purchasedAt : null,
    expiresAt: typeof value.expiresAt === 'string' ? value.expiresAt : null,
    graceUntil: typeof value.graceUntil === 'string' ? value.graceUntil : null,
    trial,
    allowance,
    lastVerifiedAt:
      typeof value.lastVerifiedAt === 'string' ? value.lastVerifiedAt : null,
    nursery: value.nursery === true,
    nurseryUntil: typeof value.nurseryUntil === 'string' ? value.nurseryUntil : null,
    maxProfiles: Number(value.maxProfiles) || MAX_PROFILES,
    accessRequest: value.accessRequest ?? null,
    purchases: Array.isArray(value.purchases) ? value.purchases : [],
  };
};

const readRequest = (
  raw: EntitlementRecord['accessRequest'],
): { status: AccessRequestStatus; at: number | null; grade: Grade | null } => {
  if (!raw || typeof raw !== 'object') return { status: 'none', at: null, grade: null };
  const status =
    raw.status === 'pending' || raw.status === 'denied' ? raw.status : 'none';
  const grade = Number(raw.grade);
  return {
    status,
    at: typeof raw.at === 'number' ? raw.at : null,
    grade: isGrade(grade) ? grade : null,
  };
};

const cacheKeyFor = (uid: string) => `${ENTITLEMENT_CACHE_KEY}.${uid}`;
const allowanceKeyFor = (uid: string) => `kalquira.allowance.v1.${uid}`;
const localTrialKeyFor = (uid: string) => `kalquira.trial.v2.${uid}`;

type ResolvedMirror = EntitlementState;

/** Mirrors `resolve()` in server/entitlement.mjs for offline use. */
function resolveMirror(
  record: EntitlementRecord,
  at: number,
  localKeys: string[],
): ResolvedMirror {
  const trialEndsStored = toMs(record.trial?.endsAt);
  const trialStart = toMs(record.trial?.startedAt);
  // Mirrors the server: an older seven-day window is capped to three days
  // from the recorded start, so reinstalling never extends the trial.
  const trialEnds =
    trialStart && trialEndsStored
      ? Math.min(trialEndsStored, trialStart + TRIAL_DAYS * DAY_MS)
      : trialEndsStored;
  const trialExpired = Boolean(record.trial && trialEndsStored && !(trialEnds && trialEnds > at));
  const expires = toMs(record.expiresAt);
  const grace = toMs(record.graceUntil);
  const nurseryUntil = toMs(record.nurseryUntil);
  const blocked = record.status === 'blocked';

  let plan: PlanId = record.plan;
  let status: EntitlementStatus = record.status;

  if (blocked) {
    plan = 'free';
    status = 'blocked';
  } else if (plan === 'lifetime') {
    status = 'active';
  } else if (plan === 'family_annual' || plan === 'single_annual') {
    if (grace && grace > at) status = 'grace';
    else if (!expires || expires > at) status = 'active';
    else {
      plan = 'free';
      status = record.status === 'refunded' ? 'refunded' : 'expired';
    }
  } else if (plan === 'trial') {
    if (trialEnds && trialEnds > at) status = 'trial';
    else {
      plan = 'free';
      status = record.status === 'refunded' ? 'refunded' : 'expired';
    }
  } else {
    plan = 'free';
    status = record.status === 'refunded' ? 'refunded' : 'active';
  }

  // The server now reports a lapsed plan as 'expired'; keep the mirror in step
  // for records cached by older builds too.
  if (
    plan === 'free' &&
    status === 'active' &&
    record.status !== 'blocked' &&
    (record.plan !== 'free' || record.trial)
  ) {
    status = 'expired';
  }

  const paidClasses: Grade[] =
    plan === 'single_annual'
      ? record.classes.filter(isGrade)
      : plan === 'free'
        ? []
        : [...CLASS_GRADES];

  const serverAllowance =
    record.allowance.date === todayKey(at) ? record.allowance : EMPTY_ALLOWANCE();
  const keys = [
    ...new Set([
      ...(serverAllowance.keys ?? []),
      ...localKeys.filter((key) => typeof key === 'string'),
    ]),
  ].slice(-12);
  const allowance: Allowance = {
    date: todayKey(at),
    used: Math.min(
      FREE_DAILY_LIMIT,
      Math.max(serverAllowance.used || 0, keys.length),
    ),
    limit: FREE_DAILY_LIMIT,
    keys,
  };

  const nursery =
    !blocked &&
    (planIncludesNursery(plan) ||
      Boolean(nurseryUntil && nurseryUntil > at) ||
      record.nursery === true && plan !== 'free');

  const fullAccess =
    plan === 'trial' || plan === 'family_annual' || plan === 'lifetime';
  const fullAccessUntil =
    plan === 'lifetime'
      ? null
      : plan === 'trial'
        ? trialEnds
        : expires;

  const request = readRequest(record.accessRequest);
  const classAccess: ClassAccess = {};
  const until = plan === 'trial' ? trialEnds : expires;
  for (const grade of paidClasses) {
    if (until) classAccess[grade] = until;
  }

  return {
    plan,
    status,
    classes: paidClasses,
    nursery,
    source: record.source,
    purchasedAt: toMs(record.purchasedAt),
    expiresAt: plan === 'free' ? null : expires,
    graceUntil: status === 'grace' ? grace : null,
    trialStartedAt: trialStart,
    trialEndsAt: trialEnds,
    trialActive: plan === 'trial',
    trialExpired,
    locked: plan === 'free',
    trialDaysLeft:
      plan === 'trial' && trialEnds
        ? Math.max(0, Math.ceil((trialEnds - at) / DAY_MS))
        : 0,
    allowance,
    allowanceRemaining:
      plan === 'free' ? 0 : Math.max(0, FREE_DAILY_LIMIT - allowance.used),
    maxProfiles: plan === 'single_annual' ? 1 : MAX_PROFILES,
    unlockedClasses: paidClasses,
    classAccess,
    traceUnlocked: nursery,
    traceUntil: nursery
      ? plan === 'trial'
        ? trialEnds
        : plan === 'lifetime'
          ? null
          : nurseryUntil && nurseryUntil > at
            ? nurseryUntil
            : expires
      : null,
    fullAccess,
    fullAccessUntil,
    checking: false,
    checkedAt: toMs(record.lastVerifiedAt) ?? at,
    offline: false,
    error: null,
    owner: false,
    requestStatus: request.status,
    requestedAt: request.at,
    requestedGrade: request.grade,
  };
}

const localTrialRecord = (uid: string, at: number): EntitlementRecord => ({
  uid,
  profiles: [],
  plan: 'trial',
  status: 'trial',
  classes: [...CLASS_GRADES],
  source: 'device-trial',
  purchasedAt: new Date(at).toISOString(),
  expiresAt: new Date(at + TRIAL_DAYS * DAY_MS).toISOString(),
  graceUntil: null,
  trial: {
    startedAt: new Date(at).toISOString(),
    endsAt: new Date(at + TRIAL_DAYS * DAY_MS).toISOString(),
  },
  allowance: EMPTY_ALLOWANCE(),
  lastVerifiedAt: new Date(at).toISOString(),
  nursery: true,
});

export function EntitlementProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const owner = isOwnerEmail(user?.email);
  // The resolved state is paired with the uid it was read for, so switching
  // accounts shows a clean slate on the very next render instead of an effect
  // that resets and re-renders.
  const [snapshot, setSnapshot] = useState<{
    uid: string | null;
    state: EntitlementState;
  }>({ uid: null, state: EMPTY_STATE });
  const state = snapshot.state;
  const stateRef = useRef<EntitlementState>(EMPTY_STATE);
  const userRef = useRef(user);
  // The account id drives the effects below; the User object changes identity
  // on every token refresh and must not restart them.
  const uid = user?.uid ?? null;
  const refreshingRef = useRef<Promise<EntitlementSnapshot> | null>(null);
  const lastCheckedRef = useRef(0);
  const lastUnlockedRef = useRef<Grade[]>([]);
  const lastTraceRef = useRef(false);
  const localKeysRef = useRef<{ date: string; keys: string[] }>({
    date: todayKey(),
    keys: [],
  });
  const bootstrappingRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const publish = useCallback((next: EntitlementState) => {
    stateRef.current = next;
    lastUnlockedRef.current = next.unlockedClasses;
    lastTraceRef.current = next.traceUnlocked;
    lastCheckedRef.current = next.checkedAt ?? Date.now();
    setSnapshot({ uid: userRef.current?.uid ?? null, state: next });
  }, []);

  const applyRecord = useCallback(
    (record: EntitlementRecord) => {
      const local =
        localKeysRef.current.date === todayKey() ? localKeysRef.current.keys : [];
      const next = resolveMirror(record, Date.now(), local);
      publish(next);

      const uid = userRef.current?.uid;
      if (uid) {
        void AsyncStorage.setItem(
          cacheKeyFor(uid),
          JSON.stringify({ uid, record, cachedAt: Date.now() }),
        ).catch(() => {});
      }
    },
    [publish],
  );

  const applyLocalTrial = useCallback(
    async (uid: string) => {
      const raw = await AsyncStorage.getItem(localTrialKeyFor(uid)).catch(() => null);
      const parsed = raw ? (JSON.parse(raw) as { startedAt?: string }) : null;
      let startedAt = toMs(parsed?.startedAt);
      if (!startedAt) {
        startedAt = Date.now();
        await AsyncStorage.setItem(
          localTrialKeyFor(uid),
          JSON.stringify({ startedAt: new Date(startedAt).toISOString() }),
        ).catch(() => {});
      }
      applyRecord(localTrialRecord(uid, startedAt));
    },
    [applyRecord],
  );

  /**
   * Creates the record on first use and returns the resolved entitlement. This
   * is the only path that can start the reverse trial; the client never writes
   * Firestore itself.
   */
  const bootstrap = useCallback(async (): Promise<EntitlementRecord | null> => {
    const current = userRef.current;
    if (!current || !paymentServerUrl || bootstrappingRef.current) return null;
    bootstrappingRef.current = true;
    try {
      const idToken = await current.getIdToken();
      const response = await fetchWithTimeout(
        `${paymentServerUrl}/api/entitlement/bootstrap`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: '{}',
        },
        { endpoint: '/api/entitlement/bootstrap', method: 'POST', screen: 'entitlement' },
      );
      if (!response.ok) return null;
      const data = (await response.json().catch(() => null)) as {
        entitlement?: unknown;
      } | null;
      return normaliseRecord(data?.entitlement);
    } catch {
      return null;
    } finally {
      bootstrappingRef.current = false;
    }
  }, []);

  const runRefresh = useCallback(
    // `force` is part of the public refresh contract and forwarded by callers;
    // this path always re-reads, so the parameter is intentionally unused here.
    async (_force = true): Promise<EntitlementSnapshot> => {
      const current = userRef.current;
      if (!current) {
        publish({ ...EMPTY_STATE, allowance: EMPTY_ALLOWANCE() });
        return { classes: [], trace: false };
      }

      if (owner) {
        publish({ ...OWNER_STATE, checkedAt: Date.now() });
        return { classes: [...CLASS_GRADES], trace: true };
      }

      setSnapshot((previous) => ({
        ...previous,
        state: { ...previous.state, checking: true, error: null },
      }));

      // Read the document directly; Firestore is the source of truth and the
      // live subscription below picks up RTDN writes without a refresh.
      try {
        const snapshot = await getDoc(doc(firebaseDb, 'entitlements', current.uid));
        if (snapshot.exists()) {
          const record = normaliseRecord(snapshot.data());
          if (record) {
            applyRecord(record);
            return {
              classes: lastUnlockedRef.current,
              trace: lastTraceRef.current,
            };
          }
        }
      } catch {
        // Rules not deployed or offline: the server endpoint below is a
        // read-only fallback, then the cached record keeps the app usable.
      }

      if (paymentServerUrl) {
        const booted = await bootstrap();
        if (booted) {
          applyRecord(booted);
          return { classes: lastUnlockedRef.current, trace: lastTraceRef.current };
        }
        try {
          const idToken = await current.getIdToken();
          const response = await fetchWithTimeout(
            `${paymentServerUrl}/api/entitlement`,
            { headers: { Authorization: `Bearer ${idToken}` } },
            { endpoint: '/api/entitlement', method: 'GET', screen: 'entitlement' },
          );
          if (response.ok) {
            const data = (await response.json().catch(() => null)) as {
              entitlement?: unknown;
            } | null;
            const record = normaliseRecord(data?.entitlement);
            if (record) {
              applyRecord(record);
              return { classes: lastUnlockedRef.current, trace: lastTraceRef.current };
            }
          }
        } catch {
          // Fall through to the cached record.
        }
      }

      setSnapshot((previous) => ({
        ...previous,
        state: {
          ...previous.state,
          checking: false,
          offline: true,
          error:
            previous.state.error ?? 'Could not check your plan. Using the saved copy.',
        },
      }));
      return { classes: lastUnlockedRef.current, trace: lastTraceRef.current };
    },
    [applyRecord, bootstrap, owner, publish],
  );

  /**
   * Single-flight refresh: a foreground recheck and an AppState recheck that
   * land together share one Firestore read instead of racing each other and
   * leaving `checking` stuck on.
   */
  const refresh = useCallback(
    (force = true): Promise<EntitlementSnapshot> => {
      const inFlight = refreshingRef.current;
      if (inFlight) return inFlight;
      const tracked = runRefresh(force).finally(() => {
        if (refreshingRef.current === tracked) refreshingRef.current = null;
      });
      refreshingRef.current = tracked;
      return tracked;
    },
    [runRefresh],
  );

  // Load the cached record and the local allowance keys on sign-in, then start
  // the reverse trial or read the server record.
  useEffect(() => {
    let alive = true;
    localKeysRef.current = { date: todayKey(), keys: [] };

    if (!uid) {
      // Signed out: the mirror below is what screens read, so only the
      // imperative refs need clearing here.
      stateRef.current = EMPTY_STATE;
      lastUnlockedRef.current = [];
      lastTraceRef.current = false;
      return;
    }

    // The owner's plan is derived below, so there is nothing to read.
    if (owner) return;

    void (async () => {
      const rawAllowance = await AsyncStorage.getItem(allowanceKeyFor(uid)).catch(
        () => null,
      );
      if (rawAllowance) {
        try {
          const parsed = JSON.parse(rawAllowance) as {
            date?: string;
            keys?: string[];
          };
          if (parsed.date === todayKey() && Array.isArray(parsed.keys)) {
            localKeysRef.current = { date: parsed.date, keys: parsed.keys.map(String) };
          }
        } catch {
          // A corrupt allowance file simply starts today at zero.
        }
      }

      const rawCache = await AsyncStorage.getItem(cacheKeyFor(uid)).catch(() => null);
      if (rawCache && alive) {
        try {
          const parsed = JSON.parse(rawCache) as {
            uid?: string;
            record?: unknown;
            cachedAt?: number;
          };
          const fresh =
            typeof parsed.cachedAt === 'number' &&
            Date.now() - parsed.cachedAt < CACHE_TTL_MS;
          const record = normaliseRecord(parsed.record);
          if (parsed.uid === uid && record && fresh) applyRecord(record);
        } catch {
          // Ignore a corrupt cache; the live check is the source of truth.
        }
      }

      if (!alive) return;

      if (paymentServerUrl) {
        await refresh(false);
      } else {
        // A build without the payment server still gets a local trial, so the
        // games are usable; there is nothing server-authoritative to read.
        await applyLocalTrial(uid);
      }
    })();

    return () => {
      alive = false;
    };
  }, [applyLocalTrial, applyRecord, owner, publish, refresh, uid]);

  // Live document updates: RTDN writes reach every signed-in device here.
  useEffect(() => {
    if (!uid || owner) return;
    let alive = true;
    const unsubscribe = onSnapshot(
      doc(firebaseDb, 'entitlements', uid),
      (snapshot) => {
        if (!alive || !snapshot.exists()) return;
        const record = normaliseRecord(snapshot.data());
        if (record) applyRecord(record);
      },
      (error) => {
        if (!alive) return;
        // Firestore rules not deployed yet, or offline. The bootstrap/GET
        // fallback still works, so this is not fatal.
        stateRef.current = {
          ...stateRef.current,
          offline: true,
          error: error.message,
        };
        setSnapshot((previous) => ({ ...previous, state: stateRef.current }));
      },
    );
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [applyRecord, owner, uid]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status !== 'active' || !uid) return;
      if (Date.now() - lastCheckedRef.current < BACKGROUND_RECHECK_MS) return;
      void refresh(true);
    });
    return () => subscription.remove();
  }, [refresh, uid]);

  const isUnlocked = useCallback(
    (grade: Grade, activity: ActivityId) => {
      if (owner) return true;
      const current = stateRef.current;
      if (current.status === 'blocked') return false;
      // Free means the three-day trial is over: everything is locked.
      if (current.plan === 'free') return false;
      if (current.plan === 'trial') {
        const key = `${grade}:${activity}`;
        return (
          current.allowance.keys.includes(key) ||
          current.allowance.used < current.allowance.limit
        );
      }
      return current.classes.includes(grade);
    },
    [owner],
  );

  const isClassUnlocked = useCallback(
    (grade: Grade) => {
      if (owner) return true;
      const current = stateRef.current;
      return current.plan !== 'free' && current.classes.includes(grade);
    },
    [owner],
  );

  const classUntil = useCallback(
    (grade: Grade) => {
      const current = stateRef.current;
      if (current.plan === 'free') return null;
      if (current.plan === 'lifetime') return null;
      return current.classAccess[grade] ?? current.expiresAt ?? null;
    },
    [],
  );

  const trialExhausted = useCallback((_grade: Grade) => {
    const current = stateRef.current;
    if (current.plan === 'free') return true;
    if (current.plan !== 'trial') return false;
    return current.allowance.used >= current.allowance.limit;
  }, []);

  const freeActivities = useCallback(
    (grade: Grade) => CLASS_ACTIVITIES[grade].slice(0, FREE_DAILY_LIMIT),
    [],
  );

  const markTrialPlayed = useCallback(
    (grade: Grade, activity: ActivityId) => {
      if (owner) return;
      const current = stateRef.current;
      if (current.plan !== 'trial' || current.status === 'blocked') return;
      const key = `${grade}:${activity}`;
      if (current.allowance.keys.includes(key)) return;
      if (current.allowance.used >= current.allowance.limit) return;

      const date = todayKey();
      const keys = [...localKeysRef.current.keys, key];
      localKeysRef.current = { date, keys };
      const uid = userRef.current?.uid;
      if (uid) {
        void AsyncStorage.setItem(
          allowanceKeyFor(uid),
          JSON.stringify(localKeysRef.current),
        ).catch(() => {});
      }

      const allowance: Allowance = {
        ...current.allowance,
        date,
        keys: [...new Set([...current.allowance.keys, key])],
        used: Math.min(FREE_DAILY_LIMIT, current.allowance.used + 1),
      };
      const optimistic: EntitlementState = {
        ...current,
        allowance,
        allowanceRemaining: Math.max(0, allowance.limit - allowance.used),
      };
      stateRef.current = optimistic;
      setSnapshot({ uid: userRef.current?.uid ?? null, state: optimistic });

      // Confirm with the server when possible. Offline, the local count above
      // is what enforces the limit; the next successful consume reconciles it.
      if (!paymentServerUrl) return;
      void (async () => {
        const user = userRef.current;
        if (!user) return;
        try {
          const idToken = await user.getIdToken();
          const response = await fetchWithTimeout(
            `${paymentServerUrl}/api/entitlement/consume`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ key }),
            },
            { endpoint: '/api/entitlement/consume', method: 'POST', screen: 'activity' },
          );
          if (!response.ok) return;
          const data = (await response.json().catch(() => null)) as {
            entitlement?: unknown;
          } | null;
          const record = normaliseRecord(data?.entitlement);
          if (record) applyRecord(record);
        } catch {
          // The activity is already open; the local allowance remains.
        }
      })();
    },
    [applyRecord, owner],
  );

  const syncProfiles = useCallback((profiles: EntitlementProfile[]) => {
    const current = userRef.current;
    if (!current || !paymentServerUrl) return;
    void (async () => {
      try {
        const idToken = await current.getIdToken();
        await fetchWithTimeout(
          `${paymentServerUrl}/api/entitlement/profiles`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ profiles }),
          },
          { endpoint: '/api/entitlement/profiles', method: 'PUT', screen: 'children' },
        );
      } catch {
        // Profiles stay local if the sync fails; the next change retries.
      }
    })();
  }, []);

  // A signed-out device, or one whose state belongs to a different account,
  // never shows the previous account's plan.
  const visible =
    snapshot.uid === uid
      ? state
      : owner
        ? OWNER_STATE
        : EMPTY_STATE;

  const value = useMemo(
    () => ({
      ...visible,
      unlockedClasses: owner ? [...CLASS_GRADES] : visible.unlockedClasses,
      traceUnlocked: owner ? true : visible.traceUnlocked,
      owner,
      refresh,
      isUnlocked,
      isClassUnlocked,
      classUntil,
      freeActivities,
      trialExhausted,
      markTrialPlayed,
      syncProfiles,
    }),
    [
      owner,
      visible,
      refresh,
      isUnlocked,
      isClassUnlocked,
      classUntil,
      freeActivities,
      trialExhausted,
      markTrialPlayed,
      syncProfiles,
    ],
  );

  return <EntitlementContext.Provider value={value}>{children}</EntitlementContext.Provider>;
}

export function useEntitlement(): EntitlementContextValue {
  const value = useContext(EntitlementContext);
  if (!value) throw new Error('useEntitlement must be used inside EntitlementProvider');
  return value;
}
