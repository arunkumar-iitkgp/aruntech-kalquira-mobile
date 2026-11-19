import express from 'express';
import { adminAuth, findUser } from './firebase.mjs';
import { parseGrade } from './premium.mjs';

/** Admin class targets: Nursery alongside Classes 1-5. */
function parseAdminClass(value) {
  if (String(value ?? '').trim().toLowerCase() === 'nursery') return 'nursery';
  return parseGrade(value);
}
import {
  adminView,
  consumeAllowance,
  deleteEntitlement,
  ensureEntitlement,
  entitledToClass,
  getEntitlement,
  getEntitlementForUser,
  grantOwnerPlan,
  listEntitlements,
  PLAN,
  revokeAccess,
  setAccessRequest,
  syncProfiles,
} from './entitlement.mjs';
import { handleRtdn } from './rtdn.mjs';
import {
  buildOfflinePack,
  getPaper,
  listPapers,
  offlineDays,
  publishPaper,
  verifyOfflinePack,
} from './content.mjs';
import { addPushToken, notifyOwnersOfRequest, pushTokenCount, removePushToken } from './push.mjs';
import {
  changeParentPin,
  confirmParentPinReset,
  deleteParentPin,
  ParentPinError,
  parentPinStatus,
  requestParentPinReset,
  setupParentPin,
  verifyParentPin,
} from './parentPin.mjs';
import { PlayError, verifyPlayPurchase } from './play.mjs';

/**
 * Public Firebase web config, used only by the owner dashboard page to sign in
 * with email/password and mint an ID token. These identifiers are not secrets
 * (they already ship inside the app), but they can be overridden per host.
 */
const firebaseWebConfig = {
  apiKey: process.env.FIREBASE_API_KEY ?? 'REDACTED-FIREBASE-API-KEY',
  authDomain: process.env.FIREBASE_AUTH_DOMAIN ?? 'kidsplay-a7433.firebaseapp.com',
  projectId: process.env.FIREBASE_PROJECT_ID ?? 'kidsplay-a7433',
  appId: process.env.FIREBASE_APP_ID ?? '1:630725657065:android:541a1181a066c208b1cb78',
};export const app = express();

app.use(express.json({ limit: '1mb' }));

// The Android app talks to this API directly. A wildcard origin is safe here
// because every route is either public by design or protected by a Firebase
// ID token.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

async function requireUser(req, res, next) {
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

  try {
    req.firebaseUser = await adminAuth().verifyIdToken(token);
    next();
  } catch {
    return res.status(401).json({ error: 'Your session expired. Sign in again.' });
  }
}

const ownerEmails = () =>
  (process.env.OWNER_EMAILS ?? 'arunkumar.m20.iitkgp@gmail.com')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

/**
 * Owner-only guard for the access dashboard. Unlike `requireUser`, this also
 * checks the signed-in email against OWNER_EMAILS, so a normal parent account
 * can never list users or hand out the full pack.
 */
async function requireOwner(req, res, next) {
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Sign in as the owner to continue.' });

  try {
    const user = await adminAuth().verifyIdToken(token);
    if (!user.email || !ownerEmails().includes(user.email.toLowerCase())) {
      return res.status(403).json({ error: 'Only the app owner can manage access.' });
    }
    req.firebaseUser = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Your session expired. Sign in again.' });
  }
}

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

/** Number of owner devices registered for alerts; handy for setup checks. */
app.get('/api/push/devices', requireOwner, (_req, res) => {
  res.json({ devices: pushTokenCount() });
});

/** Every account in the Firebase project, with its access state. */
app.get('/api/admin/users', requireOwner, async (_req, res) => {
  try {
    const auth = adminAuth();
    const users = [];
    const entitlements = await listEntitlements();
    let pageToken;
    do {
      const result = await auth.listUsers(1000, pageToken);
      for (const user of result.users) {
        const entitlement =
          entitlements.get(user.uid) ??
          (await getEntitlementForUser(user.uid, user.customClaims ?? {}));
        users.push(publicUser(user, entitlement));
      }
      pageToken = result.pageToken;
    } while (pageToken);

    users.sort((a, b) => String(b.lastSignInAt ?? '').localeCompare(String(a.lastSignInAt ?? '')));
    res.json({ users });
  } catch (error) {
    console.error('admin list failed', error);
    res.status(500).json({ error: error.message ?? 'Could not load the accounts.' });
  }
});

/**
 * A signed-in user asks the owner for the full-access plan. A request may name
 * a single class (the older owner tool still supports that), but the app always
 * asks for full access. Duplicate pending asks are not created twice.
 */
