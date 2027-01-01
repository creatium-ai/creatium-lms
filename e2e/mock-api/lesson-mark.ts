// One lesson marked as completed by hand, as the real API does it: never over what the person did.
import { randomUUID } from 'node:crypto';
import type { LessonHistory, LessonMark } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';

type Lesson = LessonHistory['items'][number];

const MARKED_BY = 'Priya Shah';
/** By the enrollment, and then by the lesson. */
const marks = new WeakMap<Enrolled, Map<string, LessonMark>>();

export const markedLesson = (row: Enrolled, itemId: string): LessonMark | null =>
  marks.get(row)?.get(itemId) ?? null;

const isDone = ({ mark, attempt }: Lesson): boolean => Boolean(mark ?? attempt?.completedAt);

const standing = (row: Enrolled, completed: boolean): Answer => ({
  status: 200,
  body: { completed, courseCompletedAt: row.completedAt },
});

/** `lessons` is every lesson of the course as it stands before the change. */
export function markLesson(
  row: Enrolled,
  lessons: readonly Lesson[],
  itemId: string | undefined,
  reason: string,
): Answer {
  const lesson = lessons.find(({ id }) => id === itemId);
  if (!lesson) {
    return failure('not_found');
  }
  if (isDone(lesson)) {
    return lesson.mark?.reason === reason ? standing(row, true) : failure('conflict');
  }
  const markedAt = new Date().toISOString();
  const mine = marks.get(row) ?? new Map<string, LessonMark>();
  mine.set(lesson.id, { id: randomUUID(), byName: MARKED_BY, reason, markedAt });
  marks.set(row, mine);
  if (lessons.every((one) => one.id === lesson.id || isDone(one))) {
    row.completedAt ??= markedAt;
  }
  return standing(row, true);
}

/** A course that was completed stays completed. */
export function unmarkLesson(row: Enrolled, itemId: string | undefined, markId: string): Answer {
  const mine = marks.get(row);
  const mark = itemId === undefined ? undefined : mine?.get(itemId);
  if (mark && mark.id !== markId) {
    return failure('conflict');
  }
  if (itemId !== undefined) {
    mine?.delete(itemId);
  }
  return standing(row, false);
}
