import {
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  type SavedModule,
  SaveModulesBody,
} from '@open-lms/contracts';
import {
  findCourse,
  findCourseModules,
  type ReadModule,
  type ReadModules,
  saveDraftModules,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { mayOpenAt } from '../lti/opens-at.js';
import { actorOf } from '../people/answer.js';
import { savedModules, toSentModule } from '../routes/course-modules-save.js';
import { noSuchCourse } from '../routes/course-shapes.js';
import { refusedPlace } from '../routes/package-place.js';
import { type By } from './by.js';
import { REFUSALS } from './refusals.js';

/** The course a change is for, and the revision it was made from. */
export interface Draft {
  courseId: string;
  revision: number;
}

/** Only what stays is named: a lesson without `content` keeps all it has. */
const kept =
  (courseTitle: string) =>
  ({ id, title, items }: ReadModule): SavedModule => ({
    id,
    title: title ?? courseTitle,
    items: items.map((item) => ({ id: item.id, title: item.title, description: item.description })),
  });

/** The modules as a save would send them, for a course that is still as it was read. */
export async function readDraft(
  { db, principal: { organisationId } }: By,
  { courseId, revision }: Draft,
): Promise<SavedModule[]> {
  const course = await findCourse(db, organisationId, courseId);
  const found = course && (await findCourseModules(db, organisationId, courseId));
  if (!found) {
    throw noSuchCourse();
  }
  if (course.published) {
    throw REFUSALS.published();
  }
  if (found.revision !== revision) {
    throw REFUSALS.modulesChanged();
  }
  return found.modules.map(kept(course.title));
}

function checkLimits(modules: readonly SavedModule[]): void {
  if (modules.length > MAX_COURSE_MODULES) {
    throw new ApiError('conflict', `A course holds at most ${MAX_COURSE_MODULES} modules`);
  }
  if (modules.some(({ items }) => items.length > MAX_MODULE_ITEMS)) {
    throw refusedPlace('module_full');
  }
  if (modules.reduce((count, { items }) => count + items.length, 0) > MAX_COURSE_ITEMS) {
    throw refusedPlace('course_full');
  }
}

/**
 * Saves them as the editor of a course does, by the same rules. The read before was only a look:
 * whether the course is a draft and still the same is asked again while it is held.
 */
export async function saveDraft(
  by: By,
  { courseId, revision }: Draft,
  modules: readonly SavedModule[],
): Promise<ReadModules> {
  checkLimits(modules);
  const body = SaveModulesBody.safeParse({ revision, modules });
  if (!body.success) {
    throw REFUSALS.onlyThere();
  }
  const result = await saveDraftModules(by.db, actorOf(by.principal, by.requestId), {
    courseId,
    revision,
    modules: body.data.modules.map(toSentModule),
    mayOpenAt: mayOpenAt(by.lti),
  });
  if (result.status === 'published') {
    throw REFUSALS.published();
  }
  if (result.status === 'modules_changed') {
    throw REFUSALS.modulesChanged();
  }
  return savedModules(result, body.data.modules, by);
}
