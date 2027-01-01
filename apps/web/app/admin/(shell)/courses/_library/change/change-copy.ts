import type { Failure } from '../../_actions/outcome';
import { failureText } from '../../_copy/reasons';
import { FILE_COPY } from '../../_lesson-file/file-copy';
import type { Clash } from './keep-typed';

export const CHANGE_COPY = {
  edit: 'Edit',
  open: FILE_COPY.open,
  replace: FILE_COPY.replace,
  archive: 'Archive',
  restore: 'Restore',
  save: 'Save',
  saving: 'Saving…',
  editNote: 'Courses that already have it keep their copy.',
  replaceNote: 'It keeps its name. Courses that already have it keep the file they have.',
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
export const restoringText = (title: string): string => `Restoring ${title}…`;

/** The API refuses a change (409) only when the item changed after it was opened. */
const CHANGED_ELSEWHERE = 'This item was changed since you opened it, so nothing was saved.';
const NOT_READ = 'Save again in a moment: what you typed stays here.';
const AROUND = 'Their changes are now in the form, and yours are kept.';

const consentNotice = (clashes: readonly Clash[]): string =>
  clashes.some((clash) => 'consentReset' in clash)
    ? ' Microphone and camera access was turned off because the site changed.'
    : '';

const differsFrom = (clashes: readonly Clash[], whose: 'theirs' | 'now'): string =>
  clashes
    .flatMap((clash) => ('label' in clash ? [`${clash.label} (${whose}: ${clash.theirs})`] : []))
    .join(', ');

const bothChanged = (clashes: readonly Clash[]): string => {
  const differs = differsFrom(clashes, 'theirs');
  return differs ? ` You both changed ${differs}.` : '';
};

/** With `clashes`, the form has the item as it now is: null when that could not be read. */
const changedElsewhere = (clashes: readonly Clash[] | null): string =>
  clashes === null
    ? `${CHANGED_ELSEWHERE} ${NOT_READ}`
    : `${CHANGED_ELSEWHERE} ${AROUND}${bothChanged(clashes)}${consentNotice(clashes)} Look it over and save again.`;

/** Said of an item that an earlier try had added, before anything is saved over it. */
export const notAsAdded = (clashes: readonly Clash[]): string => {
  const differs = differsFrom(clashes, 'now');
  return [
    'This item was added before and is not as in your form, so nothing was saved.',
    `The form shows what is there now, with what you typed.${consentNotice(clashes)}`,
    ...(differs ? [`Not as in your form: ${differs}.`] : []),
    'Look it over and save again.',
  ].join(' ');
};

export const notChanged = (failure: Failure, clashes: readonly Clash[] | null = null): string =>
  failure.kind === 'gone'
    ? 'This item is no longer in the library. Reload the page to see what is.'
    : failureText(failure, changedElsewhere(clashes));

/** Archiving always works, and restoring is refused (409) only for a tool that is gone. */
export const notArchived = (failure: Failure): string =>
  failure.kind === 'conflict'
    ? 'This item was not restored, because its tool was removed.'
    : notChanged(failure);