app.post('/api/access/request', requireUser, async (req, res) => {
  let grade = null;
  const rawGrade = req.body?.grade;
  if (rawGrade !== undefined && rawGrade !== null && rawGrade !== '') {
    try {
      grade = parseGrade(rawGrade);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  }
  const wantsFull = grade === null;

  try {
    const auth = adminAuth();
    const user = await auth.getUser(req.firebaseUser.uid);
    const email = user.email ?? req.firebaseUser.email ?? null;
    const entitlement = await ensureEntitlement({
      uid: user.uid,
      email,
      owner: Boolean(email && ownerEmails().includes(email.toLowerCase())),
      claims: req.firebaseUser,
    });

    if (
      wantsFull &&
      (entitlement.plan === PLAN.FAMILY || entitlement.plan === PLAN.LIFETIME)
    ) {
      return res.json({ ok: true, status: 'approved', plan: 'full' });
    }
    if (!wantsFull && entitlement.plan === PLAN.SINGLE && entitlement.classes.includes(grade)) {
      return res.json({ ok: true, status: 'approved', plan: 'class', grade });
    }

    const existing = entitlement.accessRequest;
    const sameTarget = wantsFull ? existing?.plan === 'full' : existing?.grade === grade;
    if (existing?.status === 'pending' && sameTarget) {
      return res.json({
        ok: true,
        status: 'pending',
        plan: wantsFull ? 'full' : 'class',
        grade,
        requestedAt: existing.at ?? null,
      });
    }
    if (existing?.status === 'denied' && Date.now() - Number(existing.at ?? 0) < 10 * 60 * 1000) {
      return res
        .status(429)
        .json({ error: 'The owner just reviewed this account. Please wait a few minutes before asking again.' });
    }

    const requestedAt = Date.now();
    const request = {
      status: 'pending',
      at: requestedAt,
      plan: wantsFull ? 'full' : 'class',
      email,
    };
    if (!wantsFull) request.grade = grade;
    await setAccessRequest(user.uid, request);

    // Best effort: the request is already saved, so a push failure only means
    // the owner sees it on the next refresh instead of instantly.
    void notifyOwnersOfRequest({ email, grade, plan: wantsFull ? 'full' : 'class', requestedAt });

    res.json({
      ok: true,
      status: 'pending',
      plan: wantsFull ? 'full' : 'class',
      grade,
      requestedAt,
    });
  } catch (error) {
    console.error('access request failed', error);
    res.status(500).json({ error: error.message ?? 'Could not send the request.' });
  }
});

/**
 * A signed-in user deletes their own account for good. Only the account named
 * by the caller's own ID token can be removed, and so every paid class and the
 * pending request stored on it go with it. A retry after a lost response finds
 * the user already gone, so deleting twice is safe.
 */
app.post('/api/account/delete', requireUser, async (req, res) => {
  const { uid } = req.firebaseUser;
  try {
    // Remove the entitlement document, its purchase links and the parent PIN
    // first; the account's auth record is the last thing to go, so a retry can
    // finish.
    await deleteEntitlement(uid).catch((error) => {
      console.warn('entitlement delete failed', uid, error.message);
    });
    await deleteParentPin(uid);
    await adminAuth().deleteUser(uid);
    console.log('account deleted', uid);
    res.json({ deleted: true });
  } catch (error) {
    if (error?.code === 'auth/user-not-found') return res.json({ deleted: true });
    console.error('account delete failed', uid, error);
    res.status(500).json({ error: 'Could not delete the account. Please try again.' });
  }
});

/*
 * Parent controls.
 *
 * The parent PIN is set, checked and reset only here. Firestore holds a salted
 * scrypt hash, never the PIN, and every route is bound to the caller's own
 * Firebase ID token, so one household can never touch another's PIN. Attempt
 * limits and reset-code expiry are enforced server-side.
 */
function sendParentError(res, error, fallback) {
  if (error instanceof ParentPinError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  console.error('parent pin failed', error);
  return res.status(500).json({ error: fallback });
}

/** Whether this account has a PIN, and whether the gate is locked right now. */
app.get('/api/parent/pin/status', requireUser, async (req, res) => {
  try {
    const user = await adminAuth().getUser(req.firebaseUser.uid);
    res.setHeader('Cache-Control', 'no-store');
    res.json(await parentPinStatus(user.uid, user.email ?? null));
  } catch (error) {
    sendParentError(res, error, 'Could not check the parent PIN. Please try again.');
  }
});

/** Creates the first PIN for this account. */
app.post('/api/parent/pin/setup', requireUser, async (req, res) => {
  try {
    const user = await adminAuth().getUser(req.firebaseUser.uid);
    res.json(await setupParentPin(user.uid, user.email ?? null, req.body?.pin));
  } catch (error) {
    sendParentError(res, error, 'Could not save the parent PIN. Please try again.');
  }
});

/** Checks a PIN. The client only keeps an in-memory unlock flag. */
app.post('/api/parent/pin/verify', requireUser, async (req, res) => {
  try {
    const result = await verifyParentPin(req.firebaseUser.uid, req.body?.pin);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...result, verifiedAt: Date.now() });
  } catch (error) {
    sendParentError(res, error, 'Could not check the parent PIN. Please try again.');
  }
});

