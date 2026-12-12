import AsyncStorage from '@react-native-async-storage/async-storage';
import { privacyNoticeVersion } from '@/config/legal';

/**
 * The neutral age screen and the adult confirmation behind it.
 *
 * kalquira is used by children but is set up by a parent or guardian. Before
 * any account exists — and therefore before any data is collected — the app
 * asks the person on this phone for their birth month and year. The answer is
 * turned into an age group and only that group is kept:
 *
 *   • child — 13 or younger. The app points to a grown-up to set up the
 *     account; the child is never sent through sign-in, purchases or links.
 *   • teen  — 14 to 17.
 *   • adult — 18 or over.
 *
 * The screen itself must stay neutral: it starts blank, it never suggests an
 * age, and it never says which answer unlocks anything.
 *
 * Only a minimal record is kept on this device: the age group, when the answer
 * was given, which privacy-notice version was on screen, and the scope of what
 * the parent agreed to. No name, birth date, email or child detail is stored
 * here. When the notice version changes, `readAgeGate` reports no record, so
 * the screen is shown again and a fresh receipt is recorded.
 */

const AGE_GATE_KEY = 'kalquira.ageGate.v1';

/** What the parent agrees to. Keep in step with `server/src/consent.js`. */
export const CONSENT_SCOPE = ['account-setup', 'parental-consent'] as const;

/** 13 and under counts as a child under the Families Policy. */
export const CHILD_MAX_AGE = 13;

/** Account creation and purchases need an adult. */
export const ADULT_AGE = 18;

/** The finest age detail that is kept. */
export type AgeBand = 'child' | 'teen' | 'adult';

export type AgeGateRecord = {
  /** ISO time the answer was given. */
  adultConfirmedAt: string;
  /** The privacy notice in force at that moment. */
  noticeVersion: string;
  /** Scope of consent, e.g. account setup and parental consent. */
  scope: string[];
  /**
   * Age group from the neutral age screen. Optional so a record written by an
   * older build still reads as valid.
   */
  ageBand?: AgeBand;
};

const isAgeBand = (value: unknown): value is AgeBand =>
  value === 'child' || value === 'teen' || value === 'adult';

const isRecord = (raw: unknown): raw is AgeGateRecord => {
  if (!raw || typeof raw !== 'object') return false;
  const value = raw as Partial<AgeGateRecord>;
  return (
    typeof value.adultConfirmedAt === 'string' &&
    Number.isFinite(Date.parse(value.adultConfirmedAt)) &&
    typeof value.noticeVersion === 'string' &&
    Array.isArray(value.scope)
  );
};

/**
 * Age in whole years on `now`. `month` is 1–12. A birthday later in the year
 * has not happened yet, so the age steps down by one.
 */
export function ageFromBirth(month: number, year: number, now: Date = new Date()): number {
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  let age = currentYear - year;
  if (currentMonth < month) age -= 1;
  return age;
}

/** Maps an age in years to the group the app acts on. */
export function bandForAge(age: number): AgeBand {
  if (age <= CHILD_MAX_AGE) return 'child';
  if (age < ADULT_AGE) return 'teen';
  return 'adult';
}

/**
 * The current answer for this device, or null when the age screen has not been
 * answered for the current notice version.
 */
export async function readAgeGate(): Promise<AgeGateRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(AGE_GATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    // A newer privacy notice needs a fresh answer.
    if (parsed.noticeVersion !== privacyNoticeVersion) return null;
    return {
      adultConfirmedAt: parsed.adultConfirmedAt,
      noticeVersion: parsed.noticeVersion,
      scope: parsed.scope.map(String).filter(Boolean),
      ageBand: isAgeBand(parsed.ageBand) ? parsed.ageBand : undefined,
    };
  } catch {
    // Unreadable storage means "not answered yet", never a bypass.
    return null;
  }
}

/** Records the age group from the neutral screen. */
export async function recordAgeBand(band: AgeBand): Promise<AgeGateRecord> {
  const record: AgeGateRecord = {
    adultConfirmedAt: new Date().toISOString(),
    noticeVersion: privacyNoticeVersion,
    scope: [...CONSENT_SCOPE],
    ageBand: band,
  };
  await AsyncStorage.setItem(AGE_GATE_KEY, JSON.stringify(record)).catch(() => {
    // If storage fails the screen is simply shown again next launch.
  });
  return record;
}

/** Records that a parent or guardian confirmed they are 18 or over. */
export async function recordAdultConfirmation(): Promise<AgeGateRecord> {
  return recordAgeBand('adult');
}

/** Removes the local answer (used when the local data is wiped). */
export async function clearAgeGate(): Promise<void> {
  await AsyncStorage.removeItem(AGE_GATE_KEY).catch(() => {});
}
