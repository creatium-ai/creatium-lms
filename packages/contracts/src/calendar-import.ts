import { z } from 'zod';
import { CalendarAudience } from './calendar-events.js';
import { TimeZone } from './time-zone.js';

export const CALENDAR_IMPORT_LIMITS = {
  bytes: 2 * 1024 * 1024,
  /** How far ahead an event that repeats comes in. */
  days: 366,
  /** What was left out is named by a few of its titles. */
  named: 5,
} as const;
export const CALENDAR_MEDIA_TYPE = 'text/calendar';

/** Why no event of a file comes in. */
export const CALENDAR_FILE_PROBLEMS = [
  'file.not_calendar',
  /** Made by the calendar link of an LMS like this: all in it would stand here twice. */
  'file.own',
  /** More events than a company may have to come. */
  'file.too_many',
  /** More to read than a calendar of a company has. */
  'file.too_much',
] as const;
export type CalendarFileProblem = (typeof CALENDAR_FILE_PROBLEMS)[number];
/** It was not said who new events are for. */
export const CALENDAR_ASK_AUDIENCE = 'query.audience';
/** The calendar was changed since the file was checked. */
export const CALENDAR_CHANGED_SINCE = 'query.seen';

/** Why one event of a file is left out. */
export const CalendarLeftOut = z.enum([
  ...['over', 'canceled', 'private'],
  ...['no_title', 'no_end', 'too_long', 'time', 'zone', 'repeats'],
] as const);
export type CalendarLeftOut = z.infer<typeof CalendarLeftOut>;

/** `gone`: the file has the event, but no longer at this time. */
export const CalendarImportState = z.enum(['new', 'changed', 'gone']);
export type CalendarImportState = z.infer<typeof CalendarImportState>;

/** `timeZone` is for times that say none themselves. */
export const CalendarImportCheckQuery = z.strictObject({ timeZone: TimeZone });

const AUDIENCE_LENGTH = 4000;
/** An audience in an address, where it can only be text. */
const AudienceText = z
  .string()
  .max(AUDIENCE_LENGTH)
  .transform((text, ctx): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Give who it is for as JSON' });
      return z.NEVER;
    }
  })
  .pipe(CalendarAudience);

const Key = z.string().regex(/^[0-9a-f]{64}$/, 'The key that a check gave');
/**
 * `audience` is for new events, and left out where a check found none to ask about. `seen` is the
 * `key` of a check.
 */
export const CalendarImportQuery = z.strictObject({
  timeZone: TimeZone,
  audience: AudienceText.optional(),
  seen: Key,
});
export type CalendarImportQuery = z.infer<typeof CalendarImportQuery>;

const Count = z.int().nonnegative();
const changes = { new: Count, changed: Count, gone: Count };

/** What a file would do, before anything is done. */
export const CalendarImportCheck = z.object({
  key: Key,
  /**
   * `same` are here already, just as the file has them. `following` are the new ones that are times
   * of an event that is here, and for the same people. `hidden` are here, but of a deleted
   * course, so no one sees them.
   */
  counts: z.object({ ...changes, same: Count, following: Count, hidden: Count }),
  /** Events here whose new times are for nobody until that is said: its times differ in it. */
  unclear: z.object({ count: Count, titles: z.array(z.string()) }),
  items: z.array(
    z.object({
      state: CalendarImportState,
      title: z.string(),
      allDay: z.boolean(),
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      timeZone: z.string(),
      place: z.string().nullable(),
    }),
  ),
  leftOut: z.array(
    z.object({ reason: CalendarLeftOut, count: z.int().positive(), titles: z.array(z.string()) }),
  ),
});
export type CalendarImportCheck = z.infer<typeof CalendarImportCheck>;

export const CalendarImportDone = z.object(changes);
export type CalendarImportDone = z.infer<typeof CalendarImportDone>;
