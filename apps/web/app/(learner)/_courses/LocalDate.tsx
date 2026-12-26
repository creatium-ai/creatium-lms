'use client';

import { useSyncExternalStore, type JSX } from 'react';

const subscribe = () => () => undefined;
const inBrowser = () => true;
const onServer = () => false;

const UTC = 'UTC';

const isPlainDay = (iso: string): boolean => iso.length === 'YYYY-MM-DD'.length;

export interface LocalDateProps {
  /** A moment, or a day of the calendar such as "2026-12-05", the same for every reader. */
  iso: string;
  /** "Dec 5", with the year only when it is not this one. */
  short?: boolean;
  /** "5 Dec", with the year only when it is not this one. */
  brief?: boolean;
}

type Look = Pick<LocalDateProps, 'short' | 'brief'>;

function format(iso: string, { short, brief }: Look, timeZone: string | undefined): string {
  const date = new Date(iso);
  const year = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone });
  const isThisYear = year.format(date) === year.format(new Date());
  return new Intl.DateTimeFormat(short ? 'en-US' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: (short || brief) && isThisYear ? undefined : 'numeric',
    timeZone,
  }).format(date);
}

/**
 * The day something is due, such as "Dec 28". It ends in UTC and is the same day for everyone, so
 * unlike a moment that has passed it never moves to the reader's own time zone.
 */
export const DueDate = ({ iso }: { iso: string }): JSX.Element => (
  <time dateTime={iso}>{format(iso, { short: true }, UTC)}</time>
);

/**
 * A day, such as "5 Dec 2026". The server draws it in UTC; once the page is live the browser
 * redraws it in the reader's own time zone, so every date on a page is formatted in one place.
 */
export function LocalDate({ iso, ...look }: LocalDateProps): JSX.Element {
  const live = useSyncExternalStore(subscribe, inBrowser, onServer);
  return (
    <time dateTime={iso}>{format(iso, look, live && !isPlainDay(iso) ? undefined : UTC)}</time>
  );
}
