import {
  type CourseModules,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
} from '@open-lms/contracts';
import {
  type AuditActor,
  type Database,
  findCourse,
  findCourseModules,
  lastDeletionOf,
  type LessonsRefusal,
  type PackageSeen,
  type PackageTarget,
  type SeesPeople,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { toCourseModules } from './course-modules.js';
import { noSuchCourse } from './course-shapes.js';
import { refusedChange } from './course-refused.js';
import { REFUSALS } from './module-refusals.js';
import { assertNotReplaced, packageChanged } from './package-seen.js';

/** Where an upload goes. Without a target, to a course that keeps its own content. */
export interface Place extends PackageSeen {
  courseId: string;
  target?: PackageTarget;
  revisionSeen?: number;
}

/** With the last time the course was deleted before the upload, so that one meanwhile is noticed. */
export interface AskedPlace extends Place {
  deletionSeen: string | null;
}

const REFUSED = {
  no_place: () => new ApiError('not_found', 'There is no such module or item in this course'),
  not_divided: () => new ApiError('conflict', 'Save this course with its modules first'),
  package_changed: packageChanged,
  modules_changed: REFUSALS.modules_changed,
  published_meanwhile: REFUSALS.published_meanwhile,
  module_full: () =>
    new ApiError('module_full', `A module holds at most ${MAX_MODULE_ITEMS} items`),
  course_full: () =>
    new ApiError('course_full', `A course holds at most ${MAX_COURSE_ITEMS} items`),
  modules_full: () => {
    const message = `Its folders become modules, and a course holds at most ${MAX_COURSE_MODULES}`;
    return new ApiError('package_refused', message, [{ path: 'too_many_modules', message }]);
  },
};

export const refusedPlace = (status: LessonsRefusal): ApiError =>
  status in REFUSED
    ? REFUSED[status as keyof typeof REFUSED]()
    : refusedChange(status as Exclude<LessonsRefusal, keyof typeof REFUSED>);

/** The course as its modules, for an answer. */
export async function modulesNow(
  db: Database,
  organisationId: string,
  courseId: string,
  sees?: SeesPeople,
): Promise<CourseModules> {
  const found = await findCourseModules(db, organisationId, courseId);
  if (!found) {
    throw noSuchCourse();
  }
  return toCourseModules(db, organisationId, found, sees);
}

/** Asked before an upload is read: nobody waits for one that has nowhere to go. */
export async function askPlace(db: Database, actor: AuditActor, place: Place): Promise<AskedPlace> {
  // Before the course is looked for: a deletion between the two is then a later one, too.
  const { courseId } = place;
  const { organisationId } = actor;
  const deletionSeen = await lastDeletionOf(db, { organisationId, courseId });
  await assertPlace(db, organisationId, place);
  await assertNotReplaced(db, actor, place);
  return { ...place, deletionSeen };
}

/** For an upload over several requests, which the deletion of its course ends. */
export async function assertPlace(
  db: Database,
  organisationId: string,
  { courseId, target, revisionSeen }: Place,
): Promise<void> {
  if (!target) {
    if (!(await findCourse(db, organisationId, courseId))) {
      throw noSuchCourse();
    }
    return;
  }
  const { modules, revision } = await modulesNow(db, organisationId, courseId);
  if ('itemId' in target) {
    if (!modules.some(({ items }) => items.some(({ id }) => id === target.itemId))) {
      throw refusedPlace('no_place');
    }
    return;
  }
  const module = modules.find(({ id }) => id === target.moduleId);
  if (!module) {
    throw refusedPlace('no_place');
  }
  if (module.title === null) {
    throw refusedPlace('not_divided');
  }
  if (revisionSeen !== undefined && revisionSeen !== revision) {
    throw refusedPlace('modules_changed');
  }
}
