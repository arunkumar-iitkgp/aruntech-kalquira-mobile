/**
 * Where parents can read the legal notice and get help.
 *
 * Google Play's Families Policy requires a privacy policy that matches what a
 * child-directed app actually collects, and India's DPDP Act requires a notice
 * before that collection. The app shows the notice on the sign-in screen and in
 * the parent dashboard, but the URLs live here (via EXPO_PUBLIC_* so they can
 * change per build) instead of being hardcoded into screens.
 *
 * Set these in `.env` for local builds and in `eas.json` → build.<profile>.env
 * (or as EAS environment variables) for store builds. A link is hidden rather
 * than shown broken when its URL is empty, so fill all three before submitting.
 */
const read = (value: string | undefined) => (value ?? '').trim();

/** Public HTTPS address of the published privacy policy. */
export const privacyPolicyUrl = read(process.env.EXPO_PUBLIC_PRIVACY_URL);

/** Public HTTPS address of the terms of service, when you publish one. */
export const termsUrl = read(process.env.EXPO_PUBLIC_TERMS_URL);

/** Support address shown to parents, e.g. support@example.com. */
export const supportEmail = read(process.env.EXPO_PUBLIC_SUPPORT_EMAIL);

export const hasLegalLinks = Boolean(privacyPolicyUrl || termsUrl);
