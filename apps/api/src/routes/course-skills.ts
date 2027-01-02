import {
  CourseParams,
  CourseSkills,
  CourseSkillsEdit,
  MySkillCourses,
  MySkillParams,
  PersonParams,
  PersonSkillEvidence,
  SKILL_COURSES_MAX,
} from '@open-lms/contracts';
import {
  listMySkillCourses,
  readCourseSkills,
  readSkillEvidence,
  saveCourseSkills,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { overUnits, type Api } from '../http/route.js';
import { actorOf, NO_SUCH_PERSON } from '../people/answer.js';
import { noSuchCourse } from './course-shapes.js';

const PATH = '/courses/:courseId/skills';

function savedSkills(result: Awaited<ReturnType<typeof saveCourseSkills>>): CourseSkills {
  switch (result) {
    case 'not_found':
      throw noSuchCourse();
    case 'changed_meanwhile':
      throw changedMeanwhile('the skills of this course', ['skillIds']);
    case 'missing_skill':
      throw new ApiError('not_found', 'A skill is no longer available');
    default:
      return { skillIds: result };
  }
}

/** Which skills a course supports, for its author. */
function registerSetting(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: PATH,
    access: 'courses.manage',
    params: CourseParams,
    response: CourseSkills,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params }) => {
      const skillIds = await readCourseSkills(db(), { organisationId, courseId: params.courseId });
      if (!skillIds) {
        throw noSuchCourse();
      }
      return { skillIds };
    },
  });
  api.route({
    method: 'put',
    path: PATH,
    access: 'courses.manage',
    params: CourseParams,
    body: CourseSkillsEdit,
    response: CourseSkills,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, body }) =>
      savedSkills(
        await saveCourseSkills(db(), actorOf(principal, requestId), {
          courseId: params.courseId,
          ...body,
        }),
      ),
  });
}

/** What finished courses show about a skill. They never change its level: only scores do. */
export function registerCourseSkillRoutes(api: Api, db: () => Database): void {
  registerSetting(api, db);
  api.route({
    method: 'get',
    path: '/me/skills/:skillId/courses',
    access: 'signed-in',
    params: MySkillParams,
    response: MySkillCourses,
    handler: async ({ principal: { id: userId, organisationId }, params }) => ({
      courses: await listMySkillCourses(
        db(),
        { userId, organisationId },
        params.skillId,
        SKILL_COURSES_MAX,
      ),
    }),
  });
  // Someone who holds it over a unit reads about the people in it and below it, and nobody else.
  api.route({
    method: 'get',
    path: '/progress/people/:id/skill-evidence',
    access: overUnits('progress.read'),
    params: PersonParams,
    response: PersonSkillEvidence,
    errors: ['not_found'],
    handler: async ({ scope, params }) => {
      const evidence = await readSkillEvidence(db(), scope, params.id, SKILL_COURSES_MAX);
      if (!evidence) {
        throw new ApiError('not_found', NO_SUCH_PERSON);
      }
      return evidence;
    },
  });
}
