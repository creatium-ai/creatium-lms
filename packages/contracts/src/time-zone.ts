import { z } from 'zod';

function namedZone(timeZone: string) {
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

export const TimeZoneName = z.string().max(128).refine(namedZone, 'Use an IANA time zone');

/** The time zone of the signed-in person's browser. It decides the day on their certificates. */
export const MyTimeZone = z.strictObject({ timeZone: TimeZoneName });
export type MyTimeZone = z.infer<typeof MyTimeZone>;
