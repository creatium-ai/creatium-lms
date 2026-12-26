import type { SpreadsheetImportResponse } from '@open-lms/contracts';
import { forwardCourses } from '../../../_api/course-spreadsheet';
import { adminRoute } from '../../admin-route';

export const PUT = adminRoute<SpreadsheetImportResponse>(
  (_input, request) => forwardCourses(request),
  { paths: true },
);
