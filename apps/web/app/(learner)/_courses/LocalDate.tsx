'use client';

import { useSyncExternalStore, type JSX } from 'react';

const subscribe = () => () => undefined;
const inBrowser = () => true;
const onServer = () => false;

const UTC = 'UTC';

export interface LocalDateProps {
  iso: string;
  /** "Dec 5", with the year only when it is not this one. */
  short?: boolean;
  /** "5 Dec", with the year only when it is not this one. */
  brief?: boolean;
  /** The day in UTC for every reader, as a due day is. */
  utc?: boolean;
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
 * A day, such as "5 Dec 2026". The server draws it in UTC; once the page is live the browser
 * redraws it in the reader's own time zone, so every date on a page is formatted in one place.
 */
export function LocalDate({ iso, utc = false, ...look }: LocalDateProps): JSX.Element {
  const live = useSyncExternalStore(subscribe, inBrowser, onServer);
  return <time dateTime={iso}>{format(iso, look, live && !utc ? undefined : UTC)}</time>;
}
