import crypto from 'node:crypto';
import { cached, invalidate } from './lib/cache.js';
import { offlineDays as configuredOfflineDays, signingSecret } from './lib/config.js';
import { firestore } from './lib/firestore.js';
import { buildDefaultPapers } from './content-bank.js';

/**
 * Cloud test series for Classes 1–5.
 *
 * Papers live in the Firestore collection `testSeries`, one document per paper
 * (id = paper id). The owner publishes with `POST /api/admin/content/publish`
 * or `npm run seed`; the app fetches lists and papers from this service instead
 * of shipping tests in the APK. If Firestore is not enabled yet, the built-in
 * bank in `content-bank.mjs` is served so the feature still works — but the
 * source of truth is still the server, never the app.
 *
 * Offline packs are time-boxed: an HMAC-signed licence binds the pack to one
 * account, one class and one expiry (default 7 days). The app stores the pack
 * and refuses to open it once that expiry passes or the account changes.
 */
const COLLECTION = 'testSeries';

/** Curriculum papers change only when the owner publishes, so cache them. */
const LIST_TTL_MS = 60 * 1000;
const PAPER_TTL_MS = 5 * 60 * 1000;
const listKey = (grade) => `papers:list:${grade}`;
const paperKey = (id) => `papers:paper:${id}`;

let warned = false;

/**
 * Firestore is the source of truth for published papers. When it is unreachable
 * the built-in bank below is served so the feature keeps working.
 */
const db = () => firestore();

function warnOnce(error) {
  if (warned) return;
  warned = true;
  console.error(
    `test series: Firestore is unavailable (${error.message}). Serving the built-in bank; run "npm run seed" once Firestore is enabled.`,
  );
}

export function offlineDays() {
  return configuredOfflineDays();
}

function contentSigningSecret() {
  return signingSecret();
}

function normalizeQuestion(raw, index) {
  const choices = Array.isArray(raw?.choices)
    ? raw.choices.map((choice) => String(choice)).filter((choice) => choice.length > 0)
    : [];
  const answer = String(raw?.answer ?? '');
  if (!raw?.prompt || choices.length < 2 || !choices.includes(answer)) return null;
  return {
    id: String(raw.id ?? `q${index + 1}`),
    prompt: String(raw.prompt),
    display: String(raw.display ?? ''),
    choices,
    answer,
  };
}

/** Validates a paper so a bad publish cannot break the app. */
export function normalizePaper(raw, id) {
  if (!raw || typeof raw !== 'object') throw new Error('Paper must be an object.');
  const grade = Number(raw.grade);
  if (!Number.isInteger(grade) || grade < 1 || grade > 5) {
    throw new Error('Paper grade must be 1 to 5.');
  }
  const questions = Array.isArray(raw.questions)
    ? raw.questions.map(normalizeQuestion).filter(Boolean)
    : [];
  if (questions.length < 1) throw new Error('Paper needs at least one valid question.');
  if (questions.length > 50) throw new Error('A paper can hold at most 50 questions.');

  return {
    id: String(raw.id ?? id),
    grade,
    subject: String(raw.subject ?? 'maths'),
    title: String(raw.title ?? 'Practice paper'),
    description: String(raw.description ?? ''),
    durationMinutes: Math.max(1, Math.min(120, Number(raw.durationMinutes) || 15)),
    version: Math.max(1, Number(raw.version) || 1),
    questions,
  };
}

function summary(paper) {
  return {
    id: paper.id,
    grade: paper.grade,
    subject: paper.subject,
    title: paper.title,
    description: paper.description,
    durationMinutes: paper.durationMinutes,
    version: paper.version,
    questionCount: paper.questions.length,
  };
}

function fallbackPapers(grade) {
  return buildDefaultPapers()
    .filter((paper) => paper.grade === grade)
    .map((paper, index) => normalizePaper(paper, `class-${grade}-paper-${index + 1}`));
}

