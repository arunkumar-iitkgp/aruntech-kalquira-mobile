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
import { AppState } from 'react-native';
import { paymentServerUrl } from '@/config/firebase';
import { MAINTENANCE_CACHE_KEY } from '@/lib/storageKeys';

/**
 * Global kill switch.
 *
 * The owner flips one switch in Manage users and the server stores the flag in
 * Firestore. Every device polls the public `/api/config` endpoint (and checks
 * again whenever the app returns to the foreground), then the root navigator
 * replaces the whole app with the maintenance screen for every non-owner.
 *
 * The last known flag is cached for a launch without a network, but only for
 * 12 hours: a stale "down" flag must never brick a family's app for good.
 */
export const DEFAULT_MAINTENANCE_MESSAGE =
  'kalquira is taking a short break to get even better. Please come back in a little while.';

export type MaintenanceConfig = {
  enabled: boolean;
  message: string;
  updatedAt: number | null;
};

const POLL_MS = 30 * 1000;
const CACHE_TRUST_MS = 12 * 60 * 60 * 1000;

const DEFAULT_CONFIG: MaintenanceConfig = {
  enabled: false,
  message: DEFAULT_MAINTENANCE_MESSAGE,
  updatedAt: null,
};

type MaintenanceState = MaintenanceConfig & {
  checking: boolean;
  error: string | null;
};

type MaintenanceContextValue = MaintenanceState & {
  refresh: () => Promise<void>;
};

const MaintenanceContext = createContext<MaintenanceContextValue | null>(null);

function normalize(raw: unknown): MaintenanceConfig {
  const value = (raw ?? {}) as {
    enabled?: unknown;
    message?: unknown;
    updatedAt?: unknown;
  };
  return {
    enabled: value.enabled === true,
    message:
      typeof value.message === 'string' && value.message.trim().length > 0
        ? value.message.trim()
        : DEFAULT_MAINTENANCE_MESSAGE,
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : null,
  };
}

/** Public read; works before sign-in so the login screen is blocked too. */
export async function fetchMaintenanceConfig(): Promise<MaintenanceConfig> {
  if (!paymentServerUrl) return DEFAULT_CONFIG;

  const response = await fetch(`${paymentServerUrl}/api/config`, {
    headers: { Accept: 'application/json' },
  });
  if (response.status === 404) {
    throw new Error(
      'Maintenance mode is unavailable on the connected server (404). Deploy the latest server/ code, then try again.',
    );
  }
  if (!response.ok) throw new Error(`Could not check maintenance mode (${response.status}).`);

  const data = (await response.json().catch(() => null)) as
    | { maintenance?: unknown }
    | null;
  return normalize(data?.maintenance);
}

export function MaintenanceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MaintenanceState>({
    ...DEFAULT_CONFIG,
    checking: false,
    error: null,
  });
  const refresh = useCallback(async () => {
    if (!paymentServerUrl) return;

    setState((previous) => ({ ...previous, checking: true }));
    try {
      const config = await fetchMaintenanceConfig();
      setState({ ...config, checking: false, error: null });
      AsyncStorage.setItem(
        MAINTENANCE_CACHE_KEY,
        JSON.stringify({ ...config, checkedAt: Date.now() }),
      ).catch(() => {
        // The live flag still governs this session.
      });
    } catch (error) {
      // Keep whatever we already show: a network blip must not silently switch
      // the kill switch back off.
      setState((previous) => ({
        ...previous,
        checking: false,
        error: error instanceof Error ? error.message : 'Could not check maintenance mode.',
      }));
    }
  }, []);

  useEffect(() => {
    let alive = true;

    AsyncStorage.getItem(MAINTENANCE_CACHE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const cached = JSON.parse(raw) as MaintenanceConfig & { checkedAt?: number };
        const fresh =
          typeof cached.checkedAt === 'number' &&
          Date.now() - cached.checkedAt < CACHE_TRUST_MS;
        if (fresh && cached.enabled) {
          setState((previous) => ({ ...previous, ...normalize(cached) }));
        }
      })
      .catch(() => {
        // Nothing cached: the live check below decides.
      });

    void refresh();

    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, POLL_MS);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') void refresh();
    });

    return () => {
      alive = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);

  return <MaintenanceContext.Provider value={value}>{children}</MaintenanceContext.Provider>;
}

export function useMaintenance(): MaintenanceContextValue {
  const value = useContext(MaintenanceContext);
  if (!value) throw new Error('useMaintenance must be used inside MaintenanceProvider');
  return value;
}
