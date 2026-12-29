import { forwardCourseFile } from '../../../_api/course-file';
import type { ImportedCourse } from '../../../_api/course-file-answer';
import { adminRoute } from '../../admin-route';

export const PUT = adminRoute<ImportedCourse>((_input, request) => forwardCourseFile(request), {
  paths: true,
});
