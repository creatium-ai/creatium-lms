import { and, eq, isNull } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { dueOfEnrolment, pathDayOfEnrolment, toDue, type DueJson } from './due.js';
import { type Learner, type MyCourse, visibleTo } from './my-course.js';

const { courses, enrolments } = schema;

/** A course the person still has to do, with the days its own page shows. */
export type DueCourse = Pick<MyCourse, 'dueAt' | 'pathDueAt'> & { id: string; title: string };

/** The person's unfinished courses, to join to what says that they may be read. */
export const unfinishedCourses = (db: Database, learner: Learner) =>
  db
    .select({
      id: courses.id,
      title: courses.title,
      due: dueOfEnrolment.as('due'),
      pathDay: pathDayOfEnrolment.as('path_day'),
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(and(visibleTo(learner), isNull(enrolments.completedAt)))
    .as('unfinished');

interface UnfinishedCourse {
  id: string;
  title: string;
  due: DueJson;
  pathDay: string | null;
}

/** Those of them that have a due date, passed or not. */
export const withDueDate = (rows: readonly UnfinishedCourse[]): DueCourse[] =>
  rows
    .filter(({ due, pathDay }) => due !== null || pathDay !== null)
    .map(({ id, title, due, pathDay }) => ({
      id,
      title,
      dueAt: toDue(due).dueAt,
      ...(pathDay === null ? {} : { pathDueAt: new Date(pathDay) }),
    }));