/** Changes a known PIN from an already unlocked parent session. */
app.post('/api/parent/pin/change', requireUser, async (req, res) => {
  try {
    res.json(
      await changeParentPin(
        req.firebaseUser.uid,
        req.body?.currentPin,
        req.body?.pin,
      ),
    );
  } catch (error) {
    sendParentError(res, error, 'Could not change the parent PIN. Please try again.');
  }
});

/** Emails a short-lived, single-use reset code to the verified address. */
app.post('/api/parent/pin/reset/request', requireUser, async (req, res) => {
  try {
    const user = await adminAuth().getUser(req.firebaseUser.uid);
    const result = await requestParentPinReset(
      user.uid,
      user.email ?? req.firebaseUser.email ?? null,
      user.emailVerified,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (error) {
    sendParentError(res, error, 'Could not send the reset code. Please try again.');
  }
});

/** Checks the emailed code and sets the new PIN in one step. */
app.post('/api/parent/pin/reset/confirm', requireUser, async (req, res) => {
  try {
    res.json(
      await confirmParentPinReset(
        req.firebaseUser.uid,
        req.body?.code,
        req.body?.pin,
      ),
    );
  } catch (error) {
    sendParentError(res, error, 'Could not reset the parent PIN. Please try again.');
  }
});

/** Owner device registers for request alerts (native app only). */
app.post('/api/push/register', requireOwner, (req, res) => {
  const { token, platform } = req.body ?? {};
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
    return res.status(400).json({ error: 'A valid device push token is required.' });
  }
  const devices = addPushToken(token, typeof platform === 'string' ? platform : 'unknown');
  res.json({ ok: true, devices });
});

/** Owner signs out: stop alerts to that device. */
app.post('/api/push/unregister', requireOwner, (req, res) => {
  const { token } = req.body ?? {};
  if (typeof token !== 'string') {
    return res.status(400).json({ error: 'Pass the device push token to remove.' });
  }
  res.json({ ok: true, devices: removePushToken(token) });
});

/**
 * Owner approves a pending request: full access (the ₹499 plan) by default, or
 * one class when the request named one.
 */
app.post('/api/admin/approve', requireOwner, async (req, res) => {
  const { email, uid, grade, plan } = req.body ?? {};
  if (!email && !uid) return res.status(400).json({ error: 'Pass the account to approve.' });

  try {
    const user = await findUser(email || uid);
    const current = await getEntitlement(user.uid);
    const request = current?.accessRequest;
    const chosen = grade ?? request?.grade;
    const wantsFull =
      plan === 'full' ||
      plan === PLAN.FAMILY ||
      plan === PLAN.LIFETIME ||
      (!plan && (chosen === undefined || chosen === null));

    const result = wantsFull
      ? await grantOwnerPlan(user.uid, { plan: PLAN.FAMILY })
      : await grantOwnerPlan(user.uid, { plan: PLAN.SINGLE, grade: chosen });
    await setAccessRequest(user.uid, null);
    res.json({ ok: true, plan: result.plan, status: result.status });
  } catch (error) {
    console.error('admin approve failed', error);
    res.status(404).json({ error: error.message ?? 'Could not approve that account.' });
  }
});

/** Owner denies a pending request. The account keeps the free preview. */
app.post('/api/admin/deny', requireOwner, async (req, res) => {
  const { email, uid } = req.body ?? {};
  if (!email && !uid) return res.status(400).json({ error: 'Pass the account to deny.' });

  try {
    const user = await findUser(email || uid);
    const result = await setAccessRequest(user.uid, {
      status: 'denied',
      at: Date.now(),
      by: req.firebaseUser.email ?? null,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('admin deny failed', error);
    res.status(404).json({ error: error.message ?? 'Could not deny that account.' });
  }
});

/**
 * Give the full-access plan (or one class) to any account for a year. Omit the
 * class to unlock every class, which is what the ₹499 plan does.
 */
app.post('/api/admin/grant', requireOwner, async (req, res) => {
  const { email, grade, days, plan } = req.body ?? {};
  if (!email) return res.status(400).json({ error: 'Enter the email to unlock.' });

  const hasGrade = grade !== undefined && grade !== null && grade !== '';
  let gradeNumber = null;
  if (hasGrade) {
    try {
      gradeNumber = parseAdminClass(grade);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  }
  try {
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
    res.json({ ok: true, plan: result.plan, status: result.status, ...adminView(result) });
  } catch (error) {
    console.error('admin grant failed', error);
    res.status(404).json({ error: error.message ?? 'Could not find that account.' });
  }
});

/** Take one class away, or every paid class when no class is passed. */
app.post('/api/admin/revoke', requireOwner, async (req, res) => {
  const { email, grade } = req.body ?? {};
  if (!email) return res.status(400).json({ error: 'Enter the email to revoke.' });

  let gradeNumber;
  if (grade !== undefined && grade !== null && grade !== '') {
    try {
      gradeNumber = parseAdminClass(grade);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  }

  try {
    const user = await findUser(email);
    const result = await revokeAccess(user.uid, { grade: gradeNumber });
    res.json({ ok: true, plan: result?.plan ?? PLAN.FREE, ...adminView(result) });
  } catch (error) {
    console.error('admin revoke failed', error);
    res.status(404).json({ error: error.message ?? 'Could not find that account.' });
  }
});

/** Test papers follow the Firestore entitlement, not the signed token claims. */
async function userEntitledToClass(uid, grade) {
  const entitlement = await getEntitlement(uid);
  return entitledToClass(entitlement, grade);
}

/** Test-paper list for one class. Metadata only; questions need entitlement. */
app.get('/api/content/papers', requireUser, async (req, res) => {
  let grade;
  try {
    grade = parseGrade(req.query.grade);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ grade, offlineDays: offlineDays(), papers: await listPapers(grade) });
  } catch (error) {
    console.error('content list failed', error);
    res.status(500).json({ error: 'Could not load the test papers.' });
  }
});

/** One paper with its questions. Paid access only. */
app.get('/api/content/papers/:id', requireUser, async (req, res) => {
  try {
    const paper = await getPaper(req.params.id);
    if (!paper) return res.status(404).json({ error: 'That test paper was not found.' });
    if (!(await userEntitledToClass(req.firebaseUser.uid, paper.grade))) {
      return res.status(403).json({
        error: 'Test papers are included with class access. Unlock this class to continue.',
      });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ paper });
  } catch (error) {
    console.error('content paper failed', error);
    res.status(500).json({ error: 'Could not load that test paper.' });
  }
});

/**
 * A paid account downloads a class's papers for offline use. The response is
 * bound to this uid, this class and an expiry (OFFLINE_DAYS, default 7).
 */
app.post('/api/content/offline', requireUser, async (req, res) => {
  let grade;
  try {
    grade = parseGrade(req.body?.grade);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (!(await userEntitledToClass(req.firebaseUser.uid, grade))) {
    return res.status(403).json({
      error: 'Test-paper downloads are included with class access. Unlock this class to continue.',
    });
  }

  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await buildOfflinePack({ uid: req.firebaseUser.uid, grade }));
  } catch (error) {
    console.error('offline pack failed', error);
    res.status(500).json({ error: error.message ?? 'Could not prepare the offline pack.' });
  }
});

/** Re-checks the licence of an offline pack held on a device. */
app.post('/api/content/offline/verify', requireUser, (req, res) => {
  const result = verifyOfflinePack(req.body ?? {});
  const ownDevice = result.claim.uid === req.firebaseUser.uid;
  res.json({
    ok: Boolean(result.valid && !result.expired && ownDevice),
    valid: result.valid,
    expired: result.expired,
    serverTime: Date.now(),
    expiresAt: result.claim.expiresAt,
  });
});

/** Owner-only: publish or replace one test paper in Firestore. */
app.post('/api/admin/content/publish', requireOwner, async (req, res) => {
  try {
    const body = req.body ?? {};
    const paper = await publishPaper(body.paper ?? body, body.id ?? body.paper?.id);
    res.json({ ok: true, paper: { id: paper.id, grade: paper.grade, title: paper.title } });
  } catch (error) {
    console.error('content publish failed', error);
    res.status(400).json({ error: error.message ?? 'Could not publish that paper.' });
  }
});

app.get('/admin', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(adminPage());
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, store: 'google-play', entitlements: 'firestore' });
});

