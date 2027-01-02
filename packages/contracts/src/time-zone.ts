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

/** The day it is in a zone, as 2026-01-31. In UTC without one, or with one this server does not know. */
export function dayIn(now: Date, timeZone: string | null): string {
  const utc = now.toISOString().slice(0, 10);
  if (timeZone === null) {
    return utc;
  }
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const valueOf = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return [valueOf('year'), valueOf('month'), valueOf('day')].join('-');
  } catch {
    return utc;
  }
}

export const TimeZoneName = z.string().max(128).refine(namedZone, 'Use an IANA time zone');

/** The time zone of the signed-in person's browser. It decides the day on their certificates. */
export const MyTimeZone = z.strictObject({ timeZone: TimeZoneName });
export type MyTimeZone = z.infer<typeof MyTimeZone>;
