// The rule of the real API for what is sent from a page that showed a draft.
import type { Course } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

export const publishedMeanwhile = (): Answer =>
  failure('conflict', [{ path: 'wasPublished', message: 'mock: published meanwhile' }]);

const FIELDS = [
  'title',
  'description',
  'objectives',
  'category',
  'content',
  'thumbnailUrl',
  'coverPhoto',
  'inOrder',
  'outlineLayout',
] as const;
const isSame = (one: Course, other: Course): boolean =>
  FIELDS.every((field) => JSON.stringify(one[field]) === JSON.stringify(other[field]));

/** Whether a change goes live that its page took for a draft's. One that changes nothing may. */
export const goesLiveUnseen = (course: Course, next: Course, wasPublished: unknown): boolean =>
  wasPublished === false && course.published && !isSame(course, next);
