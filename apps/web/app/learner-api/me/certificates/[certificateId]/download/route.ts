import { fetchCertificatePdf } from '../../../../../_api/private-certificate';
import { learnerPdf } from '../../../../learner-route';

export const GET = learnerPdf<{ certificateId: string }>(({ certificateId }) =>
  fetchCertificatePdf(certificateId),
);
