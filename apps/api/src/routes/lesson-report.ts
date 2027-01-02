import { CourseParams, LearnersFileQuery, LessonReport } from '@open-lms/contracts';
import { lessonReport, type Database } from '@open-lms/db';
import { overUnits, type Api } from '../http/route.js';
import { mustSeeAmong } from '../progress/must-see.js';
import { noSuchCourse } from './course-shapes.js';

/** The course's lessons for the same people as the filtered progress report. */
export function registerLessonReport(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/progress/courses/:courseId/lessons',
    access: overUnits('progress.read'),
    params: CourseParams,
    query: LearnersFileQuery,
    response: LessonReport,
    errors: ['not_found'],
    handler: async ({ principal, scope, params: { courseId }, query }) => {
      await mustSeeAmong(db(), { principal, scope }, courseId, query);
      const items = await lessonReport(db(), { scope, courseId, ...query });
      if (!items) {
        throw noSuchCourse();
      }
      return { items };
    },
  });
}
