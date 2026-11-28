import { grievanceOfficerEmail, grievanceOfficerName, supportEmail } from '@/config/legal';

/**
 * Shared shape for the in-app legal screens.
 *
 * The same text is published as `PRIVACY_POLICY.md` and `TERMS_OF_SERVICE.md`
 * at the repository root. Update the screen content and the Markdown together,
 * and bump the notice version when the substance changes (DPDP Section 6).
 *
 * Publisher and grievance details are marked placeholders on purpose. Fill
 * `PUBLIC_EXPO_*` variables where noted, or edit this block before release, and
 * keep the published Markdown identical.
 */

export type LegalSection = {
  heading: string;
  intro?: string;
  bullets?: string[];
  /** A highlighted closing line for the section. */
  note?: string;
};

export type LegalDocument = {
  title: string;
  subtitle: string;
  effectiveDate: string;
  versionLabel: string;
  intro: string[];
  sections: LegalSection[];
};

export const publisher = {
  name: '[Publisher legal name]',
  address: '[Registered address]',
  city: '[City, State]',
  grievanceOfficer: grievanceOfficerName || '[Grievance officer name]',
  grievanceEmail: grievanceOfficerEmail || '[grievance email]',
  grievancePhone: '[grievance phone]',
  supportEmail: supportEmail || '[support email]',
} as const;
