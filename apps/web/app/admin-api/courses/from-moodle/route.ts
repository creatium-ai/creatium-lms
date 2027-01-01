import { forwardMoodleFile } from '../../../_api/course-file';
import type { ImportedMoodleCourse } from '../../../_api/course-file-answer';
import { adminRoute } from '../../admin-route';

export const PUT = adminRoute<ImportedMoodleCourse>(
  (_input, request) => forwardMoodleFile(request),
  { paths: true },
);
