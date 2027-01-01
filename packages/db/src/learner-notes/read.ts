import { and, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { isShown, THE_ITEM } from '../courses/items/shown.js';
import { visibleTo, type Learner } from '../courses/my-course.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courseItems, courseModules, courses, enrolments, learnerNotes } from '../schema.js';
import { type Database } from '../sign-in.js';

/** One note, as its owner may see it. */
export interface LearnerNoteRow {
  id: string;
  text: string;
  atSeconds: number | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  /** Null for a course they do not see any more: its title can have changed since. */
  course: { id: string; title: string; isOpen: boolean } | null;
  /** Null for a lesson they do not see. Without an id it is the course, which has no lessons. */
  lesson: { id: string | null; title: string } | null;
}

/** Without `itemId` it is a course that was never divided into lessons. */
export interface NotesOf {
  courseId: string;
  itemId?: string;
}

/** The only way to a note: whose it is, in which company. */
export const ownedBy = ({ organisationId, userId }: Learner) =>
  and(eq(learnerNotes.organisationId, organisationId), eq(learnerNotes.userId, userId));

// Once a course is divided, what it held is a lesson under the course's own id.
const inPlace = ({ courseId, itemId }: NotesOf) =>
  and(
    eq(learnerNotes.courseId, courseId),
    itemId === undefined
      ? or(isNull(learnerNotes.itemId), eq(learnerNotes.itemId, courseId))
      : eq(learnerNotes.itemId, itemId),
  );

const COLUMNS = {
  id: learnerNotes.id,
  text: learnerNotes.text,
  atSeconds: learnerNotes.atSeconds,
  version: learnerNotes.version,
  createdAt: learnerNotes.createdAt,
  updatedAt: learnerNotes.updatedAt,
  itemId: learnerNotes.itemId,
  course: { id: courses.id, title: courses.title },
  isOpen: sql<boolean>`${courses.published} and ${stillOpen(sql`${enrolments}`)}`,
  isOneLesson: sql<boolean>`not ${courses.hasModules}`,
  item: { id: courseItems.id, title: courseItems.title },
};

async function readNotes(db: Database, learner: Learner, which?: SQL): Promise<LearnerNoteRow[]> {
  const rows = await db
    .select(COLUMNS)
    .from(learnerNotes)
    .leftJoin(
      enrolments,
      and(
        eq(enrolments.userId, learnerNotes.userId),
        eq(enrolments.courseId, learnerNotes.courseId),
      ),
    )
    .leftJoin(courses, and(eq(courses.id, learnerNotes.courseId), notDeleted, visibleTo(learner)))
    .leftJoin(
      courseItems,
      and(
        eq(courseItems.id, learnerNotes.itemId),
        eq(courseItems.courseId, courses.id),
        isShown(THE_ITEM),
      ),
    )
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .where(and(ownedBy(learner), which))
    .orderBy(
      sql`${courses.title} nulls last`,
      courses.id,
      sql`${courseModules.position} nulls last`,
      sql`${courseItems.position} nulls last`,
      sql`${learnerNotes.atSeconds} nulls last`,
      learnerNotes.createdAt,
      learnerNotes.id,
    );
  return rows.map(({ itemId, course, isOpen, isOneLesson, item, ...note }) => {
    const whole =
      course && isOneLesson && itemId === null ? { id: null, title: course.title } : null;
    return { ...note, course: course && { ...course, isOpen }, lesson: item ?? whole };
  });
}

/** All the person's notes, or those of one lesson, in the order of their courses. */
export const listLearnerNotes = (
  db: Database,
  learner: Learner,
  place?: NotesOf,
): Promise<LearnerNoteRow[]> => readNotes(db, learner, place && inPlace(place));

/** Null for a note that is somebody else's too. */
export async function findLearnerNote(
  db: Database,
  learner: Learner,
  noteId: string,
): Promise<LearnerNoteRow | null> {
  const [note] = await readNotes(db, learner, eq(learnerNotes.id, noteId));
  return note ?? null;
}