/**
 * Creates the Firestore entitlement record on first use and migrates any old
 * custom claims. The app calls this once per sign-in before reading its
 * document; it is safe to call every time.
 */
app.post('/api/entitlement/bootstrap', requireUser, async (req, res) => {
  try {
    const email = req.firebaseUser.email ?? null;
    const entitlement = await ensureEntitlement({
      uid: req.firebaseUser.uid,
      email,
      owner: Boolean(email && ownerEmails().includes(email.toLowerCase())),
      claims: req.firebaseUser,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, entitlement });
  } catch (error) {
    console.error('entitlement bootstrap failed', error);
    res.status(500).json({ error: 'Could not open the entitlement record.' });
  }
});

/** The signed-in account's resolved entitlement, for debugging and fallback. */
app.get('/api/entitlement', requireUser, async (req, res) => {
  try {
    const entitlement = await getEntitlement(req.firebaseUser.uid);
    if (!entitlement) return res.status(404).json({ error: 'No entitlement record yet.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, entitlement });
  } catch (error) {
    console.error('entitlement read failed', error);
    res.status(500).json({ error: 'Could not read the entitlement.' });
  }
});

/** Consumes one free-plan activity for today. Paid and trial plans are unlimited. */
app.post('/api/entitlement/consume', requireUser, async (req, res) => {
  try {
    const result = await consumeAllowance(req.firebaseUser.uid, req.body?.key);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: result.allowed,
      allowed: result.allowed,
      consumed: Boolean(result.consumed),
      remaining: result.remaining ?? 0,
      reason: result.reason ?? null,
      entitlement: result.entitlement,
    });
  } catch (error) {
    console.error('allowance consume failed', error);
    res.status(400).json({ error: error.message ?? 'Could not use a free activity.' });
  }
});

