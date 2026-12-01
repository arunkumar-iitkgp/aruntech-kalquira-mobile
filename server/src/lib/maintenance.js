import { env, optionalBinding } from './config.js';
import { ConfigError } from './errors.js';
import { json } from './http.js';

/**
 * Instant maintenance mode.
 *
 * The flag is read on every request at the top of the Worker's fetch handler.
 * When it is on, normal API traffic is refused with a 503 that carries the JSON
 * the app understands plus `Retry-After`, while `/health`, `/config`, verified
 * admin routes and the signature-checked payment webhooks keep working.
 *
 * Where the value lives, in precedence order:
 *
 *   1. Cloudflare KV (`ADMIN_KV`, key `maintenance-mode`). This is what the
 *      Admin toggle writes, so it can be flipped without a deploy.
 *   2. The `MAINTENANCE_MODE` var/secret ("true" or "false"), which matches the
 *      dashboard/Wrangler workflow. It is the fallback when KV holds no value.
 *
 * Both are optional: with neither set the app is open, which is the default.
 */

export const MAINTENANCE_MESSAGE = 'Please try again in some time.';
export const RETRY_AFTER_SECONDS = 300;
const KV_KEY = 'maintenance-mode';

function store() {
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
    // Worker env is not configured (unit tests, local scripts).
  }
  return null;
}

export const maintenanceStoreAvailable = () => Boolean(store());

/**
 * The value this isolate last wrote. Cloudflare KV is eventually consistent, so
 * the Worker that handled the toggle can still read the old value for a short
 * while. Remembering the write here makes the emergency switch take effect on
 * this isolate immediately, instead of waiting for KV to propagate while user
 * traffic is still open.
 */
let localWrite = null;
const LOCAL_WRITE_TTL_MS = 5 * 60_000;

const freshLocalWrite = (kv) => {
  if (!kv || !localWrite || localWrite.store !== kv) return null;
  if (Date.now() - localWrite.at > LOCAL_WRITE_TTL_MS) {
    localWrite = null;
    return null;
  }
  return localWrite;
};

const envFlag = () => {
  try {
    const value = String(optionalBinding('MAINTENANCE_MODE') ?? '')
      .trim()
      .toLowerCase();
    return value === 'true' || value === '1' || value === 'on' || value === 'yes';
  } catch {
    return false;
  }
};

/**
 * Resolves the current flag. A KV read failure falls back to the environment
 * var rather than closing the app on an infrastructure hiccup.
 */
export async function readMaintenance() {
  const kv = store();

  // A toggle made by this isolate applies before KV catches up.
  const written = freshLocalWrite(kv);
  if (written) {
    return {
      enabled: written.enabled,
      source: 'kv',
      canToggle: true,
      storeAvailable: true,
    };
  }

  if (kv) {
    try {
      const stored = await kv.get(KV_KEY);
      if (stored === 'true' || stored === 'false') {
        return {
          enabled: stored === 'true',
          source: 'kv',
          canToggle: true,
          storeAvailable: true,
        };
      }
    } catch (error) {
      console.warn('[maintenance] KV read failed', error?.message ?? error);
    }
  }

  const enabled = envFlag();
  return {
    enabled,
    source: enabled ? 'environment' : 'default',
    canToggle: Boolean(kv),
    storeAvailable: Boolean(kv),
  };
}

/**
 * Writes the flag to KV. Without the namespace the operator must use Wrangler.
 *
 * The result is the state that was just saved, not a read-back: a KV read right
 * after a write can still return the old value from the edge cache, which made
 * the Admin switch snap back to its previous state. Other regions pick the new
 * value up as KV propagates (normally seconds, at most a minute).
 */
export async function setMaintenance(enabled) {
  const kv = store();
  if (!kv) {
    throw new ConfigError(
      'Maintenance mode needs the ADMIN_KV namespace before it can be toggled from the app. ' +
        'Bind a KV namespace as ADMIN_KV, or set MAINTENANCE_MODE with Wrangler.',
      { binding: 'ADMIN_KV' },
    );
  }
  await kv.put(KV_KEY, enabled ? 'true' : 'false');
  localWrite = { store: kv, enabled: Boolean(enabled), at: Date.now() };
  return {
    enabled: Boolean(enabled),
    source: 'kv',
    canToggle: true,
    storeAvailable: true,
  };
}

/** The exact refusal the app's maintenance screen keys off. */
export function maintenanceResponse() {
  return json({ maintenance: true, message: MAINTENANCE_MESSAGE }, 503, {
    'Retry-After': String(RETRY_AFTER_SECONDS),
  });
}
