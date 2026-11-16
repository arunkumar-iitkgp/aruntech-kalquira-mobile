import AsyncStorage from '@react-native-async-storage/async-storage';
import { LEGACY_TRACING_PROGRESS_KEY, tracingProgressKey } from '@/lib/storageKeys';

/** Characters the child has finished in Trace & Write, keyed by character id. */
export type TracedMap = Record<string, boolean>;

const parse = (raw: string | null): TracedMap | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TracedMap;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * Reads one child's traced characters. The first profile to ask adopts the old
 * device-wide file, then it is removed so the next profile starts clean.
 */
export async function readTracingProgress(childId: string | null): Promise<TracedMap> {
  if (!childId) return {};

  const key = tracingProgressKey(childId);
  const current = await AsyncStorage.getItem(key);
  if (current !== null) return parse(current) ?? {};

  const legacy = await AsyncStorage.getItem(LEGACY_TRACING_PROGRESS_KEY);
  const migrated = parse(legacy);
  if (!migrated) return {};

  await AsyncStorage.setItem(key, JSON.stringify(migrated)).catch(() => {});
  await AsyncStorage.removeItem(LEGACY_TRACING_PROGRESS_KEY).catch(() => {});
  return migrated;
}

export function saveTracingProgress(childId: string | null, traced: TracedMap) {
  if (!childId) return;
  AsyncStorage.setItem(tracingProgressKey(childId), JSON.stringify(traced)).catch(() => {
    // The tick still shows for this session.
  });
}

export const tracedCount = (traced: TracedMap) => Object.keys(traced).length;

/** Removes a deleted profile's traced characters. */
export function clearTracingProgress(childId: string) {
  AsyncStorage.removeItem(tracingProgressKey(childId)).catch(() => {
    // The profile is gone from the app either way.
  });
}
