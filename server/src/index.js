import crypto from 'node:crypto';
import { Router } from 'itty-router';
import { adminPage } from './adminPage.js';
import { deleteConsent, getConsent, recordConsent } from './consent.js';
import { buildOfflinePack, getPaper, listPapers, offlineDays, publishPaper, verifyOfflinePack } from './content.js';
import {
  adminView,
  consumeAllowance,
  deleteEntitlement,
  ensureEntitlement,
  entitlementFromClaims,
  entitledToClass,
  getEntitlement,
  grantOwnerPlan,
  listEntitlements,
  PLAN,
  revokeAccess,
  setAccessRequest,
} from './entitlement.js';
import { parseAdminClass, parseGrade } from './grades.js';
import { attachWaitUntil, background } from './lib/background.js';
import { cached, cacheStats, invalidate } from './lib/cache.js';
import { AuthError, deleteUser, findUser, getUser, listUsers, verifyIdToken } from './lib/firebaseAuth.js';
import { configure, isOwnerEmail, optionalBinding } from './lib/config.js';
import { HttpError } from './lib/errors.js';
import { attachEventScheduler, recordServerEvent } from './lib/eventStore.js';
import { appReleaseInfo, fallbackMonitoringSummary, getMonitoringSummary } from './lib/health.js';
import { bearerToken, errorResponse, html, json, noStore, queryParam, readJson } from './lib/http.js';
import {
  maintenanceResponse,
  MAINTENANCE_MESSAGE,
  RETRY_AFTER_SECONDS,
  readMaintenance,
  setMaintenance,
} from './lib/maintenance.js';
import { captureException, logRequest, monitoringStats } from './lib/monitoring.js';
import { allow } from './lib/rateLimit.js';
import { logSecurityEvent, securityEventFor } from './lib/security.js';
import {
  changeParentPin,
  confirmParentPinReset,
  deleteParentPin,
  ParentPinError,
  parentPinStatus,
  requestParentPinReset,
  setupParentPin,
  verifyParentPin,
} from './parentPin.js';
import { PlayError, verifyPlayPurchase } from './play.js';
import {
  createRazorpayOrder,
  handleRazorpayWebhook,
  razorpayCatalog,
  verifyRazorpayPayment,
} from './razorpay.js';
import {
  addPushToken,
  notifyOwnersOfRequest,
  pushTokenCount,
  removePushTokenForUser,
  removePushTokensForUser,
  sendPushNotification,
  sendTestNotification,
} from './push.js';
import { handleRtdn } from './rtdn.js';

/**
 * kalquira payment API on Cloudflare Workers.
 *
 * The old Express app is ported route for route to Fetch API handlers: the same
 * paths, request bodies, responses and status codes, so the Android app and the
 * owner dashboard keep working unchanged.
 *
 * Every secret arrives through a Worker binding (`wrangler secret put ...`);
 * nothing here reads a file, a .env or a hardcoded key.
 */

const router = Router();

/* ------------------------------------------------------------------ *
 * Auth guards
 * ------------------------------------------------------------------ */

async function requireUser(request) {
  const token = bearerToken(request);
  if (!token) throw new HttpError('Sign in to continue.', 401, 'unauthorized');
  try {
    return await verifyIdToken(token);
  } catch (error) {
    if (error instanceof AuthError) {
      throw new HttpError('Your session expired. Sign in again.', 401, 'unauthorized');
    }
    throw error;
  }
}

async function requireOwner(request) {
  const token = bearerToken(request);
  if (!token) throw new HttpError('Sign in as the owner to continue.', 401, 'unauthorized');

  let user;
  try {
    user = await verifyIdToken(token);
  } catch (error) {
    if (error instanceof AuthError) {
      throw new HttpError('Your session expired. Sign in again.', 401, 'unauthorized');
    }
    throw error;
  }

  if (!user.email || !isOwnerEmail(user.email)) {
    throw new HttpError('Only the app owner can manage access.', 403, 'forbidden');
  }
  return user;
}

/**
 * Wraps a route so every failure becomes the JSON error shape the app already
 * handles (and a 5xx never echoes an internal stack or a secret).
 */
function handled(fallback, handler) {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      if (error instanceof ParentPinError) {
        logRejectedRequest(request, error.status, error.code);
        return json({ error: error.message, code: error.code }, error.status);
      }
      if (error instanceof PlayError) {
        logRejectedRequest(request, error.status, null);
        return json({ error: error.message }, error.status);
      }
      if (error instanceof HttpError) {
        // A 5xx is still a server fault (Firestore, Google, configuration) and
        // belongs in the error dashboard; 4xx is the caller's problem.
        if (error.status >= 500) {
          reportServerFault(request, error, error.status);
        } else {
          logRejectedRequest(request, error.status, error.code);
        }
        return errorResponse(error);
      }
      // An unexpected failure: capture the stack with the route that hit it.
      const eventId = reportServerFault(request, error, 500);
      return json({ error: fallback, eventId }, 500);
    }
  };
}

/**
 * Reports one 5xx: the Sentry/log capture, plus the sanitized entry the Admin
 * dashboard reads. The event store already redacts, and the caller's error
 * message never includes a request body.
 */
function reportServerFault(request, error, status) {
  const route = new URL(request.url).pathname;
  const eventId = captureException(error, { route, method: request.method, status });
  recordServerEvent({
    level: 'error',
    event: 'server_error',
    route,
    method: request.method,
    status,
    message: error?.message ?? 'request failed',
  });
  return eventId;
}

