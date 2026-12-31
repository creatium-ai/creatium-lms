import 'server-only';
import { loadBrand } from '../../../../_api/brand';
import { fetchCertificateSettings } from '../../../../_api/course-certificates';
import { changeCertificatePolicy } from './actions';
import { CertificateSettings } from './CertificateSettings';

/** The switch in a course's Details, for someone who may change the course. */
export async function loadCertificateCard({ id: courseId, title }: { id: string; title: string }) {
  const [result, brand] = await Promise.all([fetchCertificateSettings(courseId), loadBrand()]);
  const details = {
    course: title,
    company: brand.name ?? '',
    brand: { picture: brand.logo, primary: brand.look?.mainColor },
  };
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
