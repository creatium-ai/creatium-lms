import { id } from './audit-roles.js';

/** `reason` is what the person who marked wrote: the only free text of a change that is kept. */
export type MarkedComplete = { courseId: string; day: string; reason: string };
export type MarkRemoved = { courseId: string };
/** `lesson` is what the lesson was called at that moment: `itemId` alone says nothing once it is gone. */
export type LessonMarkRemoved = { courseId: string; itemId: string; lesson: string };
export type LessonMarked = LessonMarkRemoved & { reason: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON = 200;
const MAX_LESSON = 200;
const isShort = (reason: string) => reason !== '' && reason.length <= MAX_REASON;

export function markedComplete({ courseId, day, reason }: MarkedComplete): MarkedComplete {
  if (!DAY.test(day) || !isShort(reason)) {
    throw new Error('audit: a mark is recorded with its day and a short reason');
  }
  return { courseId: id(courseId), day, reason };
}

export const markRemoved = ({ courseId }: MarkRemoved): MarkRemoved => ({ courseId: id(courseId) });

export function lessonMarkRemoved(given: LessonMarkRemoved): LessonMarkRemoved {
  const { courseId, itemId, lesson } = given;
  if (typeof lesson !== 'string' || lesson === '') {
    throw new Error('audit: a mark of a lesson is recorded with the name of the lesson');
  }
  return {
    ...{ courseId: id(courseId), itemId: id(itemId) },
    lesson: [...lesson].slice(0, MAX_LESSON).join(''),
  };
}

export function lessonMarked({ reason, ...lesson }: LessonMarked): LessonMarked {
  if (!isShort(reason)) {
    throw new Error('audit: a marked lesson is recorded with a short reason');
  }
  return { ...lessonMarkRemoved(lesson), reason };
}

/** What is recorded of a course, or of one lesson, marked as completed by hand. */
export interface MarkAudit {
  'enrolment.marked_complete': MarkedComplete;
  'enrolment.mark_removed': MarkRemoved;
  'enrolment.lesson_marked': LessonMarked;
  'enrolment.lesson_mark_removed': LessonMarkRemoved;
}

export const MARK_DETAILS = {
  'enrolment.marked_complete': markedComplete,
  'enrolment.mark_removed': markRemoved,
  'enrolment.lesson_marked': lessonMarked,
  'enrolment.lesson_mark_removed': lessonMarkRemoved,
} as const;

export const MARK_TARGETS = {
  'enrolment.marked_complete': 'person',
  'enrolment.mark_removed': 'person',
  'enrolment.lesson_marked': 'person',
  'enrolment.lesson_mark_removed': 'person',
} as const;