/**
 * Structured, privacy-safe audit line for one owner action. The target account
 * is identified by its opaque uid only; no email, child profile or payment
 * payload is written.
 */
function auditOwnerAction(request, owner, event, detail = {}) {
  logSecurityEvent(event, {
    level: 'info',
    route: new URL(request.url).pathname,
    method: request.method,
    status: 200,
    uid: detail.uid ?? null,
    detail: { by: owner?.uid ?? null, ...detail },
  });
}

/**
 * Writes one redacted security line for a refused request. Only the route,
 * method, status and the public error code are kept: no headers, body, token,
 * PIN or payment payload is ever read into the log.
 */
function logRejectedRequest(request, status, code) {
  const event = securityEventFor(status, code);
  if (!event) return;
  logSecurityEvent(event, {
    route: new URL(request.url).pathname,
    method: request.method,
    status,
    detail: { code: typeof code === 'string' ? code.slice(0, 48) : null },
  });
}

/* ------------------------------------------------------------------ *
 * Shared shapes
 * ------------------------------------------------------------------ */

function publicUser(user, entitlement) {
  return {
    uid: user.uid,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    disabled: Boolean(user.disabled),
    createdAt: user.metadata?.creationTime ?? null,
    lastSignInAt: user.metadata?.lastSignInTime ?? null,
    premiumSince: entitlement?.purchasedAt ? Date.parse(entitlement.purchasedAt) : null,
    premiumVia: entitlement?.source ?? null,
    ...adminView(entitlement),
  };
}

/** Test papers follow the Firestore entitlement, not the signed token claims. */
async function userEntitledToClass(uid, grade) {
  const entitlement = await getEntitlement(uid);
  return entitledToClass(entitlement, grade);
}

/* ------------------------------------------------------------------ *
 * Health + owner dashboard
 * ------------------------------------------------------------------ */

router.get('/health', () =>
  json({
    ok: true,
    store: 'google-play',
    entitlements: 'firestore',
    runtime: 'cloudflare-workers',
  }),
);

/**
 * Public maintenance status. The app checks this at launch, and it stays
 * reachable while the rest of the API is closed for a patch.
 */
router.get('/config', async () => {
  // This route stays up during an incident, so a config read failure must not
  // turn it into a 503 that hides the app's maintenance screen.
  const maintenance = await readMaintenance().catch(() => ({ enabled: false }));
  const app = appReleaseInfo();
  return noStore(
    json({
      ok: true,
      maintenance: maintenance.enabled,
      message: maintenance.enabled ? MAINTENANCE_MESSAGE : null,
      retryAfterSeconds: RETRY_AFTER_SECONDS,
      version: app.version,
      build: app.buildLabel,
    }),
  );
});

/** Operational counters are for the owner, not the public internet. */
router.get(
  '/api/health/details',
  handled('Could not read the health counters.', async (request) => {
    await requireOwner(request);
    return noStore(json({ ok: true, cache: cacheStats(), monitoring: monitoringStats() }));
  }),
);

router.get('/admin', () => html(adminPage()));

/** Number of owner devices registered for alerts; handy for setup checks. */
router.get(
  '/api/push/devices',
  handled('Could not count the owner devices.', async (request) => {
    await requireOwner(request);
    return json({ devices: await pushTokenCount() });
  }),
);

/**
 * The owner listing changes only when someone signs up or the owner acts, so
 * it is cached briefly. Every owner action below clears it, which keeps the
 * screen honest while saving the full account scan on the app's 30 s polls.
 */
const ADMIN_USERS_KEY = 'admin:users';
const ADMIN_USERS_TTL_MS = 15_000;
const forgetAdminUsers = () => invalidate(ADMIN_USERS_KEY);

async function loadAdminUsers() {
  // The entitlement snapshot and the auth pages are independent, so they run
  // together instead of one after the other.
  const entitlementsPromise = listEntitlements();
  const accounts = [];
  let pageToken;
  do {
    const result = await listUsers(1000, pageToken);
    accounts.push(...result.users);
    pageToken = result.pageToken;
  } while (pageToken);
  const entitlements = await entitlementsPromise;

  const users = accounts.map((user) =>
    publicUser(
      user,
      // An account without a stored document is resolved from its claims in
      // memory. Reading each one from Firestore made this route cost one serial
      // round trip per account, which is what made the owner screen crawl.
      entitlements.get(user.uid) ?? entitlementFromClaims(user.uid, user.customClaims ?? {}),
    ),
  );

  users.sort((a, b) => String(b.lastSignInAt ?? '').localeCompare(String(a.lastSignInAt ?? '')));
  return users;
}

/** Every account in the Firebase project, with its access state. */
router.get(
  '/api/admin/users',
  handled('Could not load the accounts.', async (request) => {
    await requireOwner(request);
    const users = await cached(ADMIN_USERS_KEY, ADMIN_USERS_TTL_MS, loadAdminUsers);
    return json({ users });
  }),
);

/* ------------------------------------------------------------------ *
 * System health + maintenance (owner only)
 * ------------------------------------------------------------------ */

/**
 * One read for the Admin's System Health screen: Sentry issues, the Play
 * vitals link and the Worker's sanitized error log. Same owner check as the
 * account listing, so a parent token gets 403 here too. No secret ever leaves
 * the Worker — only counts, titles, timestamps and links.
 */
