import { and, count, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { openTo } from '../courses/active-course.js';
import { isOpen } from '../courses/items/opening.js';
import { isShown, THE_ITEM } from '../courses/items/shown.js';
import { type Learner } from '../courses/my-course.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courseItems, courses, enrolments, learnerNotes, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { ownedBy } from './read.js';

/** For one person. The contracts say the same number. */
export const MAX_LEARNER_NOTES = 500;

export interface NoteWords {
  text: string;
  atSeconds: number | null;
}

export interface NewLearnerNote extends NoteWords {
  id: string;
  courseId: string;
  itemId?: string;
}

/** `changed`: the note was changed or deleted after the version the person saw. */
export type NoteRefusal = 'not_found' | 'changed' | 'full';
type Refused = NoteRefusal | null;

// Nothing in this file writes an audit record: the record would say that somebody took notes.

const isMine = (learner: Learner, noteId: string) =>
  and(ownedBy(learner), eq(learnerNotes.id, noteId));

/** The lesson a new note is about, when the person can open it now. Undefined when they cannot. */
async function placeOf(
  tx: Transaction,
  learner: Learner,
  { courseId, itemId }: NewLearnerNote,
): Promise<{ courseId: string; itemId: string | null } | undefined> {
  const [found] = await tx
    .select({ itemId: courseItems.id, isDivided: courses.hasModules, kind: courses.kind })
    .from(enrolments)
    .innerJoin(courses, and(eq(courses.id, enrolments.courseId), notDeleted))
    .leftJoin(
      courseItems,
      and(
        eq(courseItems.courseId, courses.id),
        // What a course held before it was divided is a lesson under the course's own id.
        eq(courseItems.id, itemId ?? courseId),
        isShown(THE_ITEM),
        isOpen(THE_ITEM, sql`${enrolments}`),
      ),
    )
    .where(and(openTo(learner), eq(courses.id, courseId)));
  if (!found) {
    return undefined;
  }
  const isThere = found.isDivided
    ? found.itemId !== null
    : itemId === undefined && found.kind !== null;
  return isThere ? { courseId, itemId: found.itemId } : undefined;
}

/** Null once the note is kept, also when it was kept before. */
export const createLearnerNote = (
  db: Database,
  learner: Learner,
  note: NewLearnerNote,
): Promise<Refused> =>
  db.transaction(async (tx) => {
    const { organisationId, userId } = learner;
    // One at a time for each person, or two tabs could go over the limit together.
    await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.organisationId, organisationId)))
      .for('no key update');
    const [known] = await tx
      .select({ id: learnerNotes.id })
      .from(learnerNotes)
      .where(isMine(learner, note.id));
    if (known) {
      return null;
    }
    const place = await placeOf(tx, learner, note);
    if (!place) {
      return 'not_found';
    }
    const [{ total }] = await tx
      .select({ total: count() })
      .from(learnerNotes)
      .where(ownedBy(learner));
    if (total >= MAX_LEARNER_NOTES) {
      return 'full';
    }
    const { id, text, atSeconds } = note;
    const kept = await tx
      .insert(learnerNotes)
      .values({ id, organisationId, userId, ...place, text, atSeconds })
      .onConflictDoNothing({ target: learnerNotes.id })
      .returning({ id: learnerNotes.id });
    // Somebody else has this id. Nothing is said about it.
    return kept.length > 0 ? null : 'not_found';
  });

/** Works for a course that is closed too: the words are theirs. */
export async function changeLearnerNote(
  db: Database,
  learner: Learner,
  { id, version, text, atSeconds }: NoteWords & { id: string; version: number },
): Promise<Refused> {
  const mine = isMine(learner, id);
  const changed = await db
    .update(learnerNotes)
    .set({ text, atSeconds, version: sql`${learnerNotes.version} + 1`, updatedAt: sql`now()` })
    .where(and(mine, eq(learnerNotes.version, version)))
    .returning({ id: learnerNotes.id });
  if (changed.length > 0) {
    return null;
  }
  const [now] = await db
    .select({ text: learnerNotes.text, atSeconds: learnerNotes.atSeconds })
    .from(learnerNotes)
    .where(mine);
  if (!now) {
    return 'not_found';
  }
  // The answer to the same change got lost, and it was sent again.
  return now.text === text && now.atSeconds === atSeconds ? null : 'changed';
}

/** Deletes the note as the person saw it, and not one with words they never saw. */
export async function deleteLearnerNote(
  db: Database,
  learner: Learner,
  { id, version }: { id: string; version: number },
): Promise<Refused> {
  const mine = isMine(learner, id);
  const gone = await db
    .delete(learnerNotes)
    .where(and(mine, eq(learnerNotes.version, version)))
    .returning({ id: learnerNotes.id });
  if (gone.length > 0) {
    return null;
  }
  const [left] = await db.select({ id: learnerNotes.id }).from(learnerNotes).where(mine);
  return left ? 'changed' : 'not_found';
}