/** Mirrors the device's child profiles into the entitlement record. */
app.put('/api/entitlement/profiles', requireUser, async (req, res) => {
  try {
    const entitlement = await syncProfiles(req.firebaseUser.uid, req.body?.profiles);
    if (!entitlement) return res.status(404).json({ error: 'No entitlement record yet.' });
    res.json({ ok: true, entitlement });
  } catch (error) {
    console.error('profile sync failed', error);
    res.status(500).json({ error: 'Could not save the child profiles.' });
  }
});

/**
 * Google Play RTDN push endpoint. Configure the Pub/Sub push URL as
 *   https://<server>/api/rtdn?token=<RTDN_WEBHOOK_SECRET>
 * so a stranger cannot post fake lifecycle events.
 */
app.post('/api/rtdn', async (req, res) => {
  const secret = process.env.RTDN_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(503).json({ error: 'RTDN_WEBHOOK_SECRET is not configured.' });
  }
  if (req.query.token !== secret) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }
  try {
    const result = await handleRtdn(req.body ?? {});
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('rtdn failed', error);
    // A non-2xx makes Pub/Sub retry, which is what we want for a transient
    // Firestore or Play failure.
    res.status(500).json({ error: 'Notification could not be processed.' });
  }
});

/**
 * Verifies one Google Play purchase and writes the Firestore entitlement.
 *
 * The app posts the product ID and purchase token it received from Play. The
 * token is checked with the Play Developer API here — a receipt is never
 * trusted from the device — and the entitlement is written only after Google
 * says the payment completed.
 */
app.post('/api/play/verify', requireUser, async (req, res) => {
  const { productId, purchaseToken, grade, basePlanId } = req.body ?? {};
  try {
    const result = await verifyPlayPurchase({
      uid: req.firebaseUser.uid,
      productId,
      purchaseToken,
      grade,
      basePlanId,
    });
    res.json(result);
  } catch (error) {
    const status = error instanceof PlayError ? error.status : 500;
    if (status >= 500) console.error('play verify failed', error);
    res.status(status).json({ error: error.message ?? 'Could not confirm the purchase.' });
  }
});

