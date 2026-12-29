import { openCourseFile } from '../../../../_api/course-file';
import { notDownloadedPath } from '../../../../admin/(shell)/courses/_course/model';
import { adminSavedFile } from '../../../admin-route';

export const GET = adminSavedFile<{ courseId: string }>(
  ({ courseId }) => openCourseFile(courseId),
  ({ courseId }, code) => notDownloadedPath(courseId, code),
);
