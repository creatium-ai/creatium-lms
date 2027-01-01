import type { GradeFileResponse } from '@open-lms/contracts';
import { forwardGrades } from '../../../../_api/grade-file';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<GradeFileResponse, { courseId: string }>(
  ({ params }, request) => forwardGrades(params, request),
  { paths: true },
);
