import { dayText } from '../_policies/copy';

/** Where anyone who has the key sees a badge. A person's download gives the same address. */
export const publicPagePath = (key: string): string => `/public/badges/${encodeURIComponent(key)}`;

/** All that is said of a page that was turned off, or that never was. */
export const NOT_FOUND = { title: 'Not found' } as const;
export const UNAVAILABLE = {
  title: 'This page cannot be shown right now',
  body: 'Try again in a few minutes.',
} as const;

/** Who gave it and when, once the company has a name. */
export const givenBy = (company: string | null, day: string): string =>
  company === null ? `Given on ${dayText(day)}` : `Given by ${company} on ${dayText(day)}`;
