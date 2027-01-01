export const GATE = {
  title: 'Please read and accept',
  accept: 'Accept',
  accepting: 'Saving',
  signOut: 'Sign out',
  open: 'Read the policy',
  opens: '(opens in a new tab)',
  failed: 'That was not saved. Try again.',
  changed: 'This policy has just changed. Please read it again.',
} as const;

/** Said only when more than one is open. */
export const leftText = (left: number): string => `${left - 1} more after this`;

export const MINE = {
  title: 'Policies',
  read: 'Read',
  close: 'Close',
  loading: 'Opening',
  failed: 'We could not open this policy. Try again.',
} as const;

const DAY = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' } as const;
/** The same day for everyone, on the server and in the browser. */
export const dayText = (at: string): string =>
  new Intl.DateTimeFormat('en-US', DAY).format(new Date(at));

export const acceptedText = (at: string): string => `Accepted ${dayText(at)}`;
