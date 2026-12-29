import { type SaveRefusal } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchCourse } from './course-shapes.js';

const conflict = (message: string, path?: string) => () =>
  new ApiError('conflict', message, path ? [{ path, message }] : undefined);

const publishedMeanwhile = () =>
  new ApiError('conflict', 'This course was published meanwhile, so nothing was saved', [
    { path: 'wasPublished', message: 'Learners get what is saved now. Send true to save it' },
  ]);

export const REFUSALS: Record<SaveRefusal, () => ApiError> = {
  not_found: noSuchCourse,
  published_meanwhile: publishedMeanwhile,
  modules_changed: () =>
    new ApiError('modules_changed', 'Someone else changed this course, so nothing was saved'),
  started: conflict('People have started this course, so it cannot be divided into modules'),
  not_an_item: conflict('What this course plays cannot be part of a course with modules yet'),
  unknown: () => new ApiError('not_found', 'A module or an item is not in this course'),
  kind_in_use: conflict('People have started this item, so its kind cannot change'),
  no_such_skill: conflict('There is no such skill', 'skillIds'),
  no_such_page: () => new ApiError('not_found', 'There is no such page'),
  no_package: conflict('This item has no package, so upload one first'),
  not_launchable: conflict('A published course needs an item, and every video needs its length'),
};
