import {
  ChangeCourseGrades,
  CourseGrading,
  CourseParams,
  MyCourseGrades,
} from '@open-lms/contracts';
import {
  findGradedCourse,
  findMyCourse,
  readCourseGrading,
  saveCourseGrading,
  wholeOrganisation,
  type Database,
} from '@open-lms/db';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { rulesOf, withGrades } from '../progress/course-grades.js';
import { noSuchCourse } from './course-shapes.js';
import { registerGradeCorrections } from './grade-corrections.js';
import { registerGradeFile } from './grade-file.js';
import { registerGradebookRoutes } from './gradebook.js';
import { REFUSED } from './learning-refusals.js';

const SETTINGS = {
  path: '/courses/:courseId/grade-settings',
  access: 'courses.manage',
  params: CourseParams,
  response: CourseGrading,
} as const;

/** Whether a course gives a grade, and what each lesson counts. */
function registerGradeSettings(api: Api, db: () => Database): void {
  api.route({
    ...SETTINGS,
    method: 'get',
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params: { courseId } }) => {
      const grading = await readCourseGrading(db(), { organisationId, courseId });
      if (!grading) {
        throw noSuchCourse();
      }
      return grading;
    },
  });

  api.route({
    ...SETTINGS,
    method: 'put',
    body: ChangeCourseGrades,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { courseId }, body }) => {
      const actor = actorOf(principal, requestId);
      const saved = await saveCourseGrading(db(), actor, { courseId, ...body });
      if (!saved) {
        throw noSuchCourse();
      }
      if (saved === 'has_no_lessons') {
        throw new ApiError(
          'conflict',
          'Only a course made of lessons has categories or a pass grade.',
        );
      }
      if (saved === 'changed_meanwhile') {
        throw changedMeanwhile('these grade settings', ['settings']);
      }
      return saved;
    },
  });
}

/** The learner's own scores and grade in one of their courses. Never anyone else's. */
function registerMyGrades(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/courses/:courseId/grades',
    access: 'signed-in',
    params: CourseParams,
    response: MyCourseGrades,
    handler: async ({ principal: { organisationId, id: userId }, params: { courseId } }) => {
      const mine = await findMyCourse(db(), { organisationId, userId, courseId });
      if (mine.status !== 'found') {
        throw mine.status === 'not_found' ? noSuchCourse() : REFUSED[mine.status]();
      }
      const course = await findGradedCourse(db(), wholeOrganisation(organisationId), courseId);
      if (!course) {
        throw noSuchCourse();
      }
      if (!course.enabled) {
        return { enabled: false as const };
      }
      const { enrolmentId, completedAt, renewing } = mine.course;
      const [own] = await withGrades(db(), organisationId, course, [{ enrolmentId }]);
      const completed = completedAt !== null && !renewing;
      return {
        enabled: true as const,
        lessons: course.lessons,
        ...rulesOf(course),
        ...own,
        completed,
        ...(renewing && { renewing }),
      };
    },
  });
}

/** The course grade: its settings, everyone's in the gradebook, and the learner's own. */
export function registerCourseGradeRoutes(api: Api, db: () => Database): void {
  registerGradeSettings(api, db);
  registerGradebookRoutes(api, db);
  registerGradeCorrections(api, db);
  registerGradeFile(api, db);
  registerMyGrades(api, db);
}
