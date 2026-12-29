import type { AssignFileResponse } from '@open-lms/contracts';
import { forwardAssign } from '../../../_api/assign-file';
import { adminRoute } from '../../admin-route';

export const PUT = adminRoute<AssignFileResponse>((_input, request) => forwardAssign(request), {
  paths: true,
});
