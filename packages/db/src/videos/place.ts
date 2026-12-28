import { type Transaction } from '../audit.js';
import {
  itemToChange,
  type PackageTarget,
  type PlaceRefusal,
} from '../courses/modules/packages.js';
import { roomIn } from '../courses/modules/room.js';
import { isCourseStarted } from '../courses/started.js';
import { type courses, type videos } from '../schema.js';
import { changesKind } from './started.js';

/**
 * `kind_in_use`: a course or item of another kind that people have started cannot turn into a
 * video. `has_modules`: a course made of modules plays nothing itself. The rest of a place is
 * refused as it is for a package.
 */
export type UploadPlaceRefusal =
  | 'kind_in_use'
  | 'has_modules'
  | Extract<PlaceRefusal, 'no_place' | 'not_divided' | 'module_full' | 'course_full'>;

/** Where an upload was sent. Without either it is the course's own. */
export function targetOf({
  moduleId,
  itemId,
}: Pick<typeof videos.$inferSelect, 'moduleId' | 'itemId'>): PackageTarget | undefined {
  if (moduleId !== null) {
    return { moduleId };
  }
  return itemId === null ? undefined : { itemId };
}

type Destination = Pick<typeof courses.$inferSelect, 'id' | 'kind' | 'hasModules'>;

/** A course without modules is read as one item with the course's own id. */
export const isForCourse = (
  { id, hasModules }: Destination,
  target: PackageTarget | undefined,
): boolean => !target || (!hasModules && 'itemId' in target && target.itemId === id);

/** Why the upload has nowhere to go, or nothing. The caller holds the course. */
export async function refusalOfPlace(
  tx: Transaction,
  course: Destination,
  target: PackageTarget | undefined,
): Promise<UploadPlaceRefusal | undefined> {
  if (!target || isForCourse(course, target)) {
    if (course.hasModules) {
      return 'has_modules';
    }
    const isFixed = changesKind(course.kind) && (await isCourseStarted(tx, course.id));
    return isFixed ? 'kind_in_use' : undefined;
  }
  if (!course.hasModules) {
    return 'moduleId' in target ? 'not_divided' : 'no_place';
  }
  const place = await ('moduleId' in target
    ? roomIn(tx, course.id, target.moduleId)
    : itemToChange(tx, course.id, target.itemId, 'video'));
  return typeof place === 'string' ? place : undefined;
}
