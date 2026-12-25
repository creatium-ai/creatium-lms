import { readLessonPicture } from '../../../_api/lesson-pages';
import { adminPicture } from '../../admin-route';

export const GET = adminPicture<{ pictureId: string }>(({ pictureId }) =>
  readLessonPicture(pictureId),
);
