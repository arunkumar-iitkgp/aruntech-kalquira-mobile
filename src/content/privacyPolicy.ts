import { privacyNoticeVersion } from '@/config/legal';
import { publisher, type LegalDocument } from '@/content/legalDocument';

/**
 * Parent-facing privacy notice, rendered at `/privacy` and mirrored in
 * `PRIVACY_POLICY.md`. It says the same thing as the legal copy in shorter,
 * plainer sections: local-only child data, parent account data, processors,
 * retention, rights and contact.
 */
export const privacyPolicy: LegalDocument = {
  title: 'Privacy Policy',
  subtitle: 'For parents and guardians',
  effectiveDate: '29 November 2026',
  versionLabel: `Notice version ${privacyNoticeVersion}`,
  intro: [
    'This notice explains, in plain language, what kalquira collects, why, and the choices you have. It is written to match what the app actually does.',
    'kalquira is for children in Nursery to Class 5, but the account is created and controlled by a parent or guardian.',
  ],
  sections: [
    {
      heading: '1. Who we are',
      intro: `${publisher.name} publishes kalquira ("we", "us"). For India's Digital Personal Data Protection Act, 2023 (DPDP Act), we are the Data Fiduciary for the parent's account data.`,
      bullets: [
        `Publisher: ${publisher.name}, ${publisher.address}.`,
        `Grievance / Data Protection Officer: ${publisher.grievanceOfficer}, ${publisher.grievanceEmail}, ${publisher.grievancePhone}.`,
        `Support: ${publisher.supportEmail}.`,
      ],
      note: 'We aim to acknowledge a request within 7 days and respond within 30 days.',
    },
    {
      heading: "2. Your child's data stays on this phone",
      intro:
        "A child's name, class (Nursery or Class 1–5), stars, best scores, games played, time spent and traced characters are stored only on your device, against a local profile id.",
      bullets: [
        'It is never sent to our servers, never stored in a database, never put in a push notification, never attached to a crash report, and never used for analytics or advertising.',
        'There is no account API route that accepts a child profile.',
        "Deleting a child profile in the app deletes that child's local record. Uninstalling the app deletes all of it. Signing out does not, because the record belongs to the device, not the account.",
        'If you delete the parent account, child profiles stay on the device until you delete them in the Children screen or uninstall the app.',
      ],
      note: 'We do not build a profile of a child, serve advertising, or use advertising, session-replay, device-fingerprinting or behavioural-analytics tools.',
    },
    {
      heading: '3. What we collect about you',
      bullets: [
        'Sign-in: your Google email, Firebase account id and, if Google provides it, your display name.',
        'Access: your plan, trial, unlocked classes, purchase history and any access request.',
        'Parent controls: a salted hash of your parent PIN, a hash of any reset code, and attempt counts. The PIN itself is never stored.',
        'Consent receipt: the privacy-notice version you accepted, the scope and the time.',
        'Notifications: the device push token, platform, app version and last-opened time, only if you allow notifications.',
        'Security logs: route, method, status, account id, IP address and time, used to detect abuse and investigate incidents.',
        'Crash reports: only after sign-in, with emails, tokens, payment keys and child data removed.',
      ],
      note: 'We do not collect your phone number, contacts, location, photos, microphone or camera. The Android build blocks storage and NFC permissions and requests no such access.',
    },
    {
      heading: '4. Payments',
      intro:
        'Google Play handles in-app purchases. We receive the purchase status and transaction reference — not your card or bank details. Google handles payment data under its own policies.',
    },
    {
      heading: '5. Why we use it',
      intro:
        'We rely on your consent, given when you confirm you are the parent or guardian and accept this notice. We use the data to provide the account, deliver what you paid for, prevent fraud and abuse, keep the service secure, and meet legal obligations.',
      note: 'We do not sell personal data, share it for advertising, or make automated decisions about you or your child.',
    },
    {
      heading: '6. Who helps us run the app',
      intro:
        'Only service providers that run kalquira, for the purposes above. We may also disclose data where the law, a court order or a lawful authority requires it, or to protect the rights and safety of users. We do not give it to anyone else.',
      bullets: [
        'Google Firebase (Authentication, Firestore, Cloud Messaging) — sign-in and data storage.',
        'Cloudflare (Workers) — the account/payment API and security logs.',
        'Google Play — purchase processing and verification.',
        'Resend — parent PIN reset and service emails.',
        'Sentry — crash reports after sign-in, with personal data scrubbed.',
      ],
    },
    {
      heading: '7. Children and parent checks',
      intro:
        'The app opens with a neutral age screen. It starts empty and asks for a birth month and year, with no suggestion of which answer to give. The app acts on the age group only. A person aged 13 or under is shown the child version and is asked to fetch a parent or guardian; an account can only be created by someone who confirms they are 18 or over and passes an arithmetic parental gate. The parent PIN protects purchases, child profiles, sign-out and account deletion.',
      bullets: [
        'Your confirmation is saved as a consent receipt: time, notice version and scope only.',
        'The age screen answer is turned into an age group on this device. The birth date itself is not stored or sent anywhere.',
        "We never ask for a child's name, photo, date of birth on a profile, or identity documents.",
      ],
    },
    {
      heading: '8. How long we keep it',
      bullets: [
        'Account data: while the account exists. Deleting it removes the Firebase user, access record, parent PIN, consent receipt and push token.',
        'Security logs: 30 days for request logs and at least 90 days for security events; longer only for an investigation or a legal duty.',
        'Crash reports: the Sentry retention period (30 days by default).',
        'Child data: on your device until you delete the profile or uninstall the app.',
      ],
    },
    {
      heading: '9. How we protect it',
      bullets: [
        'All traffic uses HTTPS; cleartext HTTP is disabled in the Android build.',
        'Database rules let an account read only its own access record; every other read and all client writes are refused. Storage refuses all client access.',
        'Purchase receipts are verified on the server with Google Play.',
        'Server credentials are Cloudflare secrets. No service-account key, payment secret or webhook secret is in the app.',
        'Parent PINs are salted hashes with attempt limits and lockout; reset codes expire and are single-use.',
        'Security events are logged in a structured, redacted form for investigation.',
      ],
      note: 'If a personal data breach occurs, we notify the Data Protection Board of India and affected parents as the DPDP Act and Rules require.',
    },
    {
      heading: '10. Your rights and choices',
      bullets: [
        'Access: use the app, contact us, or use GET /api/entitlement and GET /api/consent. Child data is visible on your device in Progress and Parent.',
        'Correct: email and display name through Google or support; plan errors through support; child names and classes in the app.',
        'Erase: Plans screen → Delete my account (behind the parent PIN), or email us. Child profiles are removed in the Children screen or by uninstalling.',
        'Withdraw consent: delete your account. This stops processing based on consent and does not affect processing already carried out.',
        'Nominate: write to the grievance officer to nominate someone to exercise your rights in the event of death or incapacity.',
        'Complain: contact us first, then the Data Protection Board of India if you are not satisfied.',
      ],
      note: 'We do not charge for a reasonable request. We may ask you to verify control of the account email first.',
    },
    {
      heading: '11. Where your data is processed',
      intro:
        "The backend runs on Cloudflare's network and Firebase/Google Cloud, so account data may be processed outside India by those providers under their standard safeguards. Child learning data is never transferred because it stays on your device.",
    },
    {
      heading: '12. Changes to this notice',
      intro:
        'The effective date and notice version are shown at the top of this screen and on the sign-in screen. A material change gets a new version; the app asks you to confirm the new notice and records a fresh consent receipt.',
    },
    {
      heading: '13. Contact us',
      bullets: [
        `${publisher.name}, ${publisher.address}.`,
        `Grievance / Data Protection Officer: ${publisher.grievanceOfficer}, ${publisher.grievanceEmail}, ${publisher.grievancePhone}.`,
        `Support: ${publisher.supportEmail}.`,
      ],
    },
  ],
};