const monitoringSummary = handled(
  'Could not load the monitoring summary.',
  async (request) => {
    await requireOwner(request);
    let summary;
    try {
      summary = await getMonitoringSummary();
    } catch (error) {
      // A bug here must not blank the owner's dashboard: answer 200 with a
      // payload that explains each source instead of a generic 500.
      console.error('[health] summary failed', error?.message ?? error);
      summary = fallbackMonitoringSummary();
    }
    return noStore(json(summary));
  },
);
router.get('/admin/monitoring-summary', monitoringSummary);
router.get('/api/admin/monitoring-summary', monitoringSummary);

/** Current maintenance flag, and whether this Worker can toggle it. */
const maintenanceStatus = handled(
  'Could not read the maintenance mode.',
  async (request) => {
    await requireOwner(request);
    const status = await readMaintenance();
    return noStore(
      json({
        ok: true,
        maintenance: status.enabled,
        source: status.source,
        canToggle: status.canToggle,
        storeAvailable: status.storeAvailable,
        message: MAINTENANCE_MESSAGE,
        retryAfterSeconds: RETRY_AFTER_SECONDS,
      }),
    );
  },
);
router.get('/admin/maintenance', maintenanceStatus);
router.get('/api/admin/maintenance', maintenanceStatus);

/** Emergency switch: halts every non-admin API route with a 503. */
const maintenanceToggle = handled(
  'Could not change the maintenance mode.',
  async (request) => {
    const owner = await requireOwner(request);
    const body = await readJson(request);
    if (typeof body.enabled !== 'boolean') {
      throw new HttpError('Pass `enabled` as true or false.', 400);
    }
    const status = await setMaintenance(body.enabled);
    auditOwnerAction(request, owner, 'maintenance_toggled', {
      enabled: Boolean(status.enabled),
      source: status.source,
    });
    return noStore(
      json({
        ok: true,
        maintenance: status.enabled,
        source: status.source,
        canToggle: status.canToggle,
        storeAvailable: status.storeAvailable,
        message: MAINTENANCE_MESSAGE,
        retryAfterSeconds: RETRY_AFTER_SECONDS,
      }),
    );
  },
);
router.post('/admin/maintenance', maintenanceToggle);
router.post('/api/admin/maintenance', maintenanceToggle);

/* ------------------------------------------------------------------ *
 * Access requests + account deletion
 * ------------------------------------------------------------------ */

/**
 * A signed-in user asks the owner for the full-access plan. Duplicate pending
 * asks are not created twice.
 */
router.post(
  '/api/access/request',
  handled('Could not send the request.', async (request) => {
    const user = await requireUser(request);
    if (!allow(`access:${user.uid}`, 4, 60_000)) {
      throw new HttpError('Too many requests. Please try again in a minute.', 429);
    }
    const body = await readJson(request);

    let grade = null;
    const rawGrade = body.grade;
    if (rawGrade !== undefined && rawGrade !== null && rawGrade !== '') {
      try {
        grade = parseGrade(rawGrade);
      } catch (error) {
        throw new HttpError(error.message, 400);
      }
    }
    const wantsFull = grade === null;

    const account = await getUser(user.uid);
    const email = account?.email ?? user.email ?? null;
    const entitlement = await ensureEntitlement({
      uid: user.uid,
      email,
      owner: isOwnerEmail(email),
      claims: user.customClaims ?? {},
    });

    if (wantsFull && (entitlement.plan === PLAN.FAMILY || entitlement.plan === PLAN.LIFETIME)) {
      return json({ ok: true, status: 'approved', plan: 'full' });
    }
    if (!wantsFull && entitlement.plan === PLAN.SINGLE && entitlement.classes.includes(grade)) {
      return json({ ok: true, status: 'approved', plan: 'class', grade });
    }

    const existing = entitlement.accessRequest;
    const sameTarget = wantsFull ? existing?.plan === 'full' : existing?.grade === grade;
    if (existing?.status === 'pending' && sameTarget) {
      return json({
        ok: true,
        status: 'pending',
        plan: wantsFull ? 'full' : 'class',
        grade,
        requestedAt: existing.at ?? null,
      });
    }
    if (existing?.status === 'denied' && Date.now() - Number(existing.at ?? 0) < 10 * 60 * 1000) {
      throw new HttpError(
        'The owner just reviewed this account. Please wait a few minutes before asking again.',
        429,
      );
    }

    const requestedAt = Date.now();
    const pending = {
      status: 'pending',
      at: requestedAt,
      plan: wantsFull ? 'full' : 'class',
      email,
    };
    if (!wantsFull) pending.grade = grade;
    await setAccessRequest(user.uid, pending);

    // The request is already saved; the push runs after the response so it is
    // never cancelled when the Worker returns.
    background(request, () =>
      notifyOwnersOfRequest({
        email,
        grade,
        plan: wantsFull ? 'full' : 'class',
        requestedAt,
      }),
    );

    return json({
      ok: true,
      status: 'pending',
      plan: wantsFull ? 'full' : 'class',
      grade,
      requestedAt,
    });
  }),
);

/**
 * A signed-in user deletes their own account for good. Only the account named by
 * the caller's own ID token can be removed.
 */
