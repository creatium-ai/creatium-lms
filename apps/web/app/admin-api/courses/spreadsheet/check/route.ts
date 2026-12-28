import type { SpreadsheetCheckResponse } from '@open-lms/contracts';
import { forwardCoursesCheck } from '../../../../_api/course-spreadsheet';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<SpreadsheetCheckResponse>(
  (_input, request) => forwardCoursesCheck(request),
  { paths: true },
);
