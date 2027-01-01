'use client';

import type { JSX } from 'react';
import { openingDay } from './opening-day';
import { useIsClient } from './useIsClient';

export interface OpeningDayProps {
  iso: string;
  dayFirst?: boolean;
}

/**
 * When a lesson opens, in the reader's own time zone. The server does not know that one, so it draws
 * the day in UTC and no "tomorrow", which could be wrong.
 */
export function OpeningDay({ iso, dayFirst }: OpeningDayProps): JSX.Element {
  const isClient = useIsClient();
  const look = isClient ? { dayFirst } : { dayFirst, plain: true, timeZone: 'UTC' };
  return <time dateTime={iso}>{openingDay(iso, look)}</time>;
}
