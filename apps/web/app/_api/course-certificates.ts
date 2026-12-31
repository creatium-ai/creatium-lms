import 'server-only';
import { CourseCertificateSettings, type ChangeCertificateSettings } from '@open-lms/contracts';
import { callAdminApi } from './admin-call';

const pathOf = (id: string) => `/courses/${encodeURIComponent(id)}/certificate-settings`;

export function fetchCertificateSettings(courseId: string) {
  return callAdminApi({ path: pathOf(courseId), shape: CourseCertificateSettings });
}

export function saveCertificateSettings(courseId: string, body: ChangeCertificateSettings) {
  return callAdminApi({
    path: pathOf(courseId),
    method: 'PUT',
    body,
    shape: CourseCertificateSettings,
  });
}
