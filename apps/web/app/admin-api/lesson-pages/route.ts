import { addLessonPage } from '../../_api/lesson-pages';
import { adminRoute } from '../admin-route';

export const POST = adminRoute(({ body }) => addLessonPage(body), { body: true });