router.post(
  '/api/account/delete',
  handled('Could not delete the account. Please try again.', async (request) => {
    const { uid } = await requireUser(request);

    await deleteEntitlement(uid).catch((error) => {
      console.warn('entitlement delete failed', uid, error.message);
    });
    // The consent receipt is account data too, so erasure removes it as well.
    await deleteConsent(uid).catch((error) => {
      console.warn('consent delete failed', uid, error.message);
    });
    await deleteParentPin(uid);
    // No device should keep receiving request alerts for a deleted account.
    await removePushTokensForUser(uid).catch((error) => {
      console.warn('push token delete failed', uid, error.message);
    });
    try {
      await deleteUser(uid);
    } catch (error) {
      if (error?.code === 'auth/user-not-found') return json({ deleted: true });
      throw error;
    }
    await forgetAdminUsers();
    logSecurityEvent('account_deleted', {
      level: 'info',
      route: '/api/account/delete',
      method: 'POST',
      status: 200,
      uid,
    });
    return json({ deleted: true });
  }),
);

/* ------------------------------------------------------------------ *
 * Parent controls (PIN setup, verification, reset)
 * ------------------------------------------------------------------ *
 *
 * Firestore holds a salted scrypt hash, never the PIN. Every route is bound to
 * the caller's own Firebase ID token, and attempt limits plus reset-code expiry
 * are enforced server-side.
 */

async function accountFor(user) {
  const account = await getUser(user.uid);
  if (!account) throw new HttpError('Your session expired. Sign in again.', 401, 'unauthorized');
  return account;
}

/** Whether this account has a PIN, and whether the gate is locked right now. */
router.get(
  '/api/parent/pin/status',
  handled('Could not check the parent PIN. Please try again.', async (request) => {
    const account = await accountFor(await requireUser(request));
    return noStore(json(await parentPinStatus(account.uid, account.email ?? null)));
  }),
);

/** Creates the first PIN for this account. */
router.post(
  '/api/parent/pin/setup',
  handled('Could not save the parent PIN. Please try again.', async (request) => {
    const account = await accountFor(await requireUser(request));
    const body = await readJson(request);
    return json(
      await setupParentPin(account.uid, account.email ?? null, body.pin, (task) =>
        background(request, task),
      ),
    );
  }),
);

/** Checks a PIN. The client only keeps an in-memory unlock flag. */
router.post(
  '/api/parent/pin/verify',
  handled('Could not check the parent PIN. Please try again.', async (request) => {
    const user = await requireUser(request);
    const body = await readJson(request);
    const result = await verifyParentPin(user.uid, body.pin);
    return noStore(json({ ...result, verifiedAt: Date.now() }));
  }),
);

/** Changes a known PIN from an already unlocked parent session. */
router.post(
  '/api/parent/pin/change',
  handled('Could not change the parent PIN. Please try again.', async (request) => {
    const user = await requireUser(request);
    const body = await readJson(request);
    return json(
      await changeParentPin(user.uid, body.currentPin, body.pin, (task) =>
        background(request, task),
      ),
    );
  }),
);

/** Emails a short-lived, single-use reset code to the verified address. */
router.post(
  '/api/parent/pin/reset/request',
  handled('Could not send the reset code. Please try again.', async (request) => {
    const user = await requireUser(request);
    if (!allow(`pin-reset:${user.uid}`, 5, 10 * 60_000)) {
      throw new HttpError('Too many reset emails. Please try again later.', 429);
    }
    const account = await accountFor(user);
    const result = await requestParentPinReset(
      account.uid,
      account.email ?? user.email ?? null,
      account.emailVerified,
    );
    return noStore(json(result));
  }),
);

/** Checks the emailed code and sets the new PIN in one step. */
router.post(
  '/api/parent/pin/reset/confirm',
  handled('Could not reset the parent PIN. Please try again.', async (request) => {
    const user = await requireUser(request);
    const body = await readJson(request);
    return json(await confirmParentPinReset(user.uid, body.code, body.pin));
  }),
);

/* ------------------------------------------------------------------ *
 * Owner device alerts
 * ------------------------------------------------------------------ */

/**
 * Any signed-in account can register this device, so the owner can target
 * parents and not only the owner's own phones. Registering on every launch
 * refreshes `lastOpenedAt`, which drives the inactive-audience targeting.
 */
router.post(
  '/api/push/register',
  handled('Could not register the device.', async (request) => {
    const user = await requireUser(request);
    const { token, platform, appVersion } = await readJson(request);
    if (typeof token !== 'string' || token.trim().length < 20 || token.length > 4096) {
      throw new HttpError('A valid device push token is required.', 400);
    }
    const owner = isOwnerEmail(user.email);
    await addPushToken(token, {
      platform: typeof platform === 'string' ? platform.slice(0, 32) : 'unknown',
      uid: user.uid,
      email: user.email ?? null,
      isOwner: owner,
      appVersion: typeof appVersion === 'string' ? appVersion.slice(0, 40) : null,
      lastOpenedAt: Date.now(),
    });
    return json({ ok: true, isOwner: owner });
  }),
);

router.post(
  '/api/push/unregister',
  handled('Could not remove the device.', async (request) => {
    const user = await requireUser(request);
    const { token } = await readJson(request);
    if (typeof token !== 'string') {
      throw new HttpError('Pass the device push token to remove.', 400);
    }
    // Any signed-in caller may remove only the token this device registered,
    // so signing out actually stops alerts without letting one account delete
    // another account's device.
    return json({ ok: true, devices: await removePushTokenForUser(token, user.uid) });
  }),
);

/** Admin screen button: sends a real FCM alert to every registered owner device. */
router.post(
  '/api/push/test',
  handled('Could not send the test notification.', async (request) => {
    await requireOwner(request);
    return json(await sendTestNotification());
  }),
);

