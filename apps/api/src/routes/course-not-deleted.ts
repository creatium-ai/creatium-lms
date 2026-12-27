import { type CourseDeleteResult } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchCourse } from './course-shapes.js';

/** Why a course was not deleted. */
export function notDeleted(result: Exclude<CourseDeleteResult, 'deleted'>): ApiError {
  if (result === 'not_found') {
    return noSuchCourse();
  }
  return result === 'has_enrolments'
    ? new ApiError('conflict', 'People are enrolled in this course. Unpublish it instead.')
    : new ApiError('conflict', 'This course was published meanwhile, so it was not deleted', [
        { path: 'wasPublished', message: 'The course is published now' },
      ]);
}
