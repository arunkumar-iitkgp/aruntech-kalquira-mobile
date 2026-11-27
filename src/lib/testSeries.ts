import AsyncStorage from '@react-native-async-storage/async-storage';
import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import {
  fetchWithTimeout,
  isRequestCancelled,
  requestErrorMessage,
} from '@/lib/network';
import { colors, type Grade } from '@/theme';

/**
 * Cloud test series.
 *
 * Papers are fetched from the payment/content server, never bundled in the app.
 * A paid account can also download a class's papers for offline use. The server
 * returns an HMAC-signed licence bound to the uid, the class and an expiry
 * (default 7 days); this module refuses a pack whose account, signature fields
 * or expiry no longer match, and deletes it once the time is up.
 *
 * The signature is re-checked with the server whenever the test-papers screen is
 * opened online, so an edited or expired licence is dropped instead of trusted.
 */

export const TEST_SERIES_KEY = 'kalquira.testSeries.v1';

export type TestQuestion = {
  id: string;
  prompt: string;
  display: string;
  choices: string[];
  answer: string;
};

export type TestPaperSummary = {
  id: string;
  grade: Grade;
  subject: string;
  title: string;
  description: string;
  durationMinutes: number;
  version: number;
  questionCount: number;
};

export type TestPaper = Omit<TestPaperSummary, 'questionCount'> & {
  questions: TestQuestion[];
};

export type OfflinePack = {
  uid: string;
  grade: Grade;
  packId: string;
  contentHash: string;
  issuedAt: number;
  serverTime: number;
  expiresAt: number;
  offlineDays: number;
  papers: TestPaper[];
  signature: string;
};

type StoredPack = OfflinePack & {
  /** Device clock when the pack was saved, used to age it without trusting a reset clock. */
  storedAt: number;
};

export type CachedPack = {
  pack: StoredPack;
  remainingMs: number;
};

export class TestSeriesError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'TestSeriesError';
    this.status = status;
  }
}

export const testSeriesConfigured = paymentServerUrl.length > 0;