/** Only in-app routes: no external links and no `javascript:` URLs. */
const SAFE_ROUTE = /^\/[A-Za-z0-9\-_/[\]]*(\?[A-Za-z0-9\-_.~%&=:/]*)?$/;

const PUSH_TARGET_MODES = new Set(['all', 'user', 'inactive']);

/**
 * Validates the Admin composer payload so a typo becomes a clear 400 instead of
 * a half-sent campaign. The returned object is exactly what `sendPushNotification`
 * expects.
 */
function parsePushSend(body) {
  const title = String(body.title ?? '').trim();
  if (!title) throw new HttpError('Enter a notification title.', 400);
  if (title.length > 120) throw new HttpError('Keep the title under 120 characters.', 400);

  const text = String(body.body ?? '').trim();
  if (!text) throw new HttpError('Enter the notification message.', 400);
  if (text.length > 500) throw new HttpError('Keep the message under 500 characters.', 400);

  let url = '/admin';
  const rawUrl = String(body.url ?? '').trim();
  if (rawUrl) {
    if (!SAFE_ROUTE.test(rawUrl)) {
      throw new HttpError('Use an in-app route such as /admin or /requests.', 400);
    }
    url = rawUrl;
  }

  const type =
    typeof body.type === 'string' && body.type.trim()
      ? body.type.trim().slice(0, 40)
      : 'admin_broadcast';

  const rawTarget = body.target ?? { mode: 'all' };
  if (!rawTarget || typeof rawTarget !== 'object' || Array.isArray(rawTarget)) {
    throw new HttpError('Choose who receives the notification.', 400);
  }

  const mode = String(rawTarget.mode ?? 'all').toLowerCase();
  if (!PUSH_TARGET_MODES.has(mode)) {
    throw new HttpError('Choose target mode all, user or inactive.', 400);
  }

  const target = { mode };
  if (mode === 'all') {
    if (rawTarget.platform) target.platform = String(rawTarget.platform).slice(0, 32);
    if (rawTarget.role === 'owner' || rawTarget.role === 'user') target.role = rawTarget.role;
  } else if (mode === 'user') {
    for (const key of ['uid', 'email', 'token', 'deviceId', 'value']) {
      if (typeof rawTarget[key] === 'string' && rawTarget[key].trim()) {
        target[key] = rawTarget[key].trim().slice(0, 4096);
      }
    }
    if (!target.uid && !target.email && !target.token && !target.deviceId && !target.value) {
      throw new HttpError('Enter the email, uid or device token to notify.', 400);
    }
  } else {
    const days = Number(rawTarget.days ?? 7);
    if (!Number.isFinite(days) || days <= 0 || days > 365) {
      throw new HttpError('Enter the inactive period as 1 to 365 days.', 400);
    }
    target.days = Math.round(days);
  }

  return { title, body: text, url, type, target };
}

/**
 * Owner-only composer: sends one notification to all devices, one account or
 * device, or devices that have not opened the app for N days. Reports the
 * delivery, failure and prune counts so the Admin screen can be honest about
 * what happened.
 */
router.post(
  '/api/push/send',
  handled('Could not send the notification.', async (request) => {
    await requireOwner(request);
    const payload = parsePushSend(await readJson(request));
    return json(await sendPushNotification(payload));
  }),
);

/* ------------------------------------------------------------------ *
 * Owner access management
 * ------------------------------------------------------------------ */

/** Owner approves a pending request: full access by default, or one class. */
router.post(
  '/api/admin/approve',
  handled('Could not approve that account.', async (request) => {
    const owner = await requireOwner(request);
    const { email, uid, grade, plan } = await readJson(request);
    if (!email && !uid) throw new HttpError('Pass the account to approve.', 400);

    const user = await findUser(email || uid);
    const current = await getEntitlement(user.uid);
    const request_ = current?.accessRequest;
    const chosen = grade ?? request_?.grade;
    const wantsFull =
      plan === 'full' ||
      plan === PLAN.FAMILY ||
      plan === PLAN.LIFETIME ||
      (!plan && (chosen === undefined || chosen === null));

    const result = wantsFull
      ? await grantOwnerPlan(user.uid, { plan: PLAN.FAMILY })
      : await grantOwnerPlan(user.uid, { plan: PLAN.SINGLE, grade: chosen });
    await setAccessRequest(user.uid, null);
    await forgetAdminUsers();
    auditOwnerAction(request, owner, 'admin_access_approved', {
      uid: user.uid,
      plan: result.plan,
      grade: wantsFull ? null : chosen,
    });
    return json({ ok: true, plan: result.plan, status: result.status });
  }),
);

/** Owner denies a pending request. The account keeps the free preview. */
router.post(
  '/api/admin/deny',
  handled('Could not deny that account.', async (request) => {
    const owner = await requireOwner(request);
    const { email, uid } = await readJson(request);
    if (!email && !uid) throw new HttpError('Pass the account to deny.', 400);

    const user = await findUser(email || uid);
    const result = await setAccessRequest(user.uid, {
      status: 'denied',
      at: Date.now(),
      by: owner.email ?? null,
    });
    await forgetAdminUsers();
    auditOwnerAction(request, owner, 'admin_access_denied', { uid: user.uid });
    return json({ ok: true, ...result });
  }),
);

