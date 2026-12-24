import { readMyCoursePicture } from '../../../../../_api/course-pictures';
import { learnerPicture } from '../../../../learner-route';

export const GET = learnerPicture<{ courseId: string }>(({ courseId }) =>
  readMyCoursePicture(courseId),
);
