import { LegalDocumentScreen } from '@/components/LegalDocumentScreen';
import { privacyPolicy } from '@/content/privacyPolicy';

export default function PrivacyScreen() {
  return <LegalDocumentScreen document={privacyPolicy} />;
}
