import { paymentServerUrl } from '@/config/firebase';

/**
 * Maintenance mode on the device.
 *
 * The Worker answers `/config` with `{ maintenance: true }` while it is closed
 * for a patch, and every refused API call is a 503 whose body says
 * `"maintenance": true`. This module remembers that in one place so any screen
 * can react without threading state through the callers:
 *
 *   • the root layout checks `/config` once at startup;
 *   • `fetchWithTimeout` reports a 503 with `maintenance: true` here, so one
 *     answer is enough to show the screen;
 *   • Retry re-checks `/config`, and nothing else polls while it is down.
 *
 * The flag is in memory only: a stale flag must never keep the app locked after
 * a restart.
 */

export const MAINTENANCE_MESSAGE = 'Please try again in some time.';
export const MAINTENANCE_RETRY_SECONDS = 300;
const STATUS_TIMEOUT_MS = 15_000;

export type MaintenanceStatus = {
  enabled: boolean;
  message: string;
  retryAfterSeconds: number;
  version: string | null;
};

type Listener = (active: boolean) => void;

let active = false;
let lastError: string | null = null;
const listeners = new Set<Listener>();

/** Current remembered flag. */
export const isMaintenanceActive = () => active;

/** The last status check's error, cleared by a successful check. */
export const maintenanceLastError = () => lastError;

/** Updates the flag and tells the gate. */
export function setMaintenanceActive(next: boolean) {
  if (active === next) return;
  active = next;
  for (const listener of listeners) {
    try {
      listener(active);
    } catch {
      // A broken listener must not stop the rest.
    }
  }
}

/** Subscribes the gate; immediately reports the current value. */
export function subscribeMaintenance(listener: Listener) {
  listeners.add(listener);
  listener(active);
  return () => {
    listeners.delete(listener);
  };
}

function messageFor(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    if (String((error as { name?: unknown }).name) === 'AbortError') {
      return 'The status check took too long. Please try again.';
    }
  }
  return 'Could not check the app status. Please try again.';
}

/**
 * Asks the Worker for the public maintenance flag. Safe without a server URL.
 * Throws a readable error so the Retry button can explain itself.
 */
export async function fetchMaintenanceStatus(
  signal?: AbortSignal,
): Promise<MaintenanceStatus> {
  if (!paymentServerUrl) {
    return {
      enabled: false,
      message: MAINTENANCE_MESSAGE,
      retryAfterSeconds: MAINTENANCE_RETRY_SECONDS,
      version: null,
    };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, STATUS_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort);
  }

  try {
    const response = await fetch(`${paymentServerUrl}/config`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`The status check failed (${response.status}). Please try again.`);
    }
    const data = (await response.json().catch(() => null)) as {
      maintenance?: unknown;
      message?: unknown;
      retryAfterSeconds?: unknown;
      version?: unknown;
    } | null;

    const enabled = data?.maintenance === true;
    setMaintenanceActive(enabled);
    lastError = null;

    return {
      enabled,
      message: typeof data?.message === 'string' ? data.message : MAINTENANCE_MESSAGE,
      retryAfterSeconds:
        typeof data?.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
          ? data.retryAfterSeconds
          : MAINTENANCE_RETRY_SECONDS,
      version: typeof data?.version === 'string' ? data.version : null,
    };
  } catch (error) {
    if (signal?.aborted && !timedOut) {
      lastError = null;
      throw new Error('Status check cancelled.');
    }
    lastError = messageFor(error);
    throw new Error(lastError);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Reads a refused response body without disturbing the caller. Called by the
 * shared request helper for every 503, so a maintenance window is noticed even
 * on a screen that does not check `/config` itself.
 */
export function detectMaintenanceResponse(response: Response) {
  if (response.status !== 503) return;
  try {
    void response
      .clone()
      .json()
      .then((data: { maintenance?: unknown } | null) => {
        if (data?.maintenance === true) setMaintenanceActive(true);
      })
      .catch(() => {
        // A 503 from some other service is not our maintenance window.
      });
  } catch {
    // A body that cannot be cloned (already consumed) is not fatal.
  }
}
