import type { MyCompanyPolicy } from '@open-lms/contracts';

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

const DAY = { day: 'numeric', month: 'short', year: 'numeric' } as const;
/** Without a time zone: on the reader's own clock. A screen asks `useDayText` for it. */
export const dayText = (at: string, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-US', { ...DAY, timeZone }).format(new Date(at));

export type DayText = (at: string) => string;

/** When a person accepted a policy, and that it has newer words since. Null: not (again) yet. */
export function acceptedText(
  {
    acceptedAt,
    acceptedVersion,
    version,
  }: Pick<MyCompanyPolicy, 'acceptedAt' | 'acceptedVersion' | 'version'>,
  dayOf: DayText,
): string | null {
  if (acceptedAt === null) {
    return null;
  }
  const day = dayOf(acceptedAt);
  return acceptedVersion === version ? `Accepted ${day}` : `Accepted an earlier version, ${day}`;
}