async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!testSeriesConfigured) {
    throw new TestSeriesError(
      'Test papers need the cloud server. Set EXPO_PUBLIC_PAYMENT_SERVER_URL and rebuild.',
    );
  }
  const user = firebaseAuth.currentUser;
  if (!user) throw new TestSeriesError('Please sign in again.');

  const idToken = await user.getIdToken();
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${paymentServerUrl}${path}`,
      {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(init.headers ?? {}),
        },
      },
      {
        endpoint: path,
        method: init.method ?? 'GET',
        screen: 'test-series',
        signal: init.signal,
      },
    );
  } catch (error) {
    if (isRequestCancelled(error)) throw error;
    throw new TestSeriesError(
      requestErrorMessage(error, 'No connection. Downloaded papers can still be opened offline.'),
    );
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new TestSeriesError(
      data?.error ?? `The server could not answer (${response.status}).`,
      response.status,
    );
  }
  return response;
}

export async function fetchPapers(
  grade: Grade,
  signal?: AbortSignal,
): Promise<TestPaperSummary[]> {
  const response = await authFetch(`/api/content/papers?grade=${grade}`, { signal });
  const data = (await response.json()) as { papers?: TestPaperSummary[] };
  return data.papers ?? [];
}

export async function fetchPaper(id: string, signal?: AbortSignal): Promise<TestPaper> {
  const response = await authFetch(`/api/content/papers/${encodeURIComponent(id)}`, { signal });
  const data = (await response.json()) as { paper?: TestPaper };
  if (!data.paper) throw new TestSeriesError('That test paper was not found.', 404);
  return data.paper;
}

async function readStore(): Promise<Record<string, StoredPack>> {
  try {
    const raw = await AsyncStorage.getItem(TEST_SERIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredPack>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeStore(store: Record<string, StoredPack>): Promise<void> {
  await AsyncStorage.setItem(TEST_SERIES_KEY, JSON.stringify(store));
}

/** Milliseconds left on a pack, using server time plus the device's elapsed time. */
function remainingFor(pack: StoredPack): number {
  const elapsed = Date.now() - pack.storedAt;
  // A clock moved backwards is treated as an expired pack rather than a way to
  // buy extra days. Small NTP corrections are tolerated.
  if (elapsed < -2 * 60 * 1000) return 0;
  const serverNow = pack.serverTime + Math.max(0, elapsed);
  return pack.expiresAt - serverNow;
}

/**
 * Reads the downloaded pack for one class. Expired packs, and packs belonging
 * to another account, are removed and reported as missing.
 */
export async function readOfflinePack(
  grade: Grade,
  uid: string,
): Promise<CachedPack | null> {
  // Never delete a pack just because auth has not resolved yet.
  if (!uid) return null;
  const store = await readStore();
  const pack = store[String(grade)];
  if (!pack) return null;

  const remainingMs = remainingFor(pack);
  if (pack.uid !== uid || remainingMs <= 0) {
    delete store[String(grade)];
    await writeStore(store).catch(() => {
      // A failed cleanup still hides the pack; the next write can try again.
    });
    return null;
  }
  return { pack, remainingMs };
}

/**
 * Reads the pack and, when the server is reachable, re-checks its signed
 * licence. A pack the server reports as expired or tampered with is removed.
 * Being offline is not an error: the local expiry still applies.
 */
export async function revalidateOfflinePack(
  grade: Grade,
  uid: string,
  signal?: AbortSignal,
): Promise<CachedPack | null> {
  const cached = await readOfflinePack(grade, uid);
  if (!cached) return null;

  try {
    const response = await authFetch('/api/content/offline/verify', {
      method: 'POST',
      signal,
      body: JSON.stringify({
        uid: cached.pack.uid,
        grade: cached.pack.grade,
        packId: cached.pack.packId,
        contentHash: cached.pack.contentHash,
        issuedAt: cached.pack.issuedAt,
        serverTime: cached.pack.serverTime,
        expiresAt: cached.pack.expiresAt,
        signature: cached.pack.signature,
      }),
    });
    const result = (await response.json()) as {
      ok?: boolean;
      valid?: boolean;
      expired?: boolean;
    };
    if (!result.ok || result.valid === false || result.expired) {
      await removeOfflinePack(grade);
      return null;
    }
  } catch (error) {
    if (isRequestCancelled(error)) throw error;
    // No connection or the endpoint is unavailable: keep using the local copy
    // until its own expiry passes.
  }

  return cached;
}

/** Every downloaded pack for this account, newest expiry first. */
export async function readOfflinePacks(uid: string): Promise<CachedPack[]> {
  if (!uid) return [];
  const store = await readStore();
  const valid: CachedPack[] = [];
  let changed = false;

  for (const [grade, pack] of Object.entries(store)) {
    const remainingMs = remainingFor(pack);
    if (pack.uid !== uid || remainingMs <= 0) {
      delete store[grade];
      changed = true;
      continue;
    }
    valid.push({ pack, remainingMs });
  }

  if (changed) {
    await writeStore(store).catch(() => {
      // The valid packs are still returned for this session.
    });
  }
  return valid.sort((a, b) => a.pack.grade - b.pack.grade);
}

/** Finds one paper inside any downloaded pack on this device. */
export async function readOfflinePaper(id: string, uid: string): Promise<TestPaper | null> {
  const packs = await readOfflinePacks(uid);
  for (const { pack } of packs) {
    const paper = pack.papers.find((entry) => entry.id === id);
    if (paper) return paper;
  }
  return null;
}

export async function downloadOfflinePack(
  grade: Grade,
  signal?: AbortSignal,
): Promise<CachedPack> {
  const user = firebaseAuth.currentUser;
  if (!user) throw new TestSeriesError('Please sign in again.');

  const response = await authFetch('/api/content/offline', {
    method: 'POST',
    signal,
    body: JSON.stringify({ grade }),
  });
  const pack = (await response.json()) as OfflinePack;
  if (!pack?.packId || !Array.isArray(pack.papers) || typeof pack.expiresAt !== 'number') {
    throw new TestSeriesError('The server sent an incomplete offline pack.', 500);
  }
  if (pack.uid !== user.uid) {
    throw new TestSeriesError('That offline pack belongs to another account.', 403);
  }

  const stored: StoredPack = { ...pack, storedAt: Date.now() };
  const store = await readStore();
  store[String(grade)] = stored;
  await writeStore(store);

  return { pack: stored, remainingMs: remainingFor(stored) };
}

export async function removeOfflinePack(grade: Grade): Promise<void> {
  const store = await readStore();
  if (!store[String(grade)]) return;
  delete store[String(grade)];
  await writeStore(store);
}

export function remainingLabel(remainingMs: number): string {
  const hours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} left`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export const SUBJECT_STYLE: Record<string, { emoji: string; color: string; soft: string }> = {
  maths: { emoji: '➕', color: '#FF6B6B', soft: colors.badSoft },
  english: { emoji: '🔤', color: colors.clay, soft: colors.primarySoft },
  evs: { emoji: '🌍', color: '#0CA678', soft: '#E3FAF3' },
};

export const subjectStyle = (subject: string) =>
  SUBJECT_STYLE[subject] ?? { emoji: '📘', color: colors.primary, soft: colors.primarySoft };
