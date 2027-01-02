import { CourseGroupsRefused, type WhyGroupsRefused } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { NO_SUCH_GROUP } from '../groups/answer.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { noSuchCourse } from './course-shapes.js';

const conflict = (message: string, path: string) => (): ApiError =>
  new ApiError('conflict', message, [{ path, message }]);

// The path tells the page which of these it is.
const WHY: Readonly<Record<WhyGroupsRefused, () => ApiError>> = {
  no_course: noSuchCourse,
  no_group: () => new ApiError('not_found', NO_SUCH_GROUP),
  no_set: () => new ApiError('not_found', 'There is no such set of groups'),
  name_taken: conflict('This course already has one with this name', 'name_taken'),
  too_many: conflict('A course can have up to 100 groups, and as many sets', 'too_many'),
  people_gone: conflict('Somebody is not in this course any more', 'people_gone'),
  people_moved: () => changedMeanwhile('who is in this group', ['people']),
  name_changed: () => changedMeanwhile('this name', ['name']),
  groups_changed: () => changedMeanwhile('this set', ['groupIds']),
  set_used: conflict('A lesson of this course is for this set of groups', 'set_used'),
  too_many_people: conflict('Split up to 500 people at once', 'too_many_people'),
  too_few_people: conflict('There are fewer people than groups', 'too_few_people'),
};

/** What came of a change, or why the groups of a course were left as they are. */
export async function orRefused<T>(change: Promise<T>): Promise<T> {
  try {
    return await change;
  } catch (error) {
    throw error instanceof CourseGroupsRefused ? WHY[error.why]() : error;
  }
}