async function readFirestorePapers(grade) {
  try {
    const snapshot = await db()
      .collection(COLLECTION)
      .where('grade', '==', grade)
      .get();
    if (snapshot.empty) return null;
    const papers = [];
    for (const doc of snapshot.docs) {
      try {
        papers.push(normalizePaper({ ...doc.data(), id: doc.id }, doc.id));
      } catch (error) {
        console.error(`test series: skipping invalid paper ${doc.id}: ${error.message}`);
      }
    }
    return papers.length > 0 ? papers : null;
  } catch (error) {
    warnOnce(error);
    return null;
  }
}

async function loadListPapers(grade) {
  const papers = (await readFirestorePapers(grade)) ?? fallbackPapers(grade);
  return papers
    .sort((a, b) => a.subject.localeCompare(b.subject) || a.title.localeCompare(b.title))
    .map(summary);
}

/** Metadata for every paper in one class, newest bank first. */
export async function listPapers(grade) {
  return cached(listKey(grade), LIST_TTL_MS, () => loadListPapers(grade));
}

async function loadPaper(id) {
  try {
    const doc = await db().collection(COLLECTION).doc(String(id)).get();
    if (doc.exists) return normalizePaper({ ...doc.data(), id: doc.id }, doc.id);
  } catch (error) {
    warnOnce(error);
  }

  for (let grade = 1; grade <= 5; grade += 1) {
    const found = fallbackPapers(grade).find((paper) => paper.id === String(id));
    if (found) return found;
  }
  return null;
}

/** One full paper, with its questions. */
export async function getPaper(id) {
  const key = String(id);
  // A missing paper is not cached, so a later publish shows up immediately.
  return cached(paperKey(key), PAPER_TTL_MS, () => loadPaper(key));
}

/** Owner-only: create or replace one paper in Firestore. */
export async function publishPaper(raw, id) {
  const paper = normalizePaper(raw, id ?? raw?.id);
  await db()
    .collection(COLLECTION)
    .doc(paper.id)
    .set({ ...paper, publishedAt: Date.now() }, { merge: false });
  await invalidate(listKey(paper.grade));
  await invalidate(paperKey(paper.id));
  return paper;
}

function contentHash(papers) {
  return crypto.createHash('sha256').update(JSON.stringify(papers)).digest('hex');
}

function sign(value) {
  return crypto.createHmac('sha256', contentSigningSecret()).update(value).digest('base64url');
}

function signedClaim(claim) {
  return sign(JSON.stringify(claim));
}

/**
 * Builds the download a paid account keeps on its device. The papers are fixed
 * for the licence's lifetime, and the licence cannot be moved to another uid or
 * another class because both are inside the signed claim.
 */
export async function buildOfflinePack({ uid, grade }) {
  const papers = [];
  for (const meta of await listPapers(grade)) {
    const paper = await getPaper(meta.id);
    if (paper) papers.push(paper);
  }

  const now = Date.now();
  const days = offlineDays();
  const hash = contentHash(papers);
  const claim = {
    uid,
    grade,
    packId: `class-${grade}-${hash.slice(0, 12)}`,
    contentHash: hash,
    issuedAt: now,
    serverTime: now,
    expiresAt: now + days * 24 * 60 * 60 * 1000,
  };

  return {
    ...claim,
    offlineDays: days,
    papers,
    signature: signedClaim(claim),
  };
}

/** Re-checks a licence the app kept, so a tampered or expired pack is caught. */
export function verifyOfflinePack({ uid, grade, packId, contentHash, issuedAt, serverTime, expiresAt, signature }) {
  const claim = {
    uid: String(uid ?? ''),
    grade: Number(grade),
    packId: String(packId ?? ''),
    contentHash: String(contentHash ?? ''),
    issuedAt: Number(issuedAt),
    serverTime: Number(serverTime),
    expiresAt: Number(expiresAt),
  };
  const expected = signedClaim(claim);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature ?? ''), 'utf8');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  const expiry = Number(expiresAt);
  return {
    valid,
    // A missing or malformed expiry must never read as "still valid forever".
    expired: !Number.isFinite(expiry) || expiry <= Date.now(),
    claim,
  };
}
