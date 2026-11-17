import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/lib/auth';
import { useEntitlement, type EntitlementProfile } from '@/lib/entitlement';
import type { Grade } from '@/theme';

/**
 * Up to three children share one parent account. Each profile owns its name and
 * the class it is working in; everything numeric (stars, plays, accuracy, time,
 * traced characters) is stored against the profile id, so switching profiles
 * switches the whole record.
 *
 * `nursery` is a valid class here even though it is not a numbered `Grade`:
 * a child below Class 1 works through the Trace & Write module instead.
 */
export type ChildGrade = Grade | 'nursery';

export type ChildProfile = {
  id: string;
  name: string;
  grade: ChildGrade;
  createdAt: number;
};

export const MAX_CHILDREN = 3;

/** Names offered while the parent has not typed their own yet. */
const SAMPLE_NAMES = ['Aarav', 'Divyansh', 'Kabir'];

const STORAGE_PREFIX = 'kalquira.children.v1';
const keyFor = (uid: string) => `${STORAGE_PREFIX}.${uid}`;

type ChildrenState = {
  /** The account these profiles belong to, so switching accounts never mixes them. */
  uid: string | null;
  children: ChildProfile[];
  activeId: string | null;
};

type ChildrenContextValue = ChildrenState & {
  ready: boolean;
  activeChild: ChildProfile | null;
  /** 1 on the Single class plan, otherwise 3. */
  maxProfiles: number;
  /** Profiles kept on the device but not usable on the current plan. */
  lockedChildIds: string[];
  /** False once the plan's profile allowance is used. */
  canAdd: boolean;
  addChild: (name: string, grade: ChildGrade) => void;
  updateChild: (id: string, patch: { name?: string; grade?: ChildGrade }) => void;
  switchChild: (id: string) => void;
  /** Refuses to remove the last profile. */
  removeChild: (id: string) => void;
};

const ChildrenContext = createContext<ChildrenContextValue | null>(null);

const isChildGrade = (value: unknown): value is ChildGrade =>
  value === 'nursery' || value === 1 || value === 2 || value === 3 || value === 4 || value === 5;

const cleanName = (value: unknown, fallback: string) => {
  const name = typeof value === 'string' ? value.trim().slice(0, 24) : '';
  return name || fallback;
};

