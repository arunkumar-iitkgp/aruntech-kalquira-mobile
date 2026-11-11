import crypto from 'node:crypto';
import express from 'express';
import { adminAuth, findUser } from './firebase.mjs';
import {
  activeClassAccess,
  fullAccessUntil,
  grantClassAccess,
  grantFullAccess,
  hasFullAccess,
  isPremium,
  parseGrade,
  revokeClassAccess,
  setAccessRequest,
} from './premium.mjs';
import {
  buildOfflinePack,
  getPaper,
  listPapers,
  offlineDays,
  publishPaper,
  verifyOfflinePack,
} from './content.mjs';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  readMaintenance,
  writeMaintenance,
} from './config.mjs';
import { addPushToken, notifyOwnersOfRequest, pushTokenCount, removePushToken } from './push.mjs';
import {
  capturePayment,
  createOrder,
  getOrder,
  getPayment,
  pricePaise,
  publicKeyId,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from './razorpay.mjs';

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

/** Firestore may not be enabled yet; say so once instead of on every poll. */
let maintenanceWarningLogged = false;

app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buffer) => {
      // Razorpay webhooks are signed over the exact raw body.
      req.rawBody = buffer;
    },
  }),
);

// The Android app talks to this API directly; the hosted checkout page is
// same-origin. A wildcard origin is safe here because every route is either
// public by design or protected by a Firebase ID token.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const stateSecret = () =>
  process.env.CHECKOUT_STATE_SECRET || `${process.env.RAZORPAY_KEY_SECRET ?? 'dev'}:kalquira-state`;

const sign = (value) =>
  crypto.createHmac('sha256', stateSecret()).update(value).digest('base64url');

