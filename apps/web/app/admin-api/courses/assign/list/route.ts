import type { EnrolmentListResponse } from '@open-lms/contracts';
import { forwardList } from '../../../../_api/enrolment-list';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<EnrolmentListResponse>((_input, request) => forwardList(request), {
  paths: true,
});
