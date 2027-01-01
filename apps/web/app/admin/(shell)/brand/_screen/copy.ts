import type { LearnerThemeId } from '@open-lms/contracts';
import type { PictureKind } from '../../../../_api/brand';
import { CLOSED_MESSAGE, COMPANY_STATES, DEACTIVATED_MESSAGE } from '../../../_ui/state-copy';
import type { BrandFailure, ChangeFailure } from './change';
import type { Message } from './Outcome';

export const COPY = {
  title: 'Brand',
  publish: 'Publish',
  publishing: 'Publishing…',
  publishAgain: 'Your changes are ready to review. Select Publish to try again.',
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
  leavingUnsaved: {
    title: 'Leave without saving?',
    message: 'Your last change is not saved, and it will be lost.',
    confirmLabel: 'Leave',
    cancelLabel: 'Stay here',
  },
  saving: 'Saving',
  saved: 'Saved',
  notSaved: 'Not saved.',
  tryAgain: 'Try again',
  undoNames: { look: 'Undo colors', theme: 'Undo theme' },
  state: 'What is live',
  notLive: 'Not live yet',
  live: 'Live now',
  undo: 'Undo',
  undone: 'Undone.',
  theme: 'Learner theme',
  themeHint: 'What learners see. Only this one opens.',
  logo: 'Logo',
  website: 'Start from your website',
  yourLogo: 'Logo',
  icon: 'Tab icon',
  color: 'Color',
  pictures: 'Pictures',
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
  background: 'Background',
  adminHome: 'Admin home',
} as const;

/** Said in full to a screen reader; the word on the button comes first, for voice control. */
export function resetNameOf(kind: PictureKind): string {
  if (kind === 'icon') {
    return 'Reset: use the default tab icon';
  }
  return kind === 'logo'
    ? 'Reset: use the original logo'
    : `Reset: use the original picture for ${PICTURE_NAMES[kind]}`;
}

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

export const WEBSITE_PROBLEMS = {
  company_closed: failureOf('company_closed'),
  company_changed: failureOf('company_changed'),
  deactivated: failureOf('deactivated'),
  invalid: 'Check the website address and try again.',
  busy: 'Please wait a moment before trying again.',
  refused: 'Ask an administrator for permission to read website suggestions.',
  signed_out: 'Sign in again to look up a website.',
  failed: 'We could not read this website. Check the address, or add your logo below.',
};

const PARTLY_SAVED = `${COMPANY_STATES.company_changed.title}. Only some of your changes were saved.`;

/** Why it was not saved. A company's own limit comes with its own words. */
export function wordsFor(failure: BrandFailure, someSaved = false): string {
  if (failure.kind === 'icon_changed') {
    const changed = 'The tab icon changed. Reload the page to see the current icon.';
    return someSaved ? `Some changes were saved. ${changed}` : changed;
  }
  if (failure.kind === 'brand_changed') {
    return 'Someone else changed this. Reload the page to see it.';
  }
  if (failure.kind === 'company_limit') {
    return failure.message;
  }
  return failure.kind === 'company_changed' && someSaved ? PARTLY_SAVED : failureOf(failure.kind);
}

const NEEDS_RELOAD: readonly BrandFailure['kind'][] = [
  'company_changed',
  'icon_changed',
  'brand_changed',
];
const needsReload = ({ kind }: BrandFailure): boolean => NEEDS_RELOAD.includes(kind);

/** Those that need other words where nothing is published. */
const OWN_WORDS: Partial<Record<BrandFailure['kind'], string>> = {
  failed: COPY.notSaved,
  invalid: `${COPY.notSaved} Choose another color.`,
  unreachable: 'No answer came back, so it may not be saved.',
};

/** What stands beside a change that could not save itself. */
export const notSavedOf = (failure: BrandFailure): NonNullable<Message> => ({
  tone: 'failed',
  text: OWN_WORDS[failure.kind] ?? `${COPY.notSaved} ${wordsFor(failure)}`,
  reload: needsReload(failure),
});

/** What the page says when publishing did not work. */
export const messageOf = (failure: BrandFailure, someSaved: boolean): NonNullable<Message> => ({
  tone: 'failed',
  text: wordsFor(failure, someSaved),
  reload: needsReload(failure),
  unsure: failure.kind === 'unreachable',
});
