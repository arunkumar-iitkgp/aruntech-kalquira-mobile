import { env } from './config.js';
import { scrubText } from './monitoring.js';

/**
 * Small, privacy-safe store for the operational events the Admin dashboard
 * shows: 5xx faults, refused auth, and rejected webhooks.
 *
 * Cloudflare keeps Worker logs for a short window only, so the summary endpoint
 * needs somewhere to read from. The store is deliberately tiny and boring:
 *
 *   • every event is scrubbed with the same redaction the error reporter uses
 *     (no emails, bearer tokens, payment keys or signed URL parameters);
 *   • the recent ring buffer and the hourly counters live in one KV value, so
 *     writing an event costs a single read and a single write;
 *   • when the `ADMIN_KV` namespace is not bound the module keeps an in-isolate
 *     buffer, and the summary reports `configured: false` instead of failing.
 *
 * KV is eventually consistent and two isolates can race a read-modify-write, so
 * a burst may lose one counter increment. That is acceptable for a dashboard;
 * it is never used for billing or account decisions. Never put child data or a
 * request body in here.
 */

const STORE_KEY = 'monitoring:log-store';
const MEMORY_LIMIT = 100;
const RECENT_LIMIT = 30;
const HOUR_MS = 3_600_000;
/** Eight days of hourly buckets, enough for a complete 7-day window. */
const BUCKET_HOURS = 24 * 8;

const AUTH_EVENTS = new Set([
  'authentication_failed',
  'authorization_failed',
  'rate_limited',
]);
const WEBHOOK_EVENTS = new Set([
  'webhook_rejected',
  'invalid_webhook',
  'invalid_signature',
  'webhook_failed',
]);

/** Ring buffer for this isolate, used when KV is absent or the read fails. */
const memory = [];
let scheduler = null;

/** Registers `ctx.waitUntil` so a KV write finishes after the response. */
export function attachEventScheduler(ctx) {
  scheduler = ctx && typeof ctx.waitUntil === 'function' ? ctx.waitUntil.bind(ctx) : null;
}

function kv() {
  try {
    const binding = env().ADMIN_KV;
    if (
      binding &&
      typeof binding.get === 'function' &&
      typeof binding.put === 'function'
    ) {
      return binding;
    }
  } catch {
    // Worker env is not configured (unit tests, scripts): memory only.
  }
  return null;
}

function classify(entry) {
  if (entry.status >= 500 || entry.event === 'server_error') return 'serverErrors';
  if (WEBHOOK_EVENTS.has(entry.event)) return 'webhookFailures';
  if (AUTH_EVENTS.has(entry.event)) return 'authFailures';
  return 'other';
}

const hourOf = (at) => Math.floor(at / HOUR_MS) * HOUR_MS;

/** Bucket shape: [hourStart, total, serverErrors, authFailures, webhookFailures]. */
function bumpBucket(buckets, entry) {
  const hour = hourOf(Date.parse(entry.at) || Date.now());
  let bucket = buckets.find((row) => row[0] === hour);
  if (!bucket) {
    bucket = [hour, 0, 0, 0, 0];
    buckets.push(bucket);
  }
  bucket[1] += 1;
  const kind = classify(entry);
  if (kind === 'serverErrors') bucket[2] += 1;
  else if (kind === 'authFailures') bucket[3] += 1;
  else if (kind === 'webhookFailures') bucket[4] += 1;
}

const trimBuckets = (buckets) =>
  buckets
    .filter((row) => Array.isArray(row) && Number.isFinite(row[0]))
    .sort((a, b) => a[0] - b[0])
    .slice(-BUCKET_HOURS);

const emptyCounts = () => ({
  serverErrors: 0,
  authFailures: 0,
  webhookFailures: 0,
  total: 0,
});

function countsInWindow(buckets, hours, now) {
  const since = now - hours * HOUR_MS;
  const counts = emptyCounts();
  for (const [hour, total, serverErrors, authFailures, webhookFailures] of buckets) {
    if (hour < since) continue;
    counts.total += Number(total) || 0;
    counts.serverErrors += Number(serverErrors) || 0;
    counts.authFailures += Number(authFailures) || 0;
    counts.webhookFailures += Number(webhookFailures) || 0;
  }
  return counts;
}

function bucketsFrom(events) {
  const buckets = [];
  for (const entry of events) bumpBucket(buckets, entry);
  return trimBuckets(buckets);
}

/**
 * Stores one redacted event. Synchronous by contract so existing log callers do
 * not have to become async; the KV write is scheduled and never throws.
 */
export function recordServerEvent({
  level = 'error',
  event = 'server_error',
  route = null,
  method = null,
  status = null,
  message = null,
  at = Date.now(),
} = {}) {
  const entry = {
    at: new Date(at).toISOString(),
    level: String(level).slice(0, 16),
    event: String(event).slice(0, 64),
    route: route ? scrubText(String(route)).slice(0, 120) : null,
    method: method ? String(method).slice(0, 10) : null,
    status: Number.isInteger(status) ? status : null,
    summary: message ? scrubText(String(message)).slice(0, 200) : null,
  };

  memory.unshift(entry);
  if (memory.length > MEMORY_LIMIT) memory.length = MEMORY_LIMIT;

  const store = kv();
  if (store) {
    const task = persist(store, entry).catch((error) => {
      console.warn('[eventStore] could not persist an event', error?.message ?? error);
    });
    if (scheduler) {
      try {
        scheduler(task);
      } catch {
        void task;
      }
    } else {
      void task;
    }
  }
  return entry;
}

async function persist(store, entry) {
  const current = (await store.get(STORE_KEY, 'json')) || {};
  const events = Array.isArray(current.events) ? current.events : [];
  const buckets = Array.isArray(current.buckets) ? current.buckets : [];
  events.unshift(entry);
  bumpBucket(buckets, entry);
  await store.put(
    STORE_KEY,
    JSON.stringify({
      events: events.slice(0, MEMORY_LIMIT),
      buckets: trimBuckets(buckets),
      updatedAt: new Date().toISOString(),
    }),
  );
}

/**
 * Reads the stored events and counters. Never throws: an unbound namespace or a
 * failed read degrades to the in-isolate buffer with a flag the UI explains.
 */
export async function readEventStore({ now = Date.now() } = {}) {
  const store = kv();
  let data = null;
  let degraded = false;

  if (store) {
    try {
      data = await store.get(STORE_KEY, 'json');
    } catch (error) {
      degraded = true;
      console.warn('[eventStore] could not read the log store', error?.message ?? error);
    }
  }

  const persisted = !degraded && data && Array.isArray(data.events);
  const events = persisted ? data.events : memory;
  const buckets = persisted
    ? Array.isArray(data.buckets)
      ? data.buckets
      : bucketsFrom(events)
    : bucketsFrom(events);

  return {
    configured: Boolean(store) && !degraded,
    degraded,
    source: persisted ? 'kv' : 'memory',
    windowHours: 24,
    counts: {
      last24h: countsInWindow(buckets, 24, now),
      last7d: countsInWindow(buckets, 24 * 7, now),
    },
    events: events.slice(0, RECENT_LIMIT),
  };
}