/** Give the full-access plan (or one class) to any account for a year. */
router.post(
  '/api/admin/grant',
  handled('Could not find that account.', async (request) => {
    const owner = await requireOwner(request);
    const { email, grade, days, plan } = await readJson(request);
    if (!email) throw new HttpError('Enter the email to unlock.', 400);

    const hasGrade = grade !== undefined && grade !== null && grade !== '';
    let gradeNumber = null;
    if (hasGrade) {
      try {
        gradeNumber = parseAdminClass(grade);
      } catch (error) {
        throw new HttpError(error.message, 400);
      }
    }

    const user = await findUser(email);
    const chosenPlan =
      plan === PLAN.LIFETIME || plan === 'lifetime'
        ? PLAN.LIFETIME
        : hasGrade || plan === PLAN.SINGLE || plan === 'class'
          ? PLAN.SINGLE
          : PLAN.FAMILY;
    const result = await grantOwnerPlan(user.uid, {
      plan: chosenPlan,
      grade: gradeNumber,
      days: Number(days) || 365,
    });
    await forgetAdminUsers();
    auditOwnerAction(request, owner, 'admin_access_granted', {
      uid: user.uid,
      plan: result.plan,
      grade: gradeNumber,
      days: Number(days) || 365,
    });
    return json({ ok: true, plan: result.plan, status: result.status, ...adminView(result) });
  }),
);

/** Take one class away, or every paid class when no class is passed. */
router.post(
  '/api/admin/revoke',
  handled('Could not find that account.', async (request) => {
    const owner = await requireOwner(request);
    const { email, grade } = await readJson(request);
    if (!email) throw new HttpError('Enter the email to revoke.', 400);

    let gradeNumber;
    if (grade !== undefined && grade !== null && grade !== '') {
      try {
        gradeNumber = parseAdminClass(grade);
      } catch (error) {
        throw new HttpError(error.message, 400);
      }
    }

    const user = await findUser(email);
    const result = await revokeAccess(user.uid, { grade: gradeNumber });
    await forgetAdminUsers();
    auditOwnerAction(request, owner, 'admin_access_revoked', {
      uid: user.uid,
      grade: gradeNumber ?? null,
    });
    return json({ ok: true, plan: result?.plan ?? PLAN.FREE, ...adminView(result) });
  }),
);

/* ------------------------------------------------------------------ *
 * Test papers
 * ------------------------------------------------------------------ */

/** Test-paper list for one class. Metadata only; questions need entitlement. */
router.get(
  '/api/content/papers',
  handled('Could not load the test papers.', async (request) => {
    await requireUser(request);
    let grade;
    try {
      grade = parseGrade(queryParam(request, 'grade'));
    } catch (error) {
      throw new HttpError(error.message, 400);
    }
    return noStore(json({ grade, offlineDays: offlineDays(), papers: await listPapers(grade) }));
  }),
);

/** One paper with its questions. Paid access only. */
router.get(
  '/api/content/papers/:id',
  handled('Could not load that test paper.', async (request) => {
    const user = await requireUser(request);
    const paper = await getPaper(request.params.id);
    if (!paper) throw new HttpError('That test paper was not found.', 404);
    if (!(await userEntitledToClass(user.uid, paper.grade))) {
      throw new HttpError(
        'Test papers are included with class access. Unlock this class to continue.',
        403,
      );
    }
    return noStore(json({ paper }));
  }),
);

/** A paid account downloads a class's papers for offline use. */
router.post(
  '/api/content/offline',
  handled('Could not prepare the offline pack.', async (request) => {
    const user = await requireUser(request);
    const body = await readJson(request);
    let grade;
    try {
      grade = parseGrade(body.grade);
    } catch (error) {
      throw new HttpError(error.message, 400);
    }
    if (!(await userEntitledToClass(user.uid, grade))) {
      throw new HttpError(
        'Test-paper downloads are included with class access. Unlock this class to continue.',
        403,
      );
    }
    return noStore(json(await buildOfflinePack({ uid: user.uid, grade })));
  }),
);

/** Re-checks the licence of an offline pack held on a device. */
router.post(
  '/api/content/offline/verify',
  handled('Could not check the offline pack.', async (request) => {
    const user = await requireUser(request);
    const body = await readJson(request);
    const result = verifyOfflinePack(body);
    const ownDevice = result.claim.uid === user.uid;
    return json({
      ok: Boolean(result.valid && !result.expired && ownDevice),
      valid: result.valid,
      expired: result.expired,
      serverTime: Date.now(),
      expiresAt: result.claim.expiresAt,
    });
  }),
);

/** Owner-only: publish or replace one test paper in Firestore. */
router.post(
  '/api/admin/content/publish',
  handled('Could not publish that paper.', async (request) => {
    await requireOwner(request);
    const body = await readJson(request);
    try {
      const paper = await publishPaper(body.paper ?? body, body.id ?? body.paper?.id);
      return json({ ok: true, paper: { id: paper.id, grade: paper.grade, title: paper.title } });
    } catch (error) {
      throw new HttpError(error.message ?? 'Could not publish that paper.', 400);
    }
  }),
);

/* ------------------------------------------------------------------ *
 * Entitlements
 * ------------------------------------------------------------------ */

/** Creates the Firestore entitlement record on first use. */
router.post(
  '/api/entitlement/bootstrap',
  handled('Could not open the entitlement record.', async (request) => {
    const user = await requireUser(request);
    const email = user.email ?? null;
    const entitlement = await ensureEntitlement({
      uid: user.uid,
      email,
      owner: isOwnerEmail(email),
      claims: user.customClaims ?? {},
    });
    return noStore(json({ ok: true, entitlement }));
  }),
);

