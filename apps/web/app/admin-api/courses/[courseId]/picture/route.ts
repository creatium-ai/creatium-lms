import { readCoursePicture } from '../../../../_api/course-pictures';
import { adminPicture } from '../../../admin-route';

export const GET = adminPicture<{ courseId: string }>(({ courseId }) =>
  readCoursePicture(courseId),
);
