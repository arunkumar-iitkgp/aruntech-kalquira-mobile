import AsyncStorage from '@react-native-async-storage/async-storage';
import { privacyNoticeVersion } from '@/config/legal';

/**
 * The neutral age gate and the adult confirmation behind it.
 *
 * kalquira is used by children but is set up by a parent or guardian. Before
 * any account exists — and therefore before any data is collected — the app
 * asks who is setting it up:
 *
 *   • an adult (18+) confirms directly, or
 *   • a child is told a grown-up must do it, and can only continue by passing
 *     the adult arithmetic challenge in `components/AdultChallenge`.
 *
 * Only a minimal record is kept on this device: when an adult confirmed, which
 * privacy-notice version was on screen, and the scope of what they agreed to.
 * No name, birth date, email or child detail is stored here. When the notice
 * version changes, `readAgeGate` reports no confirmation, so the gate is shown
 * again and a fresh receipt is recorded.
 */

const AGE_GATE_KEY = 'kalquira.ageGate.v1';

/** What the parent agrees to. Keep in step with `server/src/consent.js`. */
export const CONSENT_SCOPE = ['account-setup', 'parental-consent'] as const;

export type AgeGateRecord = {
  /** ISO time the adult confirmed they are the parent/guardian. */
  adultConfirmedAt: string;
  /** The privacy notice in force at that moment. */
  noticeVersion: string;
  /** Scope of consent, e.g. account setup and parental consent. */
  scope: string[];
};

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
 * The current adult confirmation for this device, or null when the age gate
 * has not been passed for the current notice version.
 */
export async function readAgeGate(): Promise<AgeGateRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(AGE_GATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    // A newer privacy notice needs a fresh confirmation.
    if (parsed.noticeVersion !== privacyNoticeVersion) return null;
    return {
      adultConfirmedAt: parsed.adultConfirmedAt,
      noticeVersion: parsed.noticeVersion,
      scope: parsed.scope.map(String).filter(Boolean),
    };
  } catch {
    // Unreadable storage means "not confirmed yet", never a bypass.
    return null;
  }
}

/** Stores the confirmation and returns the receipt that was written. */
export async function recordAdultConfirmation(): Promise<AgeGateRecord> {
  const record: AgeGateRecord = {
    adultConfirmedAt: new Date().toISOString(),
    noticeVersion: privacyNoticeVersion,
    scope: [...CONSENT_SCOPE],
  };
  await AsyncStorage.setItem(AGE_GATE_KEY, JSON.stringify(record)).catch(() => {
    // If storage fails the gate is simply asked again next launch.
  });
  return record;
}

/** Removes the local confirmation (used when the local data is wiped). */
export async function clearAgeGate(): Promise<void> {
  await AsyncStorage.removeItem(AGE_GATE_KEY).catch(() => {});
}
