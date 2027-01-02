import { eq, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { countedAs, figuresOf, type CourseFigures } from './counted-as.js';
import { dueOfEnrolment, pathDayOfEnrolment } from './due.js';
import { onlyMarked } from './mark-read.js';
import { timeOfAllRounds } from './played.js';
import { isRenewing } from './renewing.js';
import {
  accessOfEnrolment,
  currentAttempt,
  itemCounts,
  visibleTo,
  type Learner,
} from './my-course.js';

const { attempts, courses, enrolments } = schema;

export interface MySummaryRequest extends Learner {
  asOf: Date;
  months: number;
  recent: number;
  /** How many days of 24 hours after `asOf` count as soon. */
  dueSoonDays: number;
}

export interface MySummary {
  courses: CourseFigures;
  /** How many of the completed ones have lessons added since. */
  reopened: number;
  dueSoon: number;
  timeSpentSeconds: number;
  /** Oldest first, ending with the current month or a marked month already ahead of UTC. */
  months: { month: string; completed: number }[];
  lastUnfinishedCourseId?: string;
  recent: RecentlyIn[];
}

interface RecentlyIn {
  courseId: string;
  title: string;
  state: 'in_progress' | 'completed';
  progress: number;
  /** Lessons added since it was completed. Left out when there are none. */
  added?: number;
  lastActivityAt: Date;
}

// One statement, so every figure is of the same moment. The course's own attempt already holds
// the time and progress of its items.
const mine = (db: Database, learner: Learner) =>
  db
    .select({
      courseId: courses.id,
      title: courses.title,
      published: courses.published,
      completedAt: enrolments.completedAt,
      completedDay: enrolments.completedDay,
      onlyMarked,
      itemCounts,
      progress: sql<number | null>`case when ${attempts.number} > 0 then ${attempts.progress} end`,
      timeSpentSeconds: timeOfAllRounds,
      lastActivityAt: attempts.lastActivityAt,
      due: dueOfEnrolment,
      pathDay: pathDayOfEnrolment,
      access: accessOfEnrolment,
      countedAs,
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(attempts, currentAttempt)
    .where(visibleTo(learner));

type Row = Awaited<ReturnType<typeof mine>>[number];

const isDone = ({ completedAt, countedAs: as }: Row): boolean =>
  completedAt !== null && !isRenewing(completedAt, as);

const hasEnded = ({ access }: Row): boolean => access?.ended === true;

/**
 * Lessons to do in a course they had completed. One that cannot be opened has nothing to do, and
 * neither has one that somebody marked as completed: what they did not do in it is not new.
 */
function addedTo(row: Row): number {
  const { published, itemCounts: counts } = row;
  const isOver = row.onlyMarked || hasEnded(row);
  return published && isDone(row) && counts && !isOver ? counts.total - counts.completed : 0;
}

const DAY_MS = 86_400_000;

/** Still to complete, with a date that has not passed at `asOf` and comes within the days asked. */
function isDueSoon(row: Row, { asOf, dueSoonDays }: MySummaryRequest): boolean {
  if (row.completedAt || hasEnded(row)) {
    return false;
  }
  const own = row.due === null ? Infinity : Date.parse(row.due.at);
  const path = row.pathDay === null ? Infinity : Date.parse(row.pathDay);
  const left = Math.min(own, path) - asOf.getTime();
  return left >= 0 && left <= dueSoonDays * DAY_MS;
}

const monthOf = (iso: string): string => iso.slice(0, 'YYYY-MM'.length);

function monthsOf(rows: readonly Row[], { asOf, months }: MySummaryRequest): MySummary['months'] {
  const finished = rows.flatMap(({ completedAt, completedDay }) =>
    completedAt ? [monthOf(completedDay ?? completedAt.toISOString())] : [],
  );
  // A mark for today can already be in the next month east of UTC. Show it immediately.
  const current = monthOf(asOf.toISOString());
  const ahead = rows.some(({ completedDay }) => completedDay && monthOf(completedDay) > current);
  return Array.from({ length: months }, (_unused, index) => {
    const back = months - 1 - index;
    const at = Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth() + (ahead ? 1 : 0) - back);
    const month = monthOf(new Date(at).toISOString());
    return { month, completed: finished.filter((each) => each === month).length };
  });
}

/**
 * Nothing for a course not started, for one only marked as completed by hand, nor for one left
 * unfinished whose access ended: there is nothing to carry on with. One completed without being
 * opened was last seen then.
 */
function recentlyIn(row: Row): RecentlyIn[] {
  const { courseId, title, completedAt } = row;
  const lastActivityAt = row.lastActivityAt ?? (row.onlyMarked ? null : completedAt);
  if (!lastActivityAt || (!completedAt && hasEnded(row))) {
    return [];
  }
  const done = isDone(row);
  const added = addedTo(row);
  return [
    {
      courseId,
      title,
      state: done ? 'completed' : 'in_progress',
      progress: done ? 1 : (row.progress ?? 0),
      ...(added > 0 ? { added } : {}),
      lastActivityAt,
    },
  ];
}

// Courses of the same moment go by id, so the same ones are listed every time.
const latestFirst = (a: RecentlyIn, b: RecentlyIn): number =>
  b.lastActivityAt.getTime() - a.lastActivityAt.getTime() || (a.courseId < b.courseId ? -1 : 1);

/** What a person's own courses add up to: the courses `listMyCourses` lists. */
export async function readMySummary(db: Database, request: MySummaryRequest): Promise<MySummary> {
  const rows = await mine(db, request);
  const visits = rows.flatMap(recentlyIn).sort(latestFirst);
  const lastOpen = visits.find((visit) => visit.state === 'in_progress' || (visit.added ?? 0) > 0);
  return {
    courses: figuresOf(rows),
    reopened: rows.filter((row) => addedTo(row) > 0).length,
    dueSoon: rows.filter((row) => isDueSoon(row, request)).length,
    timeSpentSeconds: rows.reduce((sum, row) => sum + row.timeSpentSeconds, 0),
    months: monthsOf(rows, request),
    ...(lastOpen ? { lastUnfinishedCourseId: lastOpen.courseId } : {}),
    recent: visits.slice(0, request.recent),
  };
}
