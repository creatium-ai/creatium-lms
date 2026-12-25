import { addLessonPicture } from '../../_api/lesson-pages';
import { adminRoute } from '../admin-route';

export const POST = adminRoute(({ body }) => addLessonPicture(body), { body: true });
