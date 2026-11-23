/**
 * Best-effort per-isolate throttling for the expensive or abusable routes.
 *
 * A Cloudflare Worker isolate keeps its own memory, so this only blunts a
 * single client hammering one edge location; the dashboard rate-limiting rule
 * on `/api/*` is the real, global cap. Both are worth having: this one answers
 * 429 immediately without a Firestore/Google round-trip, and the platform rule
 * catches distributed traffic.
 */

const buckets = new Map();
const MAX_KEYS = 5_000;

/**
 * Records one hit for `key` and returns false once `limit` is exceeded inside
 * `windowMs`. Expired buckets are dropped opportunistically so the map cannot
 * grow without bound.
 */
export function allow(key, limit, windowMs) {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || now - bucket.start >= windowMs) {
    if (buckets.size >= MAX_KEYS) {
      for (const [entryKey, entry] of buckets) {
        if (now - entry.start >= windowMs) buckets.delete(entryKey);
      }
    }
    buckets.set(key, { start: now, count: 1 });
    return true;
  }

  bucket.count += 1;
  return bucket.count <= limit;
}