function adminPage() {
  const config = JSON.stringify(firebaseWebConfig);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>kalquira · Owner access</title>
<style>
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#F6F4FB;color:#2B2545}
  header{background:#fff;border-bottom:1px solid #E7E2F2;padding:16px 24px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
  h1{font-size:18px;margin:0}
  .spacer{flex:1}
  .muted{color:#7E7891;font-size:12px}
  main{max-width:1080px;margin:24px auto;padding:0 20px 40px}
  .card{background:#fff;border:1px solid #E7E2F2;border-radius:18px;padding:20px;box-shadow:0 10px 24px rgba(59,47,90,.06)}
  .hidden{display:none}
  label{display:block;font-size:12px;font-weight:700;color:#6C6680;margin:0 0 6px}
  input,select{width:100%;padding:11px 13px;border:1.5px solid #E7E2F2;border-radius:12px;font-size:14px;background:#FBFAFE;color:#2B2545}
  select.mini{width:auto;padding:7px 9px;border-radius:9px;font-size:12px}
  button{border:0;border-radius:12px;padding:11px 16px;font-size:13px;font-weight:700;cursor:pointer;background:#7048E8;color:#fff}
  button.secondary{background:#F1EDFB;color:#4B3F86}
  button.danger{background:#FDECEC;color:#C92A2A}
  button:disabled{opacity:.55;cursor:default}
  .login{max-width:380px;margin:80px auto}
  .login h2{margin:0 0 4px;font-size:20px}
  .login p{margin:0 0 18px}
  .field{margin-bottom:12px}
  .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}
  th{text-align:left;padding:10px 8px;border-bottom:1px solid #E7E2F2;color:#7E7891;font-size:11px;text-transform:uppercase;letter-spacing:.6px}
  td{padding:11px 8px;border-bottom:1px solid #F1EEF8;vertical-align:middle}
  .pill{display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700}
  .pill.on{background:#E7F8EE;color:#2B8A3E}
  .pill.wait{background:#FFF4E0;color:#B36A00}
  .pill.off{background:#F1EEF8;color:#6C6680}
  .pill.bad{background:#FDECEC;color:#C92A2A}
  .msg{margin-top:12px;font-size:13px;font-weight:600}
  .err{color:#C92A2A}
  .ok{color:#2B8A3E}
  .stats{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}
  .stat{background:#fff;border:1px solid #E7E2F2;border-radius:14px;padding:12px 18px;min-width:140px}
  .stat b{display:block;font-size:22px}
  .grow{flex:1;min-width:220px}
</style>
</head>
<body>
<header>
  <h1>🚀 kalquira · Owner access</h1>
  <span class="spacer"></span>
  <span class="muted" id="who"></span>
  <button class="secondary hidden" id="signout">Sign out</button>
</header>

<section class="login card hidden" id="loginView">
  <h2>Owner sign in</h2>
  <p class="muted">Sign in with an owner account to review users and give one class at a time.</p>
  <div class="field">
    <label for="loginEmail">Email</label>
    <input id="loginEmail" type="email" autocomplete="username" placeholder="owner@example.com" />
  </div>
  <div class="field">
    <label for="loginPassword">Password</label>
    <input id="loginPassword" type="password" autocomplete="current-password" placeholder="Password" />
  </div>
  <button id="loginBtn">Sign in</button>
  <div class="msg err" id="loginMsg"></div>
</section>

<main class="hidden" id="dashView">
  <div class="stats">
    <div class="stat"><span class="muted">Accounts</span><b id="statTotal">0</b></div>
    <div class="stat"><span class="muted">With a class</span><b id="statPremium">0</b></div>
    <div class="stat"><span class="muted">Requests waiting</span><b id="statPending">0</b></div>
    <div class="stat"><span class="muted">Free preview</span><b id="statFree">0</b></div>
  </div>

  <div class="card">
    <div class="row">
      <div class="field grow" style="margin:0">
        <label for="grantEmail">Give a class to any email</label>
        <input id="grantEmail" type="email" placeholder="parent@example.com" />
      </div>
      <div class="field" style="margin:0">
        <label for="grantClass">Class</label>
        <select id="grantClass" style="width:160px">
          <option value="full">All classes (₹499 plan)</option>
          <option value="1">Class 1 only</option>
          <option value="2">Class 2 only</option>
          <option value="3">Class 3 only</option>
          <option value="4">Class 4 only</option>
          <option value="5">Class 5 only</option>
        </select>
      </div>
      <div class="field" style="margin:0">
        <label for="grantDays">Days (blank = 365)</label>
        <input id="grantDays" type="number" min="1" placeholder="365" style="width:140px" />
      </div>
      <button id="grantBtn">Grant class</button>
    </div>
    <div class="msg" id="actionMsg"></div>
  </div>

  <div class="card" style="margin-top:18px">
    <div class="row">
      <div class="field grow" style="margin:0;max-width:340px">
        <label for="search">Search accounts</label>
        <input id="search" type="search" placeholder="Filter by email or uid" />
      </div>
      <button class="secondary" id="refreshBtn">Refresh</button>
    </div>
    <table>
      <thead>
        <tr>
          <th>Email</th>
          <th>Classes</th>
          <th>Requested</th>
          <th>Joined</th>
          <th>Last sign-in</th>
          <th></th>
        </tr>
      </thead>
      <tbody id="rows"></tbody>
    </table>
    <div class="msg" id="tableMsg"></div>
  </div>
</main>

<script type="module">
  import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
  import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';

  const config = ${config};
  const auth = getAuth(initializeApp(config));

  let token = '';
  let users = [];

  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString() + ' · ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function activeClasses(user) {
    return Object.keys(user.classAccess || {})
      .map(Number)
      .sort((a, b) => a - b);
  }

  function daysLeft(until) {
    if (typeof until !== 'number') return null;
    return Math.max(0, Math.ceil((until - Date.now()) / 86400000));
  }

  function daysText(until) {
    const left = daysLeft(until);
    if (left === null) return 'active';
    return left + (left === 1 ? ' day left' : ' days left');
  }

  function hasAccess(user) {
    return Boolean(user.premium) || activeClasses(user).length > 0;
  }

  async function api(path, options) {
    const opts = options || {};
    const response = await fetch(path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }

  function render() {
    const query = $('search').value.trim().toLowerCase();
    const visible = users.filter((user) => {
      if (!query) return true;
      return (user.email || '').toLowerCase().includes(query) || user.uid.toLowerCase().includes(query);
    });

    $('rows').innerHTML = visible.map((user) => {
      const access = user.classAccess || {};
      const classes = activeClasses(user);
      const pending = !hasAccess(user) && user.requestStatus === 'pending';
      const denied = !hasAccess(user) && user.requestStatus === 'denied';
      const target = user.email || user.uid;

      const classCell = user.premium
        ? '<span class="pill on">Full access · all classes</span>' +
          '<div class="muted">' + escapeHtml(daysText(user.fullAccessUntil)) + '</div>'
        : classes.length
          ? classes.map((grade) =>
              '<div><span class="pill on">Class ' + grade + '</span> ' +
              '<span class="muted">' + escapeHtml(daysText(access[String(grade)])) +
              ' · until ' + escapeHtml(formatDate(access[String(grade)])) + '</span></div>',
            ).join('')
          : '<span class="pill off">Free preview</span>';

      const requested = pending
        ? '<span class="pill wait">Class ' + escapeHtml(user.requestedGrade || '—') + ' · pending</span>'
        : denied
          ? '<span class="pill bad">Class ' + escapeHtml(user.requestedGrade || '—') + ' · disapproved</span>'
          : hasAccess(user)
            ? '<span class="pill on">Approved</span>'
            : '<span class="muted">Not approved yet</span>';

      const openGrades = [1, 2, 3, 4, 5].filter((grade) => !classes.includes(grade));
      const grantPicker = openGrades.length > 0 && !user.premium
        ? '<select class="mini" data-grade="' + escapeHtml(target) + '">' +
            openGrades.map((grade) => '<option value="' + grade + '">Class ' + grade + '</option>').join('') +
          '</select> ' +
          '<button data-grant="' + escapeHtml(target) + '">Grant</button> '
        : '';

      const reviewButtons = pending
        ? '<button data-approve="' + escapeHtml(target) + '">Approve</button> ' +
          '<button class="danger" data-deny="' + escapeHtml(target) + '">Deny</button> '
        : '';

      const revokeButton = hasAccess(user)
        ? '<button class="danger" data-revoke="' + escapeHtml(target) + '">Revoke all</button>'
        : '';

      return '<tr>' +
        '<td>' + escapeHtml(user.email || '—') + '<div class="muted">' + escapeHtml(user.uid) + '</div></td>' +
        '<td>' + classCell + '</td>' +
        '<td>' + requested + '</td>' +
        '<td>' + escapeHtml(formatDate(user.createdAt)) + '</td>' +
        '<td>' + escapeHtml(formatDate(user.lastSignInAt)) + '</td>' +
        '<td><div class="row">' + grantPicker + reviewButtons + revokeButton + '</div></td>' +
        '</tr>';
    }).join('');

    $('tableMsg').textContent = visible.length ? '' : 'No accounts match that search.';
    $('tableMsg').className = 'msg';
  }

  async function loadUsers() {
    $('tableMsg').textContent = 'Loading accounts…';
    $('tableMsg').className = 'msg';
    try {
      const data = await api('/api/admin/users');
      users = data.users || [];
      const withAccess = users.filter(hasAccess).length;
      const pending = users.filter(
        (user) => !hasAccess(user) && user.requestStatus === 'pending',
      ).length;
      $('statTotal').textContent = users.length;
      $('statPremium').textContent = withAccess;
      $('statPending').textContent = pending;
      $('statFree').textContent = users.length - withAccess;
      render();
    } catch (error) {
      $('tableMsg').textContent = error.message;
      $('tableMsg').className = 'msg err';
    }
  }

  async function grant(email, grade, days) {
    $('actionMsg').textContent = 'Updating ' + email + '…';
    $('actionMsg').className = 'msg';
    try {
      const body = { email: email };
      if (grade !== 'full') body.grade = grade;
      if (days > 0) body.days = days;
      await api('/api/admin/grant', { method: 'POST', body: body });
      $('actionMsg').textContent =
        grade === 'full'
          ? 'Full access (Classes 1–5) granted to ' + email + ' for one year.'
          : 'Class ' + grade + ' granted to ' + email + ' for one year.';
      $('actionMsg').className = 'msg ok';
      await loadUsers();
    } catch (error) {
      $('actionMsg').textContent = error.message;
      $('actionMsg').className = 'msg err';
    }
  }

  async function review(email, action) {
    $('actionMsg').textContent = 'Updating ' + email + '…';
    $('actionMsg').className = 'msg';
    try {
      await api('/api/admin/' + action, { method: 'POST', body: { email: email } });
      $('actionMsg').textContent =
        action === 'approve'
          ? 'Class access granted to ' + email + '.'
          : 'Request from ' + email + ' denied.';
      $('actionMsg').className = 'msg ok';
      await loadUsers();
    } catch (error) {
      $('actionMsg').textContent = error.message;
      $('actionMsg').className = 'msg err';
    }
  }

  async function revoke(email) {
    $('actionMsg').textContent = 'Updating ' + email + '…';
    $('actionMsg').className = 'msg';
    try {
      await api('/api/admin/revoke', { method: 'POST', body: { email: email } });
      $('actionMsg').textContent = 'All class access revoked for ' + email + '.';
      $('actionMsg').className = 'msg ok';
      await loadUsers();
    } catch (error) {
      $('actionMsg').textContent = error.message;
      $('actionMsg').className = 'msg err';
    }
  }

  $('loginBtn').addEventListener('click', async () => {
    $('loginMsg').textContent = '';
    $('loginBtn').disabled = true;
    try {
      await signInWithEmailAndPassword(auth, $('loginEmail').value.trim(), $('loginPassword').value);
    } catch (error) {
      $('loginMsg').textContent = error.message || 'Sign in failed.';
    } finally {
      $('loginBtn').disabled = false;
    }
  });

  $('loginPassword').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('loginBtn').click();
  });

  $('signout').addEventListener('click', () => signOut(auth));

  $('refreshBtn').addEventListener('click', async () => {
    if (auth.currentUser) token = await auth.currentUser.getIdToken(true);
    loadUsers();
  });

  $('grantBtn').addEventListener('click', () => {
    const email = $('grantEmail').value.trim();
    if (!email) {
      $('actionMsg').textContent = 'Enter an email to unlock.';
      $('actionMsg').className = 'msg err';
      return;
    }
    const chosen = $('grantClass').value;
    grant(email, chosen === 'full' ? 'full' : Number(chosen) || 1, Number($('grantDays').value) || 0);
  });

  $('search').addEventListener('input', render);

  $('rows').addEventListener('click', (event) => {
    const button = event.target;
    const grantTarget = button.getAttribute('data-grant');
    const revokeTarget = button.getAttribute('data-revoke');
    const approveTarget = button.getAttribute('data-approve');
    const denyTarget = button.getAttribute('data-deny');
    if (grantTarget) {
      const picker = button.parentElement.querySelector('select[data-grade]');
      grant(grantTarget, Number(picker?.value) || 1, 0);
    }
    if (revokeTarget) revoke(revokeTarget);
    if (approveTarget) review(approveTarget, 'approve');
    if (denyTarget) review(denyTarget, 'deny');
  });

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      token = '';
      $('loginView').classList.remove('hidden');
      $('dashView').classList.add('hidden');
      $('signout').classList.add('hidden');
      $('who').textContent = '';
      return;
    }
    token = await user.getIdToken();
    $('who').textContent = user.email || user.uid;
    $('loginView').classList.add('hidden');
    $('dashView').classList.remove('hidden');
    $('signout').classList.remove('hidden');
    loadUsers();
  });
</script>
</body>
</html>`;
}
