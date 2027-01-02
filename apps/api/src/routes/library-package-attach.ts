import { AttachLibraryPackageBody, CourseModules, ModuleParams } from '@open-lms/contracts';
import { attachLibraryPackage, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { contentOff } from '../scorm/off.js';
import type { ObjectStore } from '../storage/object-store.js';
import { REFUSALS } from './module-refusals.js';
import { modulesNow, refusedPlace } from './package-place.js';
import { seesPeople } from './people-rules.js';

type AttachStatus = Awaited<ReturnType<typeof attachLibraryPackage>>['status'];

function refused(status: Exclude<AttachStatus, 'attached'>): ApiError {
  if (status === 'no_package') {
    return new ApiError('not_found', 'There is no such library package');
  }
  if (status === 'changed') {
    return REFUSALS.modules_changed();
  }
  if (status === 'published_meanwhile') {
    return REFUSALS.published_meanwhile();
  }
  if (status === 'ordered_package_already_in_course') {
    const message = 'This course already has a copy of this ordered SCORM package.';
    return new ApiError('package_refused', message, [{ path: status, message }]);
  }
  return refusedPlace(status);
}

/** Adds every lesson of a library package to a module, or none of them. */
export function registerLibraryPackageAttach(
  api: Api,
  db: () => Database,
  store?: ObjectStore,
): void {
  api.route({
    method: 'post',
    path: '/courses/:courseId/modules/:moduleId/library-package',
    access: 'courses.manage',
    params: ModuleParams,
    body: AttachLibraryPackageBody,
    response: CourseModules,
    errors: [
      'not_found',
      'conflict',
      'modules_changed',
      'module_full',
      'course_full',
      'package_refused',
      'content_unavailable',
    ],
    handler: async ({ principal, requestId, params, body }) => {
      if (!store) {
        throw contentOff('SCORM and cmi5');
      }
      const database = db();
      const actor = actorOf(principal, requestId);
      const courseId = params.courseId.toLowerCase();
      const result = await attachLibraryPackage(database, actor, {
        ...body,
        courseId,
        moduleId: params.moduleId.toLowerCase(),
      });
      if (result.status !== 'attached') {
        throw refused(result.status);
      }
      return modulesNow(database, actor.organisationId, courseId, seesPeople(principal));
    },
  });
}