const newId = () =>
  `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

/** A readable default profile so the app has someone to play as immediately. */
function seed(uid: string): ChildrenState {
  const id = newId();
  return {
    uid,
    children: [{ id, name: SAMPLE_NAMES[0], grade: 1, createdAt: Date.now() }],
    activeId: id,
  };
}

/** Keeps only well-formed profiles, 3 at most, and a valid active id. */
function normalise(raw: unknown, uid: string): ChildrenState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as { children?: unknown; activeId?: unknown };
  if (!Array.isArray(parsed.children)) return null;

  const children: ChildProfile[] = [];
  for (const entry of parsed.children.slice(0, MAX_CHILDREN)) {
    if (!entry || typeof entry !== 'object') continue;
    const child = entry as Partial<ChildProfile>;
    if (typeof child.id !== 'string' || !child.id) continue;
    children.push({
      id: child.id,
      name: cleanName(child.name, SAMPLE_NAMES[children.length] ?? 'Child'),
      grade: isChildGrade(child.grade) ? child.grade : 1,
      createdAt: typeof child.createdAt === 'number' ? child.createdAt : Date.now(),
    });
  }
  if (children.length === 0) return null;

  const activeId =
    typeof parsed.activeId === 'string' && children.some((c) => c.id === parsed.activeId)
      ? parsed.activeId
      : children[0].id;
  return { uid, children, activeId };
}

export function ChildrenProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { maxProfiles, syncProfiles } = useEntitlement();
  const [state, setState] = useState<ChildrenState>({
    uid: null,
    children: [],
    activeId: null,
  });
  const [loadedUid, setLoadedUid] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const uid = user?.uid ?? null;

    // Signed out: the provider renders an empty list without touching state,
    // so the last account's profiles never flash on the login screen.
    if (!uid) return;

    AsyncStorage.getItem(keyFor(uid))
      .then((raw) => {
        if (!alive) return;
        const parsed = raw ? normalise(JSON.parse(raw), uid) : null;
        setState(parsed ?? seed(uid));
      })
      .catch(() => {
        // Unreadable storage: start with one profile instead of blocking the app.
        if (alive) setState(seed(uid));
      })
      .finally(() => {
        if (alive) setLoadedUid(uid);
      });

    return () => {
      alive = false;
    };
  }, [user?.uid]);

  // Persist every change once the signed-in account's profiles are loaded.
  useEffect(() => {
    const uid = state.uid;
    if (!uid || loadedUid !== uid || state.children.length === 0) return;
    AsyncStorage.setItem(keyFor(uid), JSON.stringify(state)).catch(() => {
      // In-memory profiles still work for this session.
    });
  }, [loadedUid, state]);

  const addChild = useCallback((name: string, grade: ChildGrade) => {
    setState((previous) => {
      if (previous.children.length >= maxProfiles) return previous;
      const index = previous.children.length;
      const child: ChildProfile = {
        id: newId(),
        name: cleanName(name, SAMPLE_NAMES[index] ?? `Child ${index + 1}`),
        grade,
        createdAt: Date.now(),
      };
      return {
        ...previous,
        children: [...previous.children, child],
        // A profile added while the parent is in the dashboard becomes active,
        // so they can see the new (empty) record straight away.
        activeId: child.id,
      };
    });
  }, [maxProfiles]);

  const updateChild = useCallback(
    (id: string, patch: { name?: string; grade?: ChildGrade }) => {
      setState((previous) => ({
        ...previous,
        children: previous.children.map((child) =>
          child.id !== id
            ? child
            : {
                ...child,
                name: patch.name === undefined ? child.name : cleanName(patch.name, child.name),
                grade: patch.grade ?? child.grade,
              },
        ),
      }));
    },
    [],
  );

  const switchChild = useCallback(
    (id: string) => {
      setState((previous) => {
        const index = previous.children.findIndex((child) => child.id === id);
        // Extra profiles are kept, never deleted, but a single-class plan only
        // lets the parent use the first one.
        if (index < 0 || index >= maxProfiles) return previous;
        return { ...previous, activeId: id };
      });
    },
    [maxProfiles],
  );

  const removeChild = useCallback((id: string) => {
    setState((previous) => {
      // One profile always remains: the app always has an active child.
      if (previous.children.length <= 1) return previous;
      const children = previous.children.filter((child) => child.id !== id);
      return {
        ...previous,
        children,
        activeId: previous.activeId === id ? children[0].id : previous.activeId,
      };
    });
  }, []);

  // Mirror the profiles into the entitlement record. The device remains the
  // owner of names and classes; the server keeps a copy for support and the
  // plan's profile limit.
  useEffect(() => {
    if (!user || state.uid !== user.uid || loadedUid !== user.uid) return;
    const profiles: EntitlementProfile[] = state.children.map((child) => ({
      id: child.id,
      name: child.name,
      class: child.grade,
    }));
    const timer = setTimeout(() => syncProfiles(profiles), 700);
    return () => clearTimeout(timer);
  }, [loadedUid, state.children, state.uid, syncProfiles, user]);

  const value = useMemo<ChildrenContextValue>(() => {
    const visible =
      user && state.uid === user.uid ? state : { uid: null, children: [], activeId: null };
    const lockedChildIds = visible.children.slice(maxProfiles).map((child) => child.id);
    const usable = visible.children.filter((child) => !lockedChildIds.includes(child.id));
    const activeChild =
      usable.find((child) => child.id === visible.activeId) ??
      usable[0] ??
      null;
    return {
      ...visible,
      activeId: activeChild?.id ?? visible.activeId,
      ready: Boolean(user && state.uid === user.uid && loadedUid === user.uid),
      activeChild,
      maxProfiles,
      lockedChildIds,
      canAdd: visible.children.length < maxProfiles,
      addChild,
      updateChild,
      switchChild,
      removeChild,
    };
  }, [state, loadedUid, user, maxProfiles, addChild, updateChild, switchChild, removeChild]);

  return <ChildrenContext.Provider value={value}>{children}</ChildrenContext.Provider>;
}

export function useChildren(): ChildrenContextValue {
  const value = useContext(ChildrenContext);
  if (!value) throw new Error('useChildren must be used inside ChildrenProvider');
  return value;
}

/** "Nursery" or "Class 3" — the label used on cards and status lines. */
export const classLabel = (grade: ChildGrade) => (grade === 'nursery' ? 'Nursery' : `Class ${grade}`);
