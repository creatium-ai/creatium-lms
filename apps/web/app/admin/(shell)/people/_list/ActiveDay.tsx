'use client';

import type { JSX } from 'react';
import { useIsClient } from '../../../../_ui/useIsClient';
import { lastActiveDay } from './last-active';

// A date keeps its capitals: "active 12 Mar 2026".
const asWords = (day: string): string =>
  day.replace(/^(Today|Yesterday)$/, (word) => word.toLowerCase());

interface ActiveDayProps {
  at: string;
  /** The day as the server's clock has it, for the first paint. Left out, it is worked out here. */
  day?: string;
  /** Other words come before it: "active today". */
  inSentence?: boolean;
}

/** The day a person last learned, on the reader's own calendar once the browser has drawn it. */
export function ActiveDay({ at, day, inSentence = false }: ActiveDayProps): JSX.Element {
  const isClient = useIsClient();
  const shown = isClient
    ? lastActiveDay(at, new Date(), 'reader')
    : (day ?? lastActiveDay(at, new Date(), 'utc'));
  return <time dateTime={at}>{inSentence ? asWords(shown) : shown}</time>;
}