/** The signed-in account's resolved entitlement, for debugging and fallback. */
router.get(
  '/api/entitlement',
  handled('Could not read the entitlement.', async (request) => {
    const user = await requireUser(request);
    const entitlement = await getEntitlement(user.uid);
    if (!entitlement) throw new HttpError('No entitlement record yet.', 404);
    return noStore(json({ ok: true, entitlement }));
  }),
);

/** Consumes one free-plan activity for today. Paid and trial plans are unlimited. */
router.post(
  '/api/entitlement/consume',
  handled('Could not use a free activity.', async (request) => {
    const user = await requireUser(request);
    const body = await readJson(request);
    const result = await consumeAllowance(user.uid, body.key);
    return noStore(
      json({
        ok: result.allowed,
        allowed: result.allowed,
        consumed: Boolean(result.consumed),
        remaining: result.remaining ?? 0,
        reason: result.reason ?? null,
        entitlement: result.entitlement,
      }),
    );
  }),
);

/* ------------------------------------------------------------------ *
 * Consent receipts (DPDP Section 6)
 * ------------------------------------------------------------------ *
 *
 * The parent confirms the privacy notice on the device before signing in; the
 * app then posts the receipt here. Only the notice version, scope and time are
 * stored — never a child's name, class or progress.
 */

/** Records the parent's consent for the current privacy notice. */
router.post(
  '/api/consent',
  handled('Could not record consent.', async (request) => {
    const user = await requireUser(request);
    const consent = await recordConsent(user.uid, await readJson(request));
    return noStore(json({ ok: true, consent }));
  }),
);

/** Data-access request: the stored consent receipt for this account. */
router.get(
  '/api/consent',
  handled('Could not read the consent record.', async (request) => {
    const user = await requireUser(request);
    return noStore(json({ ok: true, consent: await getConsent(user.uid) }));
  }),
);

/* Child profiles are intentionally absent from this API. Names, classes, stars
 * and progress live only in the app's local storage (DPDP Section 9); no route
 * accepts or returns a child's profile. */

/* ------------------------------------------------------------------ *
 * Google Play
 * ------------------------------------------------------------------ */

/**
 * Google Play RTDN push endpoint. The Pub/Sub push URL is
 *   https://<worker>/api/rtdn?token=<RTDN_WEBHOOK_SECRET>
 */
router.post(
  '/api/rtdn',
  handled('Notification could not be processed.', async (request) => {
    const secret = optionalBinding('RTDN_WEBHOOK_SECRET');
    if (!secret) {
      console.error('[config] RTDN_WEBHOOK_SECRET is empty; refusing the notification.');
      return json({ error: 'RTDN_WEBHOOK_SECRET is not configured.' }, 503);
    }
    // Prefer the header so the secret never lands in a request log; accept the
    // query form for Pub/Sub subscriptions that cannot set one. Compare in
    // constant time so the secret cannot be recovered by timing.
    const provided = String(request.headers.get('x-rtdn-secret') ?? queryParam(request, 'token') ?? '');
    const given = Buffer.from(provided);
    const expected = Buffer.from(secret);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      logSecurityEvent('webhook_rejected', {
        route: '/api/rtdn',
        method: 'POST',
        status: 401,
        detail: { webhook: 'google-play-rtdn' },
      });
      return json({ error: 'Unauthorized.' }, 401);
    }
    const body = await readJson(request);
    const result = await handleRtdn(body);
    return json({ ok: true, ...result });
  }),
);

/**
 * Verifies one Google Play purchase and writes the Firestore entitlement. The
 * receipt is checked with the Play Developer API; it is never trusted from the
 * device.
 */
router.post(
  '/api/play/verify',
  handled('Could not confirm the purchase.', async (request) => {
    const user = await requireUser(request);
    if (!allow(`play:${user.uid}`, 10, 60_000)) {
      throw new HttpError('Too many purchase checks. Wait a minute and try again.', 429);
    }
    const { productId, purchaseToken, grade, basePlanId } = await readJson(request);
    return json(
      await verifyPlayPurchase({
        uid: user.uid,
        productId,
        purchaseToken,
        grade,
        basePlanId,
      }),
    );
  }),
);

/* ------------------------------------------------------------------ *
 * Razorpay (UPI / cards), alongside Google Play
 * ------------------------------------------------------------------ *
 *
 * Play purchases are still verified by /api/play/verify above. These routes add
 * a second payment source on the same Firestore entitlement: the server decides
 * the amount, verifies Razorpay's HMAC signature, and grants the plan through
 * the same `grantPurchase()` the Play flow uses.
 */

/** Price list in paise, so the app never hardcodes a Razorpay amount. */
router.get(
  '/api/payments/razorpay/catalog',
  handled('Could not load the payment options.', async (request) => {
    await requireUser(request);
    return noStore(json(razorpayCatalog()));
  }),
);

/** Creates a Razorpay order bound to the caller's uid and the chosen plan. */
router.post(
  '/api/payments/razorpay/order',
  handled('Could not start the payment.', async (request) => {
    const user = await requireUser(request);
    if (!allow(`razorpay-order:${user.uid}`, 6, 60_000)) {
      throw new HttpError('Too many payment attempts. Wait a minute and try again.', 429);
    }
    const body = await readJson(request);
    return json(
      await createRazorpayOrder({
        uid: user.uid,
        email: user.email ?? null,
        plan: body.plan,
        grade: body.grade ?? null,
      }),
    );
  }),
);

