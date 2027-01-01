import { type SaveRefusal } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { publishedMeanwhile } from './course-refused.js';
import { noSuchCourse } from './course-shapes.js';

const conflict = (message: string, path?: string) => () =>
  new ApiError('conflict', message, path ? [{ path, message }] : undefined);

/** For a published course, or one to publish. */
export const nothingShown = conflict(
  'Learners cannot see any lesson of this course. Show at least one.',
  'hidden',
);

export const REFUSALS: Record<SaveRefusal, () => ApiError> = {
  not_found: noSuchCourse,
  published_meanwhile: publishedMeanwhile,
  modules_changed: () =>
    new ApiError('modules_changed', 'Someone else changed this course, so nothing was saved'),
  started: conflict('People have started this course, so it cannot be divided into modules'),
  not_an_item: conflict('What this course plays cannot be part of a course with modules yet'),
  unknown: () => new ApiError('not_found', 'A module or an item is not in this course'),
  kind_in_use: conflict('People have started this item, so its kind cannot change'),
  poll_answered: conflict(
    'People answered this poll, so its answers and whether names are shown stay as they are',
    'poll',
  ),
  reviews_begun: conflict(
    'Learners already review each other for this assignment, so how they do that stays as it is',
    'peerReview',
  ),
  no_such_skill: conflict('There is no such skill', 'skillIds'),
  no_such_question: conflict(
    'Choose questions of this company, or a category that has at least one',
    'questionIds',
  ),
  no_such_group_set: conflict('This course has no such set of groups any more', 'group_set'),
  no_such_page: () => new ApiError('not_found', 'There is no such page'),
  no_package: conflict('This item has no package, so upload one first'),
  ordered_package_already_in_course: conflict(
    'This course already uses this ordered SCORM lesson or has a removed copy.',
    'ordered_package_already_in_course',
  ),
  required_lesson: conflict('Keep at least one required lesson in the course.', 'modules'),
  shown_lesson: nothingShown,
  waits_in_circle: conflict(
    'Some lessons or modules wait for each other, so nobody could open them. Change what one of them waits for.',
    'opens',
  ),
  people_hidden: conflict(
    'This opens for some people by a group or a field that you cannot see, so you cannot change it.',
    'opensFor',
  ),
  no_such_people: conflict(
    'Choose a group, or a list or text field, that is there and that you can see.',
    'opensFor',
  ),
  not_launchable: conflict('A published course needs an item, and every video needs its length'),
};
