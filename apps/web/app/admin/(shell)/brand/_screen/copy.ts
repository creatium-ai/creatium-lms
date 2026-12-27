import type { LearnerThemeId } from '@open-lms/contracts';
import type { PictureKind } from '../../../../_api/brand';
import { CLOSED_MESSAGE, COMPANY_STATES, DEACTIVATED_MESSAGE } from '../../../_ui/state-copy';
import type { ChangeFailure, PictureFailure } from './change';

export const COPY = {
  title: 'Brand',
  publish: 'Publish',
  publishing: 'Publishing…',
  published: 'Published. People see it from the next page they open.',
  leaving: {
    title: 'Leave without publishing?',
    message: 'What you changed here is not live yet, and it will be lost.',
    confirmLabel: 'Leave',
    cancelLabel: 'Stay here',
  },
  leavingBusy: {
    title: 'Leave while it is being published?',
    message: 'If you leave now, you will not see whether your changes are live.',
    confirmLabel: 'Leave',
    cancelLabel: 'Stay here',
  },
  about: 'How your site looks to everyone.',
  state: 'What is live',
  current: 'Everything here is live.',
  notLive: 'Not live yet',
  live: 'Live now',
  undo: 'Undo',
  undone: 'Undone. Everything here is live.',
  theme: 'Learner theme',
  themeHint: 'What learners see. Only this one opens.',
  logo: 'Logo',
  logoAndColor: 'Logo and color',
  logoAndColorHint: 'On every page.',
  sample: 'A button and a link in this color',
  sampleButton: 'Button',
  sampleLink: 'Link',
  yourLogo: 'Your logo',
  color: 'Color',
  pictures: 'Pictures',
  picturesHint: 'One picture for each of these pages.',
  change: 'Change',
  reset: 'Reset',
  unreadable: 'This file could not be used. Choose an SVG, PNG, JPG or WebP picture.',
  tooLarge: 'This picture is too large to open here. Make it smaller, then choose it again.',
} as const;

/** What each learner theme is like. */
export const THEME_LINES: Readonly<Record<LearnerThemeId, string>> = {
  paper: 'Light and calm. The course comes first.',
  studio: 'Dark, like a room. The coach comes first.',
  atlas: 'Light, like a board. The overview comes first.',
};

/** What each picture is called, beside it. */
export const PICTURE_NAMES = {
  signIn: 'Sign-in page',
  background: 'Learner home',
  adminHome: 'Admin home',
} as const;

/** Where each picture is seen. */
export const PICTURE_PLACES = {
  signIn: 'Everyone sees it first',
  background: 'Behind the learner’s Home',
  adminHome: 'On your own Home',
} as const;

/** Said in full to a screen reader; the word on the button comes first, for voice control. */
export const resetNameOf = (kind: PictureKind): string =>
  kind === 'logo'
    ? 'Reset: use the original logo'
    : `Reset: use the original picture for ${PICTURE_NAMES[kind]}`;

const FAILURES: Readonly<Record<ChangeFailure, string>> = {
  invalid: 'Something here could not be saved. Check the colors and pictures.',
  refused: 'Your account may not change this. Ask an administrator.',
  signed_out: 'You are signed out. Sign in again, then try once more.',
  company_changed: `${COMPANY_STATES.company_changed.title}. Nothing was changed.`,
  company_closed: CLOSED_MESSAGE,
  deactivated: DEACTIVATED_MESSAGE,
  failed: 'It could not be published. Try again in a moment.',
  unreachable: 'No answer came back, so it may not be published. Reload the page to check.',
};

export const failureOf = (kind: ChangeFailure): string => FAILURES[kind];

const PARTLY_SAVED = `${COMPANY_STATES.company_changed.title}. Only some of your changes were saved.`;

/** Why it was not saved. A company's own limit comes with its own words. */
export function wordsFor(failure: PictureFailure, someSaved = false): string {
  if (failure.kind === 'company_limit') {
    return failure.message;
  }
  return failure.kind === 'company_changed' && someSaved ? PARTLY_SAVED : failureOf(failure.kind);
}
