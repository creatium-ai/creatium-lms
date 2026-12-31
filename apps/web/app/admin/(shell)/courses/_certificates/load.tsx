import 'server-only';
import { fetchCertificateSettings } from '../../../../_api/course-certificates';
import { changeCertificatePolicy } from './actions';
import type { PreviewDetails } from './AwardPreview';
import { CertificateSettings } from './CertificateSettings';

/** Inject into the course Details panel only when the preview routes and schema are available. */
export async function loadCertificateCard(courseId: string, details: PreviewDetails) {
  const result = await fetchCertificateSettings(courseId);
  return result.ok ? (
    <CertificateSettings
      key={courseId}
      courseId={courseId}
      details={details}
      initial={result.data}
      save={changeCertificatePolicy}
    />
  ) : null;
}
