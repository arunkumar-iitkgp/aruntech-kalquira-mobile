import { ConfigError } from './errors.js';

/**
 * Worker bindings. They are configured once per request by `configure()`;
 * a Worker's `env` is fixed for the lifetime of the isolate, so a module-level
 * reference is safe and keeps the ports of the old server modules readable.
 */
let bindings = null;
let reported = false;

const REQUIRED = ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_API_KEY'];

export function configure(next) {
  bindings = next ?? {};
  reportMissing();
  return bindings;
}

export function env() {
  if (!bindings) throw new Error('Worker env is not configured.');
  return bindings;
}

/** Logs any missing required binding once per isolate, without the values. */
function reportMissing() {
  if (reported) return;
  const missing = REQUIRED.filter((name) => !String(bindings?.[name] ?? '').trim());
  if (missing.length === 0) return;
  reported = true;
  console.error(
    `[config] missing required Worker bindings: ${missing.join(', ')}. ` +
      'Set them with `wrangler secret put <NAME>`.',
  );
}

/** Reads a binding the route cannot work without. */
export function requireBinding(name, message = `${name} is not configured on this Worker.`) {
  const value = String(env()[name] ?? '').trim();
  if (!value) {
    console.error(`[config] ${name} is empty; refusing the request.`);
    throw new ConfigError(message, { binding: name });
  }
  return value;
}

export function optionalBinding(name) {
  const value = env()[name];
  return value === undefined || value === null ? '' : String(value);
}

export const ownerEmails = () =>
  (optionalBinding('OWNER_EMAILS') || 'arunkumar.m20.iitkgp@gmail.com')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

export const isOwnerEmail = (email) =>
  Boolean(email) && ownerEmails().includes(String(email).toLowerCase());

export const packageName = () =>
  requireBinding(
    'GOOGLE_PLAY_PACKAGE_NAME',
    'GOOGLE_PLAY_PACKAGE_NAME is not configured, so Play purchases cannot be verified.',
  );

export function accessDays() {
  const value = Number(optionalBinding('ACCESS_DAYS') || 365);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 365;
}

export function offlineDays() {
  const value = Number(optionalBinding('OFFLINE_DAYS') || 7);
  return Number.isFinite(value) && value > 0 ? Math.min(30, Math.round(value)) : 7;
}

export function signingSecret() {
  return requireBinding(
    'CONTENT_SIGNING_SECRET',
    'CONTENT_SIGNING_SECRET is not configured, so offline packs cannot be signed.',
  );
}

/**
 * Public Firebase web config, used only by the owner dashboard's sign-in form.
 * The API key is a Worker binding (`wrangler secret put FIREBASE_API_KEY`) rather
 * than a literal in this file, so it can be rotated without a code change. An
 * empty binding is a configuration error, not something to paper over with a
 * committed fallback.
 */
export function firebaseWebConfig() {
  const projectId = optionalBinding('FIREBASE_PROJECT_ID') || 'kidsplay-a7433';
  const apiKey = optionalBinding('FIREBASE_API_KEY');
  if (!apiKey) {
    throw new ConfigError(
      'FIREBASE_API_KEY is not configured, so the owner dashboard cannot sign in. ' +
        'Set it with `wrangler secret put FIREBASE_API_KEY`.',
      { binding: 'FIREBASE_API_KEY' },
    );
  }
  return {
    apiKey,
    authDomain: optionalBinding('FIREBASE_AUTH_DOMAIN') || `${projectId}.firebaseapp.com`,
    projectId,
    appId: optionalBinding('FIREBASE_APP_ID') || '1:630725657065:android:541a1181a066c208b1cb78',
  };
}

export function firebaseProjectId() {
  const explicit = optionalBinding('FIREBASE_PROJECT_ID');
  if (explicit) return explicit;
  const account = serviceAccount('FIREBASE_SERVICE_ACCOUNT_JSON', { soft: true });
  return account?.project_id ?? '';
}

const accountCache = new Map();

/**
 * Parses one of the service-account JSON bindings. The JSON is stored as a
 * single Worker secret, never in source or git.
 */
export function serviceAccount(name, { soft = false } = {}) {
  if (accountCache.has(name)) return accountCache.get(name);
  const raw = optionalBinding(name);
  if (!raw) {
    if (soft) return null;
    throw new ConfigError(
      `${name} is not configured on this Worker. Add the service-account JSON with \`wrangler secret put ${name}\`.`,
      { binding: name },
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ConfigError(`${name} is not valid JSON. Paste the whole service-account key on one line.`, {
      binding: name,
    });
  }
  if (!parsed?.client_email || !parsed?.private_key) {
    throw new ConfigError(`${name} must include client_email and private_key.`, { binding: name });
  }
  accountCache.set(name, parsed);
  return parsed;
}
