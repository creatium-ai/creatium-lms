import {
  AddCoursePartsBody,
  CourseModules,
  type ErrorCode,
  MAX_COURSE_MODULES,
  ModuleParams,
} from '@open-lms/contracts';
import {
  addCourseParts,
  type Database,
  type PartsRefusal,
  type PartsResult,
  type ReadModules,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { mayOpenAt } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { toCourseModules } from './course-modules.js';
import { notOpenable, toolRemoved } from './course-shapes.js';
import { REFUSALS } from './module-refusals.js';
import { refusedPlace } from './package-place.js';
import { seesPeople } from './people-rules.js';

const CONFLICT = 'conflict';
const PLACES = ['no_place', 'module_full', 'course_full'] as const;
type PlaceStatus = (typeof PLACES)[number];

/** `path` names what is in the way, for a page that says it in its own words. */
const refusal = (code: ErrorCode, path: string, message: string) => () =>
  new ApiError(code, message, [{ path, message }]);

const OWN: Record<Exclude<PartsRefusal, PlaceStatus>, () => ApiError> = {
  not_found: REFUSALS.not_found,
  modules_changed: REFUSALS.modules_changed,
  published_meanwhile: REFUSALS.published_meanwhile,
  required_lesson: REFUSALS.required_lesson,
  no_package: REFUSALS.no_package,
  ordered_package_already_in_course: REFUSALS.ordered_package_already_in_course,
  source_not_found: refusal(
    'not_found',
    'body.fromCourseId',
    'There is no such course to copy from',
  ),
  source_changed: refusal(
    CONFLICT,
    'body.fromRevision',
    'The course to copy from has changed since, so nothing was added',
  ),
  rules_apart: refusal(
    CONFLICT,
    'opensFor',
    'A lesson and its module open for some people each, by rules that do not fit in one. Copy the whole module',
  ),
  modules_full: refusal(
    CONFLICT,
    'body.moduleIds',
    `A course holds at most ${MAX_COURSE_MODULES} modules`,
  ),
  not_launchable: refusal(
    CONFLICT,
    'durationSeconds',
    'This course is published, and a video has no length yet',
  ),
};

const isPlace = (status: PartsRefusal): status is PlaceStatus =>
  (PLACES as readonly PartsRefusal[]).includes(status);

function added(result: PartsResult): ReadModules {
  switch (result.status) {
    case 'added':
      return result.course;
    case 'not_openable':
      throw notOpenable(result.item);
    case 'tool_removed':
      throw toolRemoved(result.item);
    default:
      throw isPlace(result.status) ? refusedPlace(result.status) : OWN[result.status]();
  }
}

/** Modules and lessons of another course of the company, copied into this one. */
export function registerCourseParts(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'post',
    path: '/courses/:courseId/modules/:moduleId/parts',
    access: 'courses.manage',
    params: ModuleParams,
    body: AddCoursePartsBody,
    response: CourseModules,
    errors: [
      'not_found',
      CONFLICT,
      'modules_changed',
      'module_full',
      'course_full',
      'item_not_openable',
    ],
    handler: async ({ principal, requestId, params, body, log }) => {
      const courseId = params.courseId.toLowerCase();
      const course = added(
        await addCourseParts(db(), actorOf(principal, requestId), {
          ...body,
          courseId,
          moduleId: params.moduleId.toLowerCase(),
          mayOpenAt: mayOpenAt(lti),
        }),
      );
      const { revision } = course;
      const counts = { modules: body.moduleIds.length, items: body.itemIds.length };
      log({ level: 'info', msg: 'course parts copied', courseId, revision, ...counts });
      return toCourseModules(db(), principal.organisationId, course, seesPeople(principal));
    },
  });
}