function createState(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

function readState(token) {
  const [body, signature] = String(token ?? '').split('.');
  if (!body || !signature) return null;

  const expected = Buffer.from(sign(body), 'utf8');
  const actual = Buffer.from(signature, 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload?.uid || !payload?.orderId) return null;
    if (typeof payload.exp === 'number' && payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function baseUrl(req) {
  const configured = process.env.PUBLIC_URL;
  if (configured) return configured.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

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

function publicUser(user) {
  const claims = user.customClaims ?? {};
  const classAccess = activeClassAccess(user);
  return {
    uid: user.uid,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    disabled: Boolean(user.disabled),
    createdAt: user.metadata?.creationTime ?? null,
    lastSignInAt: user.metadata?.lastSignInTime ?? null,
    /** The ₹499 full-access plan: every class, one year. */
    premium: isPremium(user),
    fullAccess: hasFullAccess(user),
    fullAccessUntil: fullAccessUntil(user),
    premiumUntil: typeof claims.premiumUntil === 'number' ? claims.premiumUntil : null,
    premiumSince: typeof claims.premiumSince === 'number' ? claims.premiumSince : null,
    premiumVia: claims.premiumVia ?? null,
    /** Only classes whose one-year access is still running. */
    classAccess,
    unlockedClasses: Object.keys(classAccess).map(Number).sort((a, b) => a - b),
    requestStatus: claims.accessRequest?.status ?? 'none',
    requestedAt:
      typeof claims.accessRequest?.at === 'number' ? claims.accessRequest.at : null,
    requestedGrade:
      typeof claims.accessRequest?.grade === 'number' ? claims.accessRequest.grade : null,
    requestedPlan:
      claims.accessRequest?.plan ?? (claims.accessRequest?.grade ? 'class' : null),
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
    let pageToken;
    do {
      const result = await auth.listUsers(1000, pageToken);
      for (const user of result.users) users.push(publicUser(user));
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
    if (wantsFull && hasFullAccess(user)) {
      return res.json({ ok: true, status: 'approved', plan: 'full' });
    }
    if (!wantsFull && activeClassAccess(user)[grade]) {
      return res.json({ ok: true, status: 'approved', plan: 'class', grade });
    }

    const existing = user.customClaims?.accessRequest;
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
    const email = user.email ?? req.firebaseUser.email ?? null;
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
    await adminAuth().deleteUser(uid);
    console.log('account deleted', uid);
    res.json({ deleted: true });
  } catch (error) {
    if (error?.code === 'auth/user-not-found') return res.json({ deleted: true });
    console.error('account delete failed', uid, error);
    res.status(500).json({ error: 'Could not delete the account. Please try again.' });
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
 * Owner-only global kill switch. Same OWNER_EMAILS guard as the access tools, so
 * a normal parent account can never take the app down.
 */
app.post('/api/admin/maintenance', requireOwner, async (req, res) => {
  const { enabled, message } = req.body ?? {};
  if (typeof enabled !== 'boolean') {
    return res.status(400).json({ error: 'Pass enabled: true to block users, or false to reopen the app.' });
  }
  if (message !== undefined && typeof message !== 'string') {
    return res.status(400).json({ error: 'The maintenance message must be text.' });
  }

  try {
    const maintenance = await writeMaintenance({
      enabled,
      message,
      by: req.firebaseUser.email ?? req.firebaseUser.uid,
    });
    console.log(
      `maintenance ${maintenance.enabled ? 'ON' : 'OFF'} by ${req.firebaseUser.email ?? req.firebaseUser.uid}`,
    );
    res.json({ ok: true, maintenance });
  } catch (error) {
    console.error('maintenance write failed', error);
    res.status(500).json({
      error:
        'Could not save the maintenance switch. Enable Firestore in the Firebase project, then try again.',
    });
  }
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
    const request = user.customClaims?.accessRequest;
    const chosen = grade ?? request?.grade;
    const wantsFull = plan ? plan === 'full' : chosen === undefined || chosen === null;

    const result = wantsFull
      ? await grantFullAccess(user.uid, { via: 'owner-approval' })
      : await grantClassAccess(user.uid, { grade: chosen, via: 'owner-approval' });
    res.json({ ok: true, ...result });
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
      gradeNumber = parseGrade(grade);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  }
  const wantsFull = plan === 'full' || !hasGrade;

  try {
    const user = await findUser(email);
    const result = wantsFull
      ? await grantFullAccess(user.uid, {
          days: Number(days) || undefined,
          via: 'owner-dashboard',
        })
      : await grantClassAccess(user.uid, {
          grade: gradeNumber,
          days: Number(days) || undefined,
          via: 'owner-dashboard',
        });
    res.json({ ok: true, ...result });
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
      gradeNumber = parseGrade(grade);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  }

  try {
    const user = await findUser(email);
    const result = await revokeClassAccess(user.uid, { grade: gradeNumber });
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('admin revoke failed', error);
    res.status(404).json({ error: error.message ?? 'Could not find that account.' });
  }
});

/** The signed token's claims, read the same way as a Firebase user record. */
function tokenEntitled(user, grade) {
  const wrapper = { customClaims: user };
  return hasFullAccess(wrapper) || Boolean(activeClassAccess(wrapper)[grade]);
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
    if (!tokenEntitled(req.firebaseUser, paper.grade)) {
      return res.status(403).json({
        error: 'Test papers are part of the full-access plan. Unlock all classes for ₹499.',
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
  if (!tokenEntitled(req.firebaseUser, grade)) {
    return res.status(403).json({
      error: 'Downloading test papers is part of the full-access plan. Unlock all classes for ₹499.',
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
  let amount = null;
  try {
    amount = pricePaise();
  } catch {
    amount = null;
  }
  res.json({ ok: true, pricePaise: amount, configured: Boolean(process.env.RAZORPAY_KEY_ID) });
});

/**
 * Public app config. The app polls this on launch, every 30 seconds and
 * whenever it returns to the foreground, so the owner's kill switch reaches
 * every device without a new build. Never cached by a CDN.
 */
app.get('/api/config', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  try {
    res.json({ maintenance: await readMaintenance(), serverTime: Date.now() });
  } catch (error) {
    // Without Firestore the switch cannot be read. Keep the app usable and say
    // so in the log rather than blocking every family by accident.
    if (!maintenanceWarningLogged) {
      maintenanceWarningLogged = true;
      console.error('maintenance read failed (is Firestore enabled?)', error.message);
    }
    res.json({
      maintenance: {
        enabled: false,
        message: DEFAULT_MAINTENANCE_MESSAGE,
        updatedAt: null,
      },
      serverTime: Date.now(),
      warning: 'Maintenance mode is unavailable until Firestore is enabled in the Firebase project.',
    });
  }
});

/** One order for the ₹499 full-access plan (every class, one year). */
app.post('/api/orders', requireUser, async (req, res) => {
  try {
    const order = await createOrder({
      uid: req.firebaseUser.uid,
      email: req.firebaseUser.email,
    });

    const state = createState({
      uid: req.firebaseUser.uid,
      orderId: order.id,
      email: req.firebaseUser.email ?? '',
      plan: 'full',
      exp: Date.now() + 30 * 60 * 1000,
    });

    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      // Publishable key for the native SDK; the secret stays here.
      keyId: publicKeyId(),
      plan: 'full',
      // Used by the web build, which has no native Checkout.
      checkoutUrl: `${baseUrl(req)}/checkout?t=${encodeURIComponent(state)}`,
    });
  } catch (error) {
    console.error('order failed', error);
    res.status(500).json({ error: error.message ?? 'Could not start the payment.' });
  }
});

app.get('/checkout', async (req, res) => {
  const state = readState(req.query.t);
  if (!state) return res.status(400).send(page('Link expired', '<p>This payment link is invalid or has expired. Open the app and try again.</p>'));

  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    if (!keyId) throw new Error('Payments are not configured on the server yet.');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(checkoutPage({ state, token: String(req.query.t), keyId, amount: pricePaise() }));
  } catch (error) {
    res.status(500).send(page('Payments unavailable', `<p>${escapeHtml(error.message)}</p>`));
  }
});

/**
 * Returns the payment once the money is actually taken, capturing it first if
 * the account uses manual capture (`authorized`). Returns null while the
 * payment is still settling, so the caller can ask the app to retry.
 */
async function capturedPayment(paymentId) {
  let payment = await getPayment(paymentId).catch(() => null);
  if (!payment) return null;

  if (payment.status === 'authorized') {
    try {
      payment = await capturePayment({
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency ?? 'INR',
      });
    } catch (error) {
      // Another path (verify or webhook) can capture first; re-read and let the
      // status decide instead of failing the payment on a race.
      if (!/already captured/i.test(error.message ?? '')) throw error;
      payment = await getPayment(payment.id).catch(() => null);
    }
  }

  return payment?.status === 'captured' ? payment : null;
}

/**
 * Native SDK checkout. The app already has the three fields Razorpay returns
 * (step 5) and posts them here with its Firebase ID token. Nothing the app says
 * is trusted: the order is fetched from Razorpay, the signature is rebuilt with
 * the secret (step 6) and the captured status is checked (step 7) before the
 * class claim is written.
 */
app.post('/api/payments/verify', requireUser, async (req, res) => {
  const { orderId, paymentId, signature } = req.body ?? {};
  if (
    typeof orderId !== 'string' ||
    typeof paymentId !== 'string' ||
    typeof signature !== 'string'
  ) {
    return res
      .status(400)
      .json({ error: 'Pass the order id, payment id and signature from Checkout.' });
  }

  let order;
  try {
    order = await getOrder(orderId);
  } catch (error) {
    // A stale or invented order id is the caller's mistake, not a server fault.
    return res.status(400).json({ error: error.message ?? 'That order could not be found.' });
  }

  try {
    // The order was created for one account, so a payment can never be replayed
    // onto another login.
    if (order?.notes?.uid !== req.firebaseUser.uid) {
      return res.status(403).json({ error: 'This order belongs to another account.' });
    }

    // Orders made before the full-access plan named one class; both still work.
    const legacyGrade = order?.notes?.grade;
    let grade = null;
    if (legacyGrade !== undefined && legacyGrade !== null && legacyGrade !== '') {
      try {
        grade = parseGrade(legacyGrade);
      } catch (error) {
        return res.status(400).json({ error: error.message });
      }
    }

    if (Number(order.amount) !== pricePaise()) {
      return res.status(400).json({ error: 'Order amount does not match the price.' });
    }

    // Signed over Razorpay's own order id, never the one the app posted.
    if (!verifyPaymentSignature({ orderId: order.id, paymentId, signature })) {
      return res.status(400).json({ error: 'Payment signature could not be verified.' });
    }

    // The money has to be collected before the class opens.
    const captured = await capturedPayment(paymentId);
    if (!captured) {
      return res.status(409).json({ error: 'Payment is still processing. Try again in a moment.' });
    }
    if (Number(captured.amount) !== pricePaise()) {
      return res.status(400).json({ error: 'Order amount does not match the price.' });
    }

    const result = grade
      ? await grantClassAccess(req.firebaseUser.uid, {
          grade,
          via: 'razorpay-native',
          payment: { orderId: order.id, paymentId },
        })
      : await grantFullAccess(req.firebaseUser.uid, {
          via: 'razorpay-native',
          payment: { orderId: order.id, paymentId },
        });
    return res.json({ ok: true, ...result });
  } catch (error) {
    console.error('native verify failed', error);
    return res.status(500).json({ error: error.message ?? 'Could not confirm the payment.' });
  }
});

app.post('/api/verify', async (req, res) => {
  const { t, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};
  const state = readState(t);
  if (!state) return res.status(400).json({ error: 'Payment link expired. Open the app again.' });
  if (state.orderId !== razorpay_order_id) {
    return res.status(400).json({ error: 'Order does not match this payment link.' });
  }

  const validSignature = verifyPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
  });
  if (!validSignature) return res.status(400).json({ error: 'Payment signature could not be verified.' });

  try {
    const order = await getOrder(razorpay_order_id);
    if (Number(order.amount) !== pricePaise()) {
      return res.status(400).json({ error: 'Paid amount does not match the price.' });
    }

    const captured = await capturedPayment(razorpay_payment_id);
    if (!captured) {
      return res.status(409).json({ error: 'Payment is still processing. Try again in a moment.' });
    }
    if (Number(captured.amount) !== pricePaise()) {
      return res.status(400).json({ error: 'Paid amount does not match the price.' });
    }

    if (state.plan === 'full' || state.grade === undefined || state.grade === null) {
      await grantFullAccess(state.uid, {
        via: 'razorpay',
        payment: { orderId: razorpay_order_id, paymentId: razorpay_payment_id },
      });
    } else {
      await grantClassAccess(state.uid, {
        grade: state.grade,
        via: 'razorpay',
        payment: { orderId: razorpay_order_id, paymentId: razorpay_payment_id },
      });
    }
    return res.json({ ok: true, redirect: 'kidsplay://purchase?status=success' });
  } catch (error) {
    console.error('verify failed', error);
    return res.status(500).json({ error: error.message ?? 'Could not confirm the payment.' });
  }
});

app.post('/webhooks/razorpay', async (req, res) => {
  const signature = req.get('x-razorpay-signature');
  if (!req.rawBody || !verifyWebhookSignature(req.rawBody, signature)) {
    return res.status(400).json({ error: 'Invalid webhook signature.' });
  }

  try {
    const event = JSON.parse(req.rawBody.toString('utf8'));
    const payment = event?.payload?.payment?.entity;
    const orderEntity = event?.payload?.order?.entity;
    const uid = payment?.notes?.uid ?? orderEntity?.notes?.uid;
    const orderId = payment?.order_id ?? orderEntity?.id;
    const grade = payment?.notes?.grade ?? orderEntity?.notes?.grade;
    const plan =
      payment?.notes?.plan ?? orderEntity?.notes?.plan ?? (grade ? 'class' : 'full');

    // One line per delivery, so the server log shows what Razorpay actually sent.
    console.log(
      `razorpay webhook ${event?.event ?? 'unknown'} order=${orderId ?? '-'} uid=${uid ?? '-'} plan=${plan} grade=${grade ?? '-'}`,
    );

    const authorized = payment?.status === 'authorized';
    const paid = payment?.status === 'captured' || event?.event === 'order.paid';

    if (uid && orderId && (paid || authorized)) {
      const order = await getOrder(orderId);
      if (Number(order.amount) === pricePaise()) {
        // With manual capture this webhook may be the only thing that ever sees
        // the payment, so collect the money here. Failing loudly makes Razorpay
        // retry instead of letting the payment quietly expire.
        if (authorized) {
          const captured = await capturedPayment(payment.id).catch((error) => {
            console.error('webhook capture failed', payment.id, error.message);
            return null;
          });
          if (!captured) {
            return res.status(500).json({ ok: false, error: 'Capture did not complete.' });
          }
        }

        // The payment id makes this idempotent, so a webhook that lands after
        // the app's own verify call cannot extend the year a second time.
        const paymentRef = { orderId, paymentId: payment?.id ?? null };
        const result =
          plan === 'full' || grade === undefined || grade === null
            ? await grantFullAccess(uid, { via: 'razorpay-webhook', payment: paymentRef })
            : await grantClassAccess(uid, {
                grade,
                via: 'razorpay-webhook',
                payment: paymentRef,
              });
        if (result.duplicate) console.log(`webhook: payment ${payment?.id} already applied`);
      }
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('webhook failed', error);
    res.status(200).json({ ok: true });
  }
});

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)} · kalquira</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#FFFBF3;color:#2B2545;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
  .card{background:#fff;border:1px solid #F0E7D8;border-radius:24px;padding:28px;max-width:420px;width:100%;box-shadow:0 12px 30px rgba(59,47,90,.08);text-align:center}
  h1{font-size:22px;margin:12px 0 6px}p{color:#7E7891;line-height:1.55;font-size:14px}
</style></head><body><div class="card"><div style="font-size:40px">🎓</div><h1>${escapeHtml(title)}</h1>${body}</div></body></html>`;
}

function checkoutPage({ state, token, keyId, amount }) {
  const rupees = (amount / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const options = JSON.stringify({
    key: keyId,
    amount,
    currency: 'INR',
    name: 'kalquira',
    description: 'Full access — every class, one year',
    order_id: state.orderId,
    prefill: state.email ? { email: state.email } : {},
    notes: { uid: state.uid, plan: 'full' },
    theme: { color: '#7048E8' },
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Pay ${rupees} · kalquira</title>
<style>
  :root{color-scheme:light}
  body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#FFFBF3;color:#2B2545;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
  .card{background:#fff;border:1px solid #F0E7D8;border-radius:26px;padding:26px;max-width:440px;width:100%;box-shadow:0 14px 34px rgba(59,47,90,.09)}
  .kicker{font-size:11px;letter-spacing:1.4px;font-weight:800;color:#7E7891;margin:0 0 6px}
  h1{font-size:26px;margin:0}
  .price{font-size:40px;font-weight:900;color:#7048E8;margin:14px 0 2px}
  .sub{color:#7E7891;font-size:14px;margin:0 0 18px}
  ul{list-style:none;padding:0;margin:0 0 20px;display:flex;flex-direction:column;gap:9px}
  li{font-size:14px;font-weight:600;display:flex;gap:9px}
  li span{color:#2F9E44;font-weight:900}
  button{width:100%;border:0;border-radius:18px;padding:16px;font-size:16px;font-weight:800;color:#fff;background:#7048E8;cursor:pointer}
  button:disabled{opacity:.6}
  .note{font-size:13px;line-height:1.5;margin-top:14px;text-align:center;color:#7E7891}
  .err{color:#E03131;font-weight:700}
  .ok{color:#2F9E44;font-weight:800;font-size:16px}
  .hidden{display:none}
</style>
</head>
<body>
  <div class="card">
    <p class="kicker">ONE YEAR · ALL CLASSES</p>
    <h1>Unlock everything</h1>
    <div class="price">₹${rupees}</div>
    <p class="sub">${state.email ? escapeHtml(state.email) : 'Your kalquira account'}</p>
    <ul>
      <li><span>✓</span> Every game in Classes 1 to 5</li>
      <li><span>✓</span> All cloud test papers and offline packs</li>
      <li><span>✓</span> Access for one full year</li>
      <li><span>✓</span> No subscription, no ads</li>
    </ul>
    <button id="pay">Pay ₹${rupees}</button>
    <p class="note" id="status">Secure payment by Razorpay. UPI, cards and netbanking.</p>
    <p class="ok hidden" id="done">Payment received 🎉 You can return to the app.</p>
  </div>

  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <script>
    const statusEl = document.getElementById('status');
    const payBtn = document.getElementById('pay');
    const doneEl = document.getElementById('done');

    function show(text, isError) {
      statusEl.textContent = text;
      statusEl.className = 'note' + (isError ? ' err' : '');
    }

    async function confirmPayment(response) {
      show('Confirming your payment…', false);
      try {
        const result = await fetch('/api/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            t: ${JSON.stringify(token)},
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          }),
        });
        const data = await result.json().catch(() => ({}));
        if (result.ok && data.ok) {
          doneEl.classList.remove('hidden');
          payBtn.disabled = true;
          statusEl.classList.add('hidden');
          setTimeout(() => { window.location.href = data.redirect || 'kalquira://purchase?status=success'; }, 1200);
        } else {
          show(data.error || 'We could not confirm the payment. Contact support with your payment id.', true);
        }
      } catch (error) {
        show('Network problem while confirming. If money was deducted, it will be credited automatically.', true);
      }
    }

    const options = ${options};
    options.handler = confirmPayment;
    options.modal = { ondismiss: () => show('Payment window closed. Tap Pay to try again.', false) };

    const rzp = new Razorpay(options);
    rzp.on('payment.failed', (event) => show((event.error && event.error.description) || 'Payment failed. Try another method.', true));
    payBtn.addEventListener('click', () => rzp.open());
    window.addEventListener('load', () => setTimeout(() => rzp.open(), 350));
  </script>
</body>
</html>`;
}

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
