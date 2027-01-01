import { CommunitySettings, CourseDiscussionParams } from '@open-lms/contracts';
import { type Database, getCourseDiscussion, updateCourseDiscussion } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { courseRule, RUNS_COURSES, SWITCH_REFUSED } from './community-access.js';

const access = RUNS_COURSES;
const errors = ['not_found' as const];
const DISCUSSION = '/courses/:courseId/discussion';

const noDiscussion = () =>
  new ApiError('not_found', 'There is no such course, or Community is off');

/** The same switch for the space of one course. It is on until somebody turns it off. */
export function registerCourseSwitch(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: DISCUSSION,
    access,
    params: CourseDiscussionParams,
    response: CommunitySettings,
    errors,
    handler: async ({ principal, params: { courseId } }) => {
      const settings = await getCourseDiscussion(db(), principal.organisationId, courseId);
      if (!settings) {
        throw noDiscussion();
      }
      return settings;
    },
  });

  api.route({
    method: 'put',
    path: DISCUSSION,
    access,
    params: CourseDiscussionParams,
    body: CommunitySettings,
    response: CommunitySettings,
    errors: [...errors, 'conflict'],
    handler: async ({ principal, requestId, params: { courseId }, body }) => {
      const actor = actorOf(principal, requestId);
      const result = await updateCourseDiscussion(db(), actor, courseRule, { ...body, courseId });
      if (result.status === 'updated') {
        return result.settings;
      }
      throw result.status === 'not_found' ? noDiscussion() : SWITCH_REFUSED[result.status]();
    },
  });
}
