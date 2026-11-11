/**
 * Accounts that own this app.
 *
 * They never pay and never stay locked, even before any server claim reaches
 * the device (first launch, offline, freshly reset token). This list is the
 * instant, offline fallback: every class is open for these addresses.
 *
 * To give a parent the full-access plan (every class, one year), run (with the
 * service-account key):
 *
 *   npm --prefix server run grant -- someone@example.com
 *
 * Add `--class 2` for a single-class courtesy. This works for any account
 * without touching the code.
 */
export const ownerEmails = [
  // Owner: Arun Kumar (M20, IIT Kharagpur)
  'arunkumar.m20.iitkgp@gmail.com',
  'owner1@example.com',
  'owner2@example.com',
] as const;

/** True when this signed-in address belongs to the app owner. */
export function isOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ownerEmails.some((owner) => owner === normalized);
}
