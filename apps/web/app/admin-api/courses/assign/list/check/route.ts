import type { EnrolmentListCheckResponse } from '@open-lms/contracts';
import { forwardListCheck } from '../../../../../_api/enrolment-list';
import { adminRoute } from '../../../../admin-route';

export const PUT = adminRoute<EnrolmentListCheckResponse>(
  (_input, request) => forwardListCheck(request),
  { paths: true },
);