/**
 * Confirms the checkout callback: signature, then the Razorpay API, then the
 * entitlement. The app refreshes its plan from Firestore after this returns.
 */
router.post(
  '/api/payments/razorpay/verify',
  handled('Could not confirm the payment.', async (request) => {
    const user = await requireUser(request);
    if (!allow(`razorpay-verify:${user.uid}`, 12, 60_000)) {
      throw new HttpError('Too many payment checks. Wait a minute and try again.', 429);
    }
    const body = await readJson(request);
    return noStore(
      json(
        await verifyRazorpayPayment({
          uid: user.uid,
          orderId: body.razorpay_order_id,
          paymentId: body.razorpay_payment_id,
          signature: body.razorpay_signature,
        }),
      ),
    );
  }),
);

/**
 * Razorpay webhook. The signature covers the raw bytes, so the body is read
 * once here and verified before it is parsed. Configure this URL in the
 * Razorpay dashboard with RAZORPAY_WEBHOOK_SECRET as the secret.
 */
router.post(
  '/api/webhooks/razorpay',
  handled('The Razorpay webhook could not be processed.', async (request) => {
    const rawBody = await request.text();
    if (rawBody.length > 256 * 1024) {
      throw new HttpError('The webhook body is too large.', 413);
    }
    const result = await handleRazorpayWebhook({
      rawBody,
      signature: request.headers.get('x-razorpay-signature'),
      eventId: request.headers.get('x-razorpay-event-id'),
    });
    return json({ ok: true, ...result });
  }),
);

/* ------------------------------------------------------------------ *
 * Fallbacks
 * ------------------------------------------------------------------ */

router.all('*', () => json({ error: 'Not found.' }, 404));

/**
 * Browser origins allowed to call this Worker. The owner dashboard is served
 * from the same origin, so it needs no entry; native app requests send no
 * Origin at all. Keep this narrow instead of `*`, because the API returns
 * account emails and entitlements to anyone holding a valid token.
 */
const allowedOrigins = () =>
  new Set(
    (optionalBinding('ALLOWED_ORIGINS') || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );

/**
 * `npx expo start --web` and local dashboards run on a loopback origin. Without
 * this, the browser blocks every response as a CORS failure even though the
 * Worker answered, which surfaced as “No internet connection” in the app.
 * Loopback origins only exist on the viewer's own machine and still need a
 * Firebase token, so allowing them does not widen access.
 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const isLoopbackOrigin = (origin) => {
  try {
    const url = new URL(origin);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      LOOPBACK_HOSTS.has(url.hostname)
    );
  } catch {
    return false;
  }
};

const corsFor = (request) => {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  if (!allowedOrigins().has(origin) && !isLoopbackOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    Vary: 'Origin',
  };
};

const withCors = (request, response) => {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(corsFor(request))) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
};

/** Routes that stay up while maintenance mode is on. */
const MAINTENANCE_BYPASS = new Set(['/health', '/config']);

/** The Admin page shell and every admin API route. Data still needs an owner token. */
const isAdminRoute = (path) =>
  path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin/');

/**
 * Payment webhooks keep working during maintenance on purpose: a parent who
 * has already paid must not lose the purchase, and Razorpay/Play retries are
 * not guaranteed to survive a patch. Each route verifies its own signature
 * before it writes anything.
 */
const isWebhookRoute = (path) =>
  path === '/api/webhooks/razorpay' || path === '/api/rtdn';

/** True only for a valid Firebase ID token belonging to an owner email. */
async function isVerifiedOwner(request) {
  try {
    await requireOwner(request);
    return true;
  } catch {
    return false;
  }
}

export default {
  /**
   * Worker entry point. Every request is configured from `env` first, so a
   * missing binding fails loudly and safely instead of falling back silently.
   */
  async fetch(request, env, ctx) {
    configure(env);
    attachWaitUntil(request, ctx);
    // Lets the sanitized security/error log reach KV after the response.
    attachEventScheduler(ctx);
    const startedAt = Date.now();

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...corsFor(request), 'Access-Control-Max-Age': '86400' },
      });
    }

    // Maintenance gate: first thing after CORS, so a patch can close normal
    // traffic instantly. A KV read failure falls back to the environment flag.
    const path = new URL(request.url).pathname;
    if (!MAINTENANCE_BYPASS.has(path) && !isWebhookRoute(path)) {
      const maintenance = await readMaintenance().catch(() => ({ enabled: false }));
      if (maintenance.enabled) {
        const allowed = isAdminRoute(path) && (await isVerifiedOwner(request));
        if (!allowed) {
          logRequest({
            method: request.method,
            path,
            status: 503,
            durationMs: Date.now() - startedAt,
            cache: cacheStats(),
          });
          return withCors(request, maintenanceResponse());
        }
      }
    }

    try {
      const response = await router.fetch(request, env, ctx);
      const final = response ? withCors(request, response) : json({ error: 'Not found.' }, 404);
      logRequest({
        method: request.method,
        path: new URL(request.url).pathname,
        status: final.status,
        durationMs: Date.now() - startedAt,
        cache: cacheStats(),
      });
      return final;
    } catch (error) {
      reportServerFault(request, error, 500);
      return withCors(request, errorResponse(error));
    }
  },
};
