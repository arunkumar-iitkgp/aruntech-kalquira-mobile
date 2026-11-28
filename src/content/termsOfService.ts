import { publisher, type LegalDocument } from '@/content/legalDocument';

/**
 * Parent-facing Terms of Service, rendered at `/terms` and mirrored in
 * `TERMS_OF_SERVICE.md`. Plain-language, but it keeps the clauses that matter:
 * who may use the app, purchases, the licence, child safety, liability and
 * Indian governing law.
 */
export const termsOfService: LegalDocument = {
  title: 'Terms of Service',
  subtitle: 'For parents and guardians',
  effectiveDate: '29 November 2026',
  versionLabel: 'Terms version 2026-11-29',
  intro: [
    `These terms are between you (the parent or guardian) and ${publisher.name}, the publisher of kalquira. By creating an account or using the app, you accept them.`,
    'If you do not agree, please do not create an account or use the app.',
  ],
  sections: [
    {
      heading: '1. Who these terms are between',
      intro: `${publisher.name}, ${publisher.address}, publishes kalquira ("we", "us"). You are the parent or guardian who sets up and controls the account.`,
    },
    {
      heading: '2. Who may use kalquira',
      bullets: [
        'You must be 18 or older to create an account or make a purchase. The app asks you to confirm this, and an adult check runs before sign-up.',
        'A child may use the app only on your device and under your supervision, using a child profile you create.',
        'The account is for one family. Do not share it, resell access, or use the app for a commercial purpose.',
        'You agree to give accurate account information and to keep your Google account and parent PIN secure.',
      ],
    },
    {
      heading: '3. Your account',
      bullets: [
        'You sign in with Google. You are responsible for activity on your account until you tell us it has been compromised.',
        'The parent PIN protects purchases, child profiles, sign-out and account deletion. Tell us promptly if you think someone else knows it.',
        'You can sign out or delete your account at any time. Deleting the account removes server-side account data; child profiles are removed on the device separately.',
      ],
    },
    {
      heading: '4. Purchases and access',
      bullets: [
        'Paid plans are sold through Google Play, or through Razorpay where UPI/card checkout is offered.',
        'The price, billing period and what is included are shown before you pay. Access lasts for the period shown, or as described for a lifetime purchase.',
        'Google Play and Razorpay process the payment under their own terms. We receive the purchase status and reference, not your card or bank details.',
        'Refunds and cancellations follow the store or payment provider rules and applicable consumer law. Nothing here takes away a refund right you have by law.',
        'If a store subscription renews automatically, the store controls renewal and cancellation. Manage it in your Google Play subscriptions.',
      ],
    },
    {
      heading: '5. Licence and fair use',
      intro:
        'We grant you a personal, non-exclusive, non-transferable, revocable licence to use kalquira for your family, subject to these terms.',
      bullets: [
        'Do not copy, record, resell or redistribute the app, its games, questions or artwork, except as the law allows.',
        'Do not reverse engineer, probe, overload or attempt to bypass the app, its parent controls or its payment checks.',
        'Do not upload or submit unlawful, harmful or infringing material. The app has no feature for uploading user content.',
        'We may suspend or end access if these rules are broken, while preserving rights you have under law.',
      ],
    },
    {
      heading: "6. Children's safety",
      bullets: [
        'The games are designed for children in Nursery to Class 5. They are educational practice, not a substitute for school or professional advice.',
        'There is no advertising, behavioural tracking or targeted marketing, and no open chat.',
        'External links and support email are for parents; purchases and account actions sit behind the parent PIN.',
        'Deciding how long your child uses the app, and supervising that use, remains your responsibility.',
      ],
    },
    {
      heading: '7. Content and availability',
      bullets: [
        'We may add, change or remove games, questions, classes and test papers so the content stays correct and useful.',
        'Offline test papers are licensed for a limited period and stop opening after they expire.',
        'The app and cloud features depend on your device, connection and third-party services. We do not promise uninterrupted or error-free service, and we may pause it for maintenance.',
      ],
    },
    {
      heading: '8. Disclaimers and liability',
      intro:
        'To the extent the law allows, kalquira is provided "as is" and we do not promise that it will always be available, complete or free of errors.',
      bullets: [
        'To the extent the law allows, our total liability for a claim relating to the app is limited to the amount you paid us for it in the 12 months before the claim.',
        'Nothing in these terms excludes liability that cannot be excluded by law, or your rights under Indian consumer law.',
      ],
    },
    {
      heading: '9. Ending these terms',
      intro:
        'You may stop using the app and delete your account at any time. We may suspend or end access for a serious breach, fraud, or where the law requires it. Paid access ended for a breach is handled fairly and according to applicable law.',
    },
    {
      heading: '10. Changes to these terms',
      intro:
        'We may update these terms as the app changes. The effective date is shown at the top, and a material change is presented in the app. Continuing to use the app after a change means you accept the updated terms.',
    },
    {
      heading: '11. Governing law and disputes',
      intro: `These terms are governed by the laws of India. Please contact us first at ${publisher.grievanceEmail} so we can try to resolve the issue. Courts at ${publisher.city} have jurisdiction, without taking away any right you have to approach a consumer forum or another authority.`,
    },
    {
      heading: '12. Contact',
      bullets: [
        `${publisher.name}, ${publisher.address}.`,
        `Grievance / Data Protection Officer: ${publisher.grievanceOfficer}, ${publisher.grievanceEmail}, ${publisher.grievancePhone}.`,
        `Support: ${publisher.supportEmail}.`,
      ],
    },
  ],
};
