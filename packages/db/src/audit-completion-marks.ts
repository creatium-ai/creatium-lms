import { id } from './audit-roles.js';

/** `reason` is what the person who marked wrote: the only free text of a change that is kept. */
type MarkedComplete = { courseId: string; day: string; reason: string };
type MarkRemoved = { courseId: string };
/** `lesson` is what the lesson was called at that moment: `itemId` alone says nothing once it is gone. */
type LessonMarkRemoved = { courseId: string; itemId: string; lesson: string };
type LessonMarked = LessonMarkRemoved & { reason: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON = 200;
const MAX_LESSON = 200;
const isShort = (reason: string) => reason !== '' && reason.length <= MAX_REASON;

function markedComplete({ courseId, day, reason }: MarkedComplete): MarkedComplete {
  if (!DAY.test(day) || !isShort(reason)) {
    throw new Error('audit: a mark is recorded with its day and a short reason');
  }
  return { courseId: id(courseId), day, reason };
}

const markRemoved = ({ courseId }: MarkRemoved): MarkRemoved => ({ courseId: id(courseId) });

function lessonMarkRemoved(given: LessonMarkRemoved): LessonMarkRemoved {
  const { courseId, itemId, lesson } = given;
  if (typeof lesson !== 'string' || lesson === '') {
    throw new Error('audit: a mark of a lesson is recorded with the name of the lesson');
  }
  return {
    ...{ courseId: id(courseId), itemId: id(itemId) },
    lesson: [...lesson].slice(0, MAX_LESSON).join(''),
  };
}

function lessonMarked({ reason, ...lesson }: LessonMarked): LessonMarked {
  if (!isShort(reason)) {
    throw new Error('audit: a marked lesson is recorded with a short reason');
  }
  return { ...lessonMarkRemoved(lesson), reason };
}

/** What becomes of a completion after it, or of one lesson by hand, on the record of the person. */
export interface CompletionAudit {
  'enrolment.marked_complete': MarkedComplete;
  'enrolment.mark_removed': MarkRemoved;
  'enrolment.lesson_marked': LessonMarked;
  'enrolment.lesson_mark_removed': LessonMarkRemoved;
  /** They began the course again, to renew their certificate. */
  'enrolment.renewed': MarkRemoved;
  /** A trainer corrected their score. What it was and why stays with the score. */
  'enrolment.grade_corrected': MarkRemoved;
}

export const COMPLETION_DETAILS = {
  'enrolment.marked_complete': markedComplete,
  'enrolment.mark_removed': markRemoved,
  'enrolment.lesson_marked': lessonMarked,
  'enrolment.lesson_mark_removed': lessonMarkRemoved,
  'enrolment.renewed': markRemoved,
  'enrolment.grade_corrected': markRemoved,
};

const ON_PERSON = 'person';
export const COMPLETION_TARGETS = {
  'enrolment.marked_complete': ON_PERSON,
  'enrolment.mark_removed': ON_PERSON,
  'enrolment.lesson_marked': ON_PERSON,
  'enrolment.lesson_mark_removed': ON_PERSON,
  'enrolment.renewed': ON_PERSON,
  'enrolment.grade_corrected': ON_PERSON,
} as const;
