import type { CheckedCourseFile } from '@open-lms/contracts';
import { forwardFileToCheck } from '../../../../_api/course-file';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<CheckedCourseFile>((_input, request) => forwardFileToCheck(request), {
  paths: true,
});
