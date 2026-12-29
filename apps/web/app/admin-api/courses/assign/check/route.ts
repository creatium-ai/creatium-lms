import type { AssignFileCheckResponse } from '@open-lms/contracts';
import { forwardAssignCheck } from '../../../../_api/assign-file';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<AssignFileCheckResponse>(
  (_input, request) => forwardAssignCheck(request),
  { paths: true },
);
