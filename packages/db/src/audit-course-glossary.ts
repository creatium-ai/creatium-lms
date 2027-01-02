/** By its word alone: a deleted one can be found by nothing else. Never what it means. */
type Named = { title: string };
function named({ title }: Named): Named {
  if (typeof title !== 'string' || title === '' || title.length > 80) {
    throw new Error('audit: a term of a glossary is recorded by its word only');
  }
  return { title };
}
// What an author turned away can be anything, so the log does not keep its words.
const none = (): Record<string, never> => ({});

export interface TermAudit {
  'course.term_added': Named;
  'course.term_changed': Named;
  'course.term_deleted': Named;
  'course.term_declined': Record<string, never>;
}

export const TERM_DETAILS = {
  'course.term_added': named,
  'course.term_changed': named,
  'course.term_deleted': named,
  'course.term_declined': none,
};

export const TERM_TARGETS = {
  'course.term_added': 'course',
  'course.term_changed': 'course',
  'course.term_deleted': 'course',
  'course.term_declined': 'course',
} as const;
