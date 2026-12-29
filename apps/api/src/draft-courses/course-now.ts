import {
  type CourseRow,
  findCourse,
  findCourseModules,
  type ReadModule,
  type ReadModules,
} from '@open-lms/db';
import { type SavedModule } from '@open-lms/contracts';
import { noSuchCourse } from '../routes/course-shapes.js';
import { type By } from './by.js';

/** A course as it is kept, with its modules. */
export interface CourseNow {
  course: CourseRow;
  outline: ReadModules;
}

export async function readCourseNow(
  { db, principal: { organisationId } }: Pick<By, 'db' | 'principal'>,
  courseId: string,
): Promise<CourseNow> {
  const course = await findCourse(db, organisationId, courseId);
  const outline = course && (await findCourseModules(db, organisationId, courseId));
  if (!outline) {
    throw noSuchCourse();
  }
  return { course, outline };
}

/** Only what stays is named: a lesson without `content` keeps all it has. */
const kept =
  (courseTitle: string) =>
  ({ id, title, items }: ReadModule): SavedModule => ({
    id,
    title: title ?? courseTitle,
    items: items.map((item) => ({ id: item.id, title: item.title, description: item.description })),
  });

/** The modules as a save would send them. */
export const modulesOf = ({ course, outline }: CourseNow): SavedModule[] =>
  outline.modules.map(kept(course.title));
