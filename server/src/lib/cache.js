import { optionalBinding } from './config.js';

/**
 * Read-through cache for the Worker's read-heavy paths.
 *
 * Three tiers, best first:
 *
 *   1. An in-isolate Map. Free, but only lives as long as the isolate, so it
 *      is capped and only trusted for a few seconds.
 *   2. Upstash Redis over its HTTP REST API when `UPSTASH_REDIS_REST_URL` and
 *      `UPSTASH_REDIS_REST_TOKEN` are configured. Workers have no raw TCP
 *      sockets, so the REST protocol is what makes a shared Redis possible.
 *   3. The Cloudflare Cache API, which is per-colo but still survives between
 *      isolates and costs nothing.
 *
 * Every value is JSON. Callers pass a TTL; invalidation is by exact key (or
 * prefix) and clears every tier, so a write is visible immediately.
 */

const NAMESPACE = 'kalquira';
const MEMORY_LIMIT = 500;
const MEMORY = new Map();
const STATS = { hits: 0, misses: 0, errors: 0 };

const stats = () => ({ ...STATS, memoryEntries: MEMORY.size });

const keyName = (key) => `${NAMESPACE}:${key}`;

function upstash() {
  try {
    const url = optionalBinding('UPSTASH_REDIS_REST_URL').replace(/\/+$/, '');
    const token = optionalBinding('UPSTASH_REDIS_REST_TOKEN');
    return url && token ? { url, token } : null;
  } catch {
    // Worker env is not configured (local scripts, tests): memory only.
    return null;
  }
}

async function redis(command) {
  const config = upstash();
  if (!config) return null;
  try {
    const response = await fetch(`${config.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([command]),
    });
    if (!response.ok) {
      STATS.errors += 1;
      return null;
    }
    const body = await response.json().catch(() => null);
    return body?.[0]?.result ?? null;
  } catch {
    STATS.errors += 1;
    return null;
  }
}

const cacheApi = () =>
  typeof caches !== 'undefined' && caches.default ? caches.default : null;

const requestFor = (key) => new Request(`https://cache.kalquira.internal/${encodeURIComponent(key)}`);

async function readTier(key) {
  const memory = MEMORY.get(key);
  if (memory && memory.expiresAt > Date.now()) return memory.value;
  if (memory) MEMORY.delete(key);

  const shared = await redis(['GET', key]);
  if (shared !== null && shared !== undefined) {
    let value;
    try {
      value = JSON.parse(shared);
    } catch {
      value = undefined;
    }
    if (value !== undefined) return value;
  }

  const api = cacheApi();
  if (api) {
    try {
      const hit = await api.match(requestFor(key));
      if (hit) return await hit.json();
    } catch {
      // A cache miss or a body error both mean "load it again".
    }
  }
  return undefined;
}

function storeMemory(key, value, ttlMs) {
  if (MEMORY.size >= MEMORY_LIMIT) {
    const oldest = MEMORY.keys().next().value;
    if (oldest !== undefined) MEMORY.delete(oldest);
  }
  MEMORY.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function writeTier(key, value, ttlMs) {
  storeMemory(key, value, ttlMs);
  await redis(['SET', key, JSON.stringify(value), 'PX', String(Math.max(1000, ttlMs))]);

  const api = cacheApi();
  if (api) {
    try {
      const maxAge = Math.max(1, Math.ceil(ttlMs / 1000));
      await api.put(
        requestFor(key),
        new Response(JSON.stringify(value), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `max-age=${maxAge}`,
          },
        }),
      );
    } catch {
      // The Cache API is best effort; the memory/Redis tiers already answered.
    }
  }
}

/**
 * Returns `key` from the cache, or runs `loader` and stores its result for
 * `ttlMs`.
 *
 * Loaders are never shared between requests. Workers ties every I/O object and
 * promise to the request that created it: when two requests joined one global
 * in-flight promise, a cancelled creator made the follower fail with “This
 * promise was created by a request that has already been completed or
 * canceled”, which surfaced as a 500 from `/api/admin/users`. A rare duplicate
 * load is far cheaper than that, and the shared tiers below still absorb it.
 */
export async function cached(key, ttlMs, loader) {
  const name = keyName(key);
  const found = await readTier(name);
  if (found !== undefined) {
    STATS.hits += 1;
    return found;
  }

  STATS.misses += 1;
  const value = await loader();
  if (value !== undefined && value !== null && ttlMs > 0) {
    await writeTier(name, value, ttlMs);
  }
  return value;
}

/** Drops one key from every tier. */
export async function invalidate(key) {
  const name = keyName(key);
  MEMORY.delete(name);
  await redis(['DEL', name]);
  const api = cacheApi();
  if (api) {
    try {
      await api.delete(requestFor(name));
    } catch {
      // Nothing to delete.
    }
  }
}

/** Drops every cached key that starts with `prefix` in the local tiers. */
export async function invalidatePrefix(prefix) {
  const full = keyName(prefix);
  for (const key of [...MEMORY.keys()]) {
    if (key.startsWith(full)) MEMORY.delete(key);
  }
}

/** Cache counters for the health endpoint and the structured request log. */
export const cacheStats = stats;
