import { isTransient, type ClientFailure } from '../../_client/learner-api';

export const PAGE_COPY = {
  /** In sight before anything is turned on. */
  anyone:
    'A badge with a public page can be shared. Anyone with the link sees the badge, your name and your company, never your email.',
  turnOn: 'Public page',
  open: 'Open page',
  opens: '(opens in a new tab)',
  copy: 'Copy link',
  copied: 'Copied',
  on: 'The public page is on.',
  off: 'The public page is off.',
  notCopied: 'Your browser did not copy it. Open the page and copy its address.',
} as const;

/** The address may stand in a profile or an application, so this asks first. */
export const TURN_OFF = {
  title: 'Turn off the public page?',
  message: 'Its link stops working for good. If you turn it on again, you get a new link.',
  confirmLabel: 'Turn off',
} as const;

/** Why nothing changed, in words for the person. */
export function whyNotChanged(failure: ClientFailure): string {
  if (failure.code === 'conflict') {
    return 'Add your name first. The public page shows it.';
  }
  if (failure.code === 'not_found') {
    return 'You no longer have this badge.';
  }
  return isTransient(failure)
    ? 'No answer came. Check your connection and try again.'
    : 'That did not work. Ask an administrator for help.';
}
