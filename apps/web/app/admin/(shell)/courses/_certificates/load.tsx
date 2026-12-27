import 'server-only';
import { fetchCertificateSettings } from '../../../../_api/course-certificates';
import { changeCertificatePolicy } from './actions';
import { CertificateSettings } from './CertificateSettings';

/** Inject into the course Details panel only when the preview routes and schema are available. */
export async function loadCertificateCard(courseId: string) {
  const result = await fetchCertificateSettings(courseId);
  return result.ok ? (
    <CertificateSettings
      key={courseId}
      courseId={courseId}
      initial={result.data}
      save={changeCertificatePolicy}
    />
  ) : null;
}
