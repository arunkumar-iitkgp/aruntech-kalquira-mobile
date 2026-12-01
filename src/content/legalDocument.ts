import {
  grievanceOfficerEmail,
  grievanceOfficerName,
  grievanceOfficerPhone,
  publisherAddress,
  publisherCity,
  publisherName,
  supportEmail,
} from '@/config/legal';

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
  name: publisherName || 'ARUN KUMAR',
  address:
    publisherAddress ||
    'FLAT NO 105, VARDHMAN HOMES, MORIVALI PADA, AMBARNATH EAST, NEAR GREEN CITY, AMBARNATH, Thane, Maharashtra 421501',
  city: publisherCity || 'Thane, Maharashtra',
  grievanceOfficer: grievanceOfficerName || 'ARUN KUMAR',
  grievanceEmail: grievanceOfficerEmail || 'info.kalquira@gmail.com',
  grievancePhone: grievanceOfficerPhone || '9967779507',
  supportEmail: supportEmail || 'info.kalquira@gmail.com',
} as const;
