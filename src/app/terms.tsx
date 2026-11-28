import { LegalDocumentScreen } from '@/components/LegalDocumentScreen';
import { termsOfService } from '@/content/termsOfService';

export default function TermsScreen() {
  return <LegalDocumentScreen document={termsOfService} />;
}
