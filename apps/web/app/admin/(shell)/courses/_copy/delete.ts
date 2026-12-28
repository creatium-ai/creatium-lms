import { DELETED_COURSE_DAYS } from '@open-lms/contracts';

const KEPT =
  'This course cannot be deleted, because people are or were enrolled in it and what they did is kept.';

export const DELETE_COPY = {
  action: 'Delete course',
  title: (course: string): string => `Delete ${course}?`,
  body: `You can restore it for ${DELETED_COURSE_DAYS} days, as a draft with its modules and lessons. Its assignments and places in learning paths do not come back.`,
  /** Refused by the API. What helps instead depends on whether learners can open it now. */
  keptPublished: `${KEPT} Unpublish it instead, so that learners can no longer open it.`,
  keptDraft: `${KEPT} Learners cannot open it while it is a draft.`,
  /** It was a draft on the page, and learners may have it by now. */
  published:
    'Someone else published this course in the meantime, so it was not deleted. Look again before you delete it.',
  done: `The course was deleted. You can restore it for ${DELETED_COURSE_DAYS} days.`,
  /** The page of the course, in the moment before the list is there. */
  gone: 'This course was deleted',
} as const;
