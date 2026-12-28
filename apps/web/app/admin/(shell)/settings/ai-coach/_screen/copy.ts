import { CHANGED_MESSAGE, CLOSED_MESSAGE, DEACTIVATED_MESSAGE } from '../../../../_ui/state-copy';
import type { ChangeFailure } from '../../../brand/_screen/change';
import { COPY as BRAND_COPY } from '../../../brand/_screen/copy';

export const COPY = {
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved. Learners see it from the next page they open.',
  show: 'Show the coach to learners',
  name: 'Name',
  link: 'Link',
  linkHint: 'Where your coach opens. It starts with https://',
  linkFromInstall: 'Empty uses the link this LMS was set up with.',
  badLink: 'Give a full address that starts with https://, with no name or password in it.',
  tryIt: 'Try it',
  remembers: 'Coaches and roleplays remember earlier sessions',
  remembersHint:
    'On by default for sites enabled by your server. Coaches and roleplays can see the last five lessons with summaries and scores, completed courses and dates, and practice history. Learners can turn memory off or delete notes. Admins cannot see notes.',
  picture: 'Picture',
  pictureHint: 'SVG, PNG, JPG or WebP. A portrait with a clear background looks best.',
  choosePicture: 'Choose a picture',
  removePicture: 'Remove',
  pictureChanged:
    'The picture was changed after you opened this page, so your change to it was not saved.',
  thereNow: 'The picture there now',
  noneNow: 'It was removed, so there is none now.',
  replaceAnyway: 'Use mine anyway',
  removeAnyway: 'Remove it anyway',
  keepTheirs: 'Leave it as it is',
  unreadable: 'This file could not be read as a picture. Choose an SVG, PNG, JPG or WebP file.',
  tooLarge: BRAND_COPY.tooLarge,
} as const;

const FAILURES: Readonly<Record<ChangeFailure | 'picture_changed', string>> = {
  picture_changed: COPY.pictureChanged,
  invalid: 'Something here could not be saved. Check the name, the link and the picture.',
  refused: 'Your account may not change this. Ask an administrator.',
  signed_out: 'You are signed out. Sign in again, then try once more.',
  company_changed: CHANGED_MESSAGE,
  company_closed: CLOSED_MESSAGE,
  deactivated: DEACTIVATED_MESSAGE,
  failed: 'It could not be saved. Try again in a moment.',
  unreachable: 'No answer came back, so it may not be saved. Reload the page to check.',
};

export const failureOf = (kind: keyof typeof FAILURES): string => FAILURES[kind];
