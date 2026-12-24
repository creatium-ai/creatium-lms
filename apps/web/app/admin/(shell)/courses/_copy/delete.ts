const KEPT =
  'This course cannot be deleted, because people are or were enrolled in it and what they did is kept.';

export const DELETE_COPY = {
  action: 'Delete course',
  title: (course: string): string => `Delete ${course}?`,
  body: 'Its modules and lessons go with it, and it cannot be brought back. Only a course that nobody was ever enrolled in can be deleted.',
  /** Refused by the API. What helps instead depends on whether learners can open it now. */
  keptPublished: `${KEPT} Unpublish it instead, so that learners can no longer open it.`,
  keptDraft: `${KEPT} Learners cannot open it while it is a draft.`,
  done: 'The course was deleted.',
  /** The page of the course, in the moment before the list is there. */
  gone: 'This course was deleted',
} as const;
