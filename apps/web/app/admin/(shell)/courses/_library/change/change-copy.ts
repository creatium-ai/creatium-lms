import type { Failure } from '../../_actions/outcome';
import { failureText } from '../../_copy/reasons';

export const CHANGE_COPY = {
  edit: 'Edit',
  archive: 'Archive',
  restore: 'Restore',
  save: 'Save',
  saving: 'Saving…',
  editNote: 'Courses that already have it keep their copy.',
  archiveNote:
    'Courses that already have it keep their copy. You cannot add it to another course until you restore it.',
} as const;

export const actionsFor = (title: string): string => `Actions for ${title}`;
export const editTitle = (title: string): string => `Edit ${title}`;
export const archiveTitle = (title: string): string => `Archive ${title}?`;

export const savedText = (title: string): string => `${title} is saved.`;
export const archivedText = (title: string): string =>
  `${title} is archived. You can restore it from the archived items.`;
export const restoredText = (title: string): string => `${title} is back in the library.`;

/** The API refuses a change (409) only when the item changed after it was opened. */
const CHANGED_ELSEWHERE =
  'This item was changed since you opened it, so nothing was saved. Close this and open it again.';

export const notChanged = (failure: Failure): string =>
  failure.kind === 'gone'
    ? 'This item is no longer in the library. Reload the page to see what is.'
    : failureText(failure, CHANGED_ELSEWHERE);
