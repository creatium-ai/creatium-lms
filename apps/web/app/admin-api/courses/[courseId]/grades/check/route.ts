import type { GradeFileCheckResponse } from '@open-lms/contracts';
import { forwardGradeCheck } from '../../../../../_api/grade-file';
import { adminRoute } from '../../../../admin-route';

export const PUT = adminRoute<GradeFileCheckResponse, { courseId: string }>(
  ({ params }, request) => forwardGradeCheck(params, request),
  { paths: true },
);
