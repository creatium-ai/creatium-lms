import { z } from 'zod';

function isNamed(timeZone: string): boolean {
  if (!/^[a-z][a-z0-9_+/-]*$/i.test(timeZone)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The name of a time zone, such as `Europe/Berlin`. An offset is none: it knows no summer time. */
export const TimeZone = z.string().max(128).refine(isNamed, 'Use an IANA time zone');
