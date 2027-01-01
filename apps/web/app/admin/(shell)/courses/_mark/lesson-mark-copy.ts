import { UNSURE_MESSAGE } from '../../../_ui/state-copy';
import type { LessonMarkResult } from '../_actions/lesson-mark';
import { failureText } from '../_copy/reasons';

export const LESSON_MARK_COPY = {
  mark: 'Mark as complete',
  undo: 'Undo',
  undoing: 'Undoing',
  undoBody:
    'This takes back only the completion by hand. If they finished the lesson themselves, it stays complete.',
  earlier: 'This is from before they renewed their certificate.',
  courseStays: 'The course is already complete and stays complete.',
} as const;

export const undoLesson = (title: string): string => `Undo the completion of “${title}”?`;

export const markedBy = (name: string | null, date: string): string =>
  name === null ? `Marked complete by hand, ${date}` : `Marked complete by ${name}, ${date}`;

export const lessonMarked = (title: string): string => `“${title}” is marked as complete.`;

/** `completed`: they had finished it themselves. */
export const lessonUndone = (title: string, completed: boolean): string =>
  completed
    ? `The completion by hand is undone. They finished “${title}” themselves, so it stays complete.`
    : `The completion of “${title}” is undone.`;

const MEANWHILE =
  'This lesson was changed after you opened it. Nothing was saved. Look at it again.';

export function lessonFailed(failure: Exclude<LessonMarkResult, { kind: 'done' }>): string {
  switch (failure.kind) {
    case 'gone':
      return 'They no longer have this course, or the lesson is no longer in it. Reload the page.';
    case 'unreachable':
      return UNSURE_MESSAGE;
    default:
      return failureText(failure, MEANWHILE);
  }
}
