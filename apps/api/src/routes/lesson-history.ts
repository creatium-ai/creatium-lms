import { EnrolmentParams, LessonHistory } from '@open-lms/contracts';
import { lessonHistory, type Database } from '@open-lms/db';
import { overUnits, type Api } from '../http/route.js';
import { iso, isoOrNull, noSuchCourse } from './course-shapes.js';

export function registerLessonHistory(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/learners/:userId/lessons',
    access: overUnits('progress.read'),
    params: EnrolmentParams,
    response: LessonHistory,
    errors: ['not_found'],
    handler: async ({ scope, params }) => {
      const lessons = await lessonHistory(db(), { scope, ...params });
      if (!lessons) {
        throw noSuchCourse();
      }
      const items = lessons.map(({ attempt, mark, ...lesson }) => ({
        ...lesson,
        attempt: attempt && {
          startedAt: iso(attempt.startedAt),
          lastActivityAt: iso(attempt.lastActivityAt),
          completedAt: isoOrNull(attempt.completedAt),
        },
        mark: mark && { ...mark, markedAt: iso(mark.markedAt) },
      }));
      return { items };
    },
  });
}
