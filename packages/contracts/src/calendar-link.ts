import { z } from 'zod';

/** Whether the person gave their calendar app an address to read their due dates from. */
export const CalendarLink = z.object({
  /** When it was made. Null without one. */
  since: z.iso.datetime().nullable(),
});
export type CalendarLink = z.infer<typeof CalendarLink>;

/**
 * What asking for a new address says. `replaces` is the `since` the person was shown: with another
 * one there now nothing is made, so no window ends a link that it does not know of.
 */
export const NewCalendarLinkBody = z.strictObject({ replaces: z.iso.datetime().nullable() });
export type NewCalendarLinkBody = z.infer<typeof NewCalendarLinkBody>;

/** The address itself, answered once: only its digest is kept. */
export const NewCalendarLink = z.object({
  since: z.iso.datetime(),
  /** Whoever has it reads the titles and days without signing in. */
  url: z.url(),
});
export type NewCalendarLink = z.infer<typeof NewCalendarLink>;

export const CALENDAR_FILE_TYPE = 'text/calendar';
