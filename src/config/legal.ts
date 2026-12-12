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

/**
 * Public HTTPS address of the published privacy policy. The app itself shows
 * the native `/privacy` screen; this URL is the copy Google Play requires and
 * the one you give to anyone who asks for the web version. Keep both in step
 * with `PRIVACY_POLICY.md`.
 */
export const privacyPolicyUrl = read(process.env.EXPO_PUBLIC_PRIVACY_URL);

/**
 * Public HTTPS address of the published terms of service. The app shows the
 * native `/terms` screen; this URL is for the store listing and the web copy.
 */
export const termsUrl = read(process.env.EXPO_PUBLIC_TERMS_URL);

/** Support address shown to parents, e.g. support@example.com. */
export const supportEmail = read(process.env.EXPO_PUBLIC_SUPPORT_EMAIL);

/** Publisher identity shown in the app and published legal copies. */
export const publisherName = read(process.env.EXPO_PUBLIC_PUBLISHER_NAME);
export const publisherAddress = read(process.env.EXPO_PUBLIC_PUBLISHER_ADDRESS);
export const publisherCity = read(process.env.EXPO_PUBLIC_PUBLISHER_CITY);

/**
 * Version of the privacy notice the parent agrees to at sign-up. Bump this
 * date whenever PRIVACY_POLICY.md or the in-app notice changes materially: the
 * age gate re-prompts for an adult confirmation, and the consent receipt sent
 * to the server records the new version (DPDP Section 6).
 */
export const privacyNoticeVersion = '2026-12-12';

/**
 * Who handles DPDP data-principal requests (access, correction, erasure,
 * grievance). Fill these in before submitting to Google Play; the privacy
 * policy published at `privacyPolicyUrl` must name the same person.
 */
export const grievanceOfficerName = read(process.env.EXPO_PUBLIC_GRIEVANCE_OFFICER);
export const grievanceOfficerEmail = supportEmail;
export const grievanceOfficerPhone = read(process.env.EXPO_PUBLIC_GRIEVANCE_PHONE);
