import type { LessonFile } from '@open-lms/contracts';
import { forwardLessonFile } from '../../_api/lesson-files';
import { adminRoute } from '../admin-route';

export const POST = adminRoute<LessonFile>((_input, request) => forwardLessonFile(request), {
  paths: true,
});
