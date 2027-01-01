import { z } from 'zod';
import { CoachUrl } from './ai-coach.js';
import { manyLines, NO_CONTROL, oneLine } from './courses/course.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { TimeZone } from './time-zone.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

export const CALENDAR_EVENT_LIMITS = {
  /** Events of one company that are not over yet. */
  coming: 500,
  /** The newest of those that are over, as a list shows them. */
  past: 100,
  title: 120,
  place: 200,
  note: 1000,
  /** Groups and teams of one event. */
  chosen: 50,
  days: 366,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const Id = z.guid().toLowerCase();
const Time = z.iso.datetime();
const Revision = z.int().nonnegative();

const words = (most: number) =>
  z.string().trim().max(most).refine(wholeCharacters, NO_HALF_CHARACTER);
const Title = words(CALENDAR_EVENT_LIMITS.title)
  .min(1, 'Give it a title')
  .refine(oneLine, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN);
const Place = words(CALENDAR_EVENT_LIMITS.place).min(1).refine(oneLine, NO_CONTROL);
const Note = words(CALENDAR_EVENT_LIMITS.note).min(1).refine(manyLines, NO_CONTROL);

const Ids = z.array(Id).transform((ids) => [...new Set(ids)]);
/** Who it is for: everybody, the people of some groups and teams, or those of one course. */
export const CalendarAudience = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('everyone') }),
  z
    .strictObject({ kind: z.literal('chosen'), groupIds: Ids, unitIds: Ids })
    .refine(({ groupIds, unitIds }) => groupIds.length + unitIds.length > 0, {
      path: ['groupIds'],
      message: 'Choose a group or a team',
    })
    .refine(
      ({ groupIds, unitIds }) => groupIds.length + unitIds.length <= CALENDAR_EVENT_LIMITS.chosen,
      {
        path: ['groupIds'],
        message: `Choose up to ${CALENDAR_EVENT_LIMITS.chosen} groups and teams`,
      },
    ),
  z.strictObject({ kind: z.literal('course'), courseId: Id }),
]);
export type CalendarAudience = z.infer<typeof CalendarAudience>;

const given = {
  title: Title,
  /** The times of a whole day are midnights in UTC, and it ends where the next day starts. */
  allDay: z.boolean(),
  startsAt: Time,
  endsAt: Time,
  /** The one the times were written in. */
  timeZone: TimeZone,
  place: Place.nullable(),
  link: CoachUrl.nullable(),
  note: Note.nullable(),
  audience: CalendarAudience,
};

interface Times {
  allDay: boolean;
  startsAt: string;
  endsAt: string;
}
const lasts = ({ startsAt, endsAt }: Times): number => Date.parse(endsAt) - Date.parse(startsAt);
const isMidnight = (at: string): boolean => Date.parse(at) % DAY_MS === 0;

const CHECKS = [
  [(event: Times) => lasts(event) > 0, 'endsAt', 'It ends after it starts'],
  [
    (event: Times) => lasts(event) <= CALENDAR_EVENT_LIMITS.days * DAY_MS,
    'endsAt',
    `An event lasts at most ${CALENDAR_EVENT_LIMITS.days} days`,
  ],
  [
    ({ allDay, startsAt, endsAt }: Times) =>
      !allDay || (isMidnight(startsAt) && isMidnight(endsAt)),
    'startsAt',
    'A whole day starts and ends at midnight in UTC',
  ],
] as const;

const checked = <T extends z.ZodType<Times>>(shape: T): T =>
  CHECKS.reduce((so, [holds, path, message]) => so.refine(holds, { path: [path], message }), shape);

/** `id` is made by the page. Sent again with it, the same event is added once. */
export const NewCalendarEventBody = checked(z.strictObject({ id: Id, ...given }));
export type NewCalendarEventBody = z.infer<typeof NewCalendarEventBody>;

/** `revision` is that of the event the sender had open. Refused (409) when it is another by now. */
export const ChangeCalendarEventBody = checked(z.strictObject({ revision: Revision, ...given }));
export type ChangeCalendarEventBody = z.infer<typeof ChangeCalendarEventBody>;

export const CalendarEventParams = z.object({ id: Id });
export const CalendarEventSeen = z.strictObject({
  revision: z
    .string()
    .regex(/^\d{1,9}$/, 'A whole number')
    .transform(Number),
});

export const CalendarEventsWhen = z.enum(['coming', 'past']);
export type CalendarEventsWhen = z.infer<typeof CalendarEventsWhen>;
/** Those to come, the next one first, or the last ones that are over, the newest first. */
export const CalendarEventsQuery = z.strictObject({ when: CalendarEventsWhen.default('coming') });

const Named = z.object({ id: z.guid(), name: z.string() });
const shown = {
  id: z.guid(),
  title: z.string(),
  allDay: z.boolean(),
  startsAt: Time,
  endsAt: Time,
  place: z.string().nullable(),
  link: z.string().nullable(),
  note: z.string().nullable(),
};

/** An event as those who plan it see it. */
export const CalendarEvent = z.object({
  ...shown,
  timeZone: z.string(),
  revision: Revision,
  audience: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('everyone') }),
    /** Both are empty once every group and team of it was deleted: then nobody sees it. */
    z.object({ kind: z.literal('chosen'), groups: z.array(Named), units: z.array(Named) }),
    z.object({ kind: z.literal('course'), course: Named }),
  ]),
});
export type CalendarEvent = z.infer<typeof CalendarEvent>;

export const CalendarEvents = z.object({ items: z.array(CalendarEvent) });
export type CalendarEvents = z.infer<typeof CalendarEvents>;

/** What stands in a person's own calendar. */
export const MyCalendarEntry = z.discriminatedUnion('kind', [
  /** A course to finish by a day, which ends in UTC for everyone. */
  z.object({ kind: z.literal('due'), id: z.guid(), title: z.string(), day: z.iso.date() }),
  z.object({ kind: z.literal('event'), ...shown }),
]);
export type MyCalendarEntry = z.infer<typeof MyCalendarEntry>;

/** Due dates of unfinished courses, passed or not, and events that are not over, in order. */
export const MyCalendar = z.object({ items: z.array(MyCalendarEntry) });
export type MyCalendar = z.infer<typeof MyCalendar>;
