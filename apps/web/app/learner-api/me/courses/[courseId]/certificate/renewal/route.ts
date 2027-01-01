import { renewCertificate } from '../../../../../../_api/private-certificate';
import { learnerRoute } from '../../../../../learner-route';

export const POST = learnerRoute<unknown, { courseId: string }>(
  ({ params }) => renewCertificate(params.courseId),
  { paths: true },
);
