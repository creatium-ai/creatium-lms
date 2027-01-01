import { CertificateRenewal } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

/** Begins the course again, for a new certificate. */
export const renewCertificate = (courseId: string): Promise<ClientResult<CertificateRenewal>> =>
  callLearnerApi({
    method: 'POST',
    path: `/me/courses/${courseId}/certificate/renewal`,
    shape: CertificateRenewal,
  });
