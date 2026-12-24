import type { PictureKind } from '../../../../_api/brand';
import { COMPANY_STATES } from '../../../_ui/state-copy';
import type { ChangeFailure, PictureFailure } from './change';

export const COPY = {
  title: 'Brand',
  publish: 'Publish',
  publishing: 'Publishing…',
  published: 'Published. People see it from the next page they open.',
  current: 'How your site looks to everyone.',
  unpublished: 'You have changes that are not published yet.',
  theme: 'Learner theme',
  themeHint: 'What learners see. Only this one opens.',
  logo: 'Logo',
  yourLogo: 'Your logo',
  color: 'Color',
  pictures: 'Pictures',
  change: 'Change',
  reset: 'Reset',
  unreadable: 'This file could not be used. Choose an SVG, PNG, JPG or WebP picture.',
} as const;

/** What each picture is called, beside it. */
export const PICTURE_NAMES = {
  signIn: 'Sign-in page',
  background: 'Learner home',
  adminHome: 'Admin home',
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
  failed: 'It could not be published. Try again in a moment.',
  unreachable: 'No answer came back, so it may not be published. Reload the page to check.',
};

export const failureOf = (kind: ChangeFailure): string => FAILURES[kind];

/** Why it was not saved. A company's own limit comes with its own words. */
export const wordsFor = (failure: PictureFailure): string =>
  failure.kind === 'company_limit' ? failure.message : failureOf(failure.kind);
