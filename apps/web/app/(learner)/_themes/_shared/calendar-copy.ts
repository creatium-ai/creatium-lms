import { isTransient, type ClientFailure } from '../../_client/learner-api';

export const CALENDAR_COPY = {
  title: 'Due dates in your calendar',
  offer: 'Give your calendar app a link, and it shows your events and when each course is due.',
  /** In sight wherever a link is made or shown. */
  anyone: 'Anyone with the link can see your events, course titles and dates.',
  since: 'On since',
  field: 'Your calendar link',
  once: 'Copy it now: it is shown only this once. In your calendar app, add a calendar by its link.',
  make: 'Make a link',
  copy: 'Copy link',
  copied: 'Copied',
  renew: 'Make a new link',
  end: 'Turn off',
  made: 'Your calendar link is ready.',
  ended: 'Calendar link turned off.',
  lost: 'A link was made, but it did not reach this page. Make a new one to use it.',
  notLoaded: 'Your calendar link could not be loaded.',
  reading: 'Loading…',
  again: 'Try again',
  notCopied: 'Your browser did not copy it. Select the link and copy it yourself.',
} as const;

/** When another window, or an earlier try, changed the link that this page shows. */
export const changedMeanwhile = (since: string | null): string =>
  since === null
    ? 'Your calendar link was turned off meanwhile.'
    : 'A calendar link was made meanwhile. Make a new one to use it here.';

export type Asked = 'renew' | 'end';

/** Both end the link in use, so both ask first. */
export const QUESTIONS: Readonly<
  Record<Asked, { title: string; message: string; confirmLabel: string }>
> = {
  renew: {
    title: 'Make a new link?',
    message: 'The link you use now stops working. Add the new one to your calendar app.',
    confirmLabel: 'Make a new link',
  },
  end: {
    title: 'Turn off your calendar link?',
    message: 'Your calendar app can no longer read your dates. You can make a new link later.',
    confirmLabel: 'Turn off',
  },
};

const NO_ADDRESS =
  'No link can be made yet: this LMS does not know its own web address. Ask an administrator.';
const SIGNED_OUT = 'You are signed out. Sign in again to change your calendar link.';
const TRY_AGAIN = 'No answer came. Check your connection and try again.';
const FAILED = 'That did not work. Ask an administrator for help.';

/** Why nothing changed, in words for the person. */
export function whyNotChanged(failure: ClientFailure): string {
  if (failure.code === 'conflict') {
    return NO_ADDRESS;
  }
  if (failure.code === 'unauthenticated') {
    return SIGNED_OUT;
  }
  return isTransient(failure) ? TRY_AGAIN : FAILED;
}
