import { z } from 'zod';
import { TimeZone } from '../time-zone.js';
import { AttemptParams } from './attempt.js';
import { ContentUrl } from './content.js';
import { CourseParams, NO_CONTROL, oneLine } from './course.js';
import { pageOf } from './paging.js';

/** Dates to come, of one lesson. */
export const MAX_SESSION_DATES = 100;
export const MAX_SESSION_PLACES = 10_000;
export const MAX_SESSION_DAYS = 14;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
/** People may go into the meeting room this long before the start, and until the end. */
export const ROOM_OPENS_MINUTES = 15;

/** Whether people may go into the room of a date now. The API decides; a page only shows it. */
export const roomIsOpen = (
  { startsAt, endsAt, canceled }: { startsAt: string; endsAt: string; canceled: boolean },
  now: number,
): boolean =>
  !canceled &&
  Date.parse(startsAt) - ROOM_OPENS_MINUTES * MINUTE <= now &&
  now < Date.parse(endsAt);

const Timestamp = z.iso.datetime();
const Line = z.string().trim().min(1).max(200).refine(oneLine, NO_CONTROL).nullable();

/** When, where and with whom. The times are in UTC; `timeZone` is the one they were written in. */
const dateFields = {
  startsAt: Timestamp,
  endsAt: Timestamp,
  timeZone: TimeZone,
  place: Line,
  link: ContentUrl.refine((url) => url.startsWith('https:'), 'Give an https address').nullable(),
  /** Online, in the company's own meeting room. Not sent: as it was, and no for a new date. */
  meetingRoom: z.boolean().optional(),
  /** Null: as many as want to. */
  places: z.int().min(1).max(MAX_SESSION_PLACES).nullable(),
  leader: Line,
};

interface Checked {
  startsAt: string;
  endsAt: string;
  place: string | null;
  link: string | null;
  meetingRoom?: boolean;
}

const lasts = ({ startsAt, endsAt }: Checked) => Date.parse(endsAt) - Date.parse(startsAt);

const checks = [
  [(date: Checked) => lasts(date) > 0, 'endsAt', 'It ends after it starts'],
  [
    (date: Checked) => lasts(date) <= MAX_SESSION_DAYS * DAY,
    'endsAt',
    `A date lasts at most ${MAX_SESSION_DAYS} days`,
  ],
  [
    ({ place, link, meetingRoom }: Checked) => place !== null || link !== null || !!meetingRoom,
    'place',
    'Give a place or a link',
  ],
  [
    ({ link, meetingRoom }: Checked) => link === null || !meetingRoom,
    'link',
    'A date in the meeting room has no link of its own',
  ],
] as const;

const checked = <T extends z.ZodType<Checked>>(shape: T): T =>
  checks.reduce((so, [holds, path, message]) => so.refine(holds, { path: [path], message }), shape);

/** `id` is made by the page. Sent again with it, the same date is added once. */
export const AddSessionDateBody = checked(z.strictObject({ id: z.guid(), ...dateFields }));
export type AddSessionDateBody = z.infer<typeof AddSessionDateBody>;

/** `revision` is that of the date the author had open. */
export const ChangeSessionDateBody = checked(
  z.strictObject({ revision: z.int().min(0), ...dateFields }),
);
export type ChangeSessionDateBody = z.infer<typeof ChangeSessionDateBody>;

/** What a course file says of a date. Nobody who signed up is in it. */
export const SessionDateInFile = checked(z.strictObject(dateFields));
export type SessionDateInFile = z.infer<typeof SessionDateInFile>;

const shownFields = {
  id: z.guid(),
  startsAt: Timestamp,
  endsAt: Timestamp,
  timeZone: z.string(),
  place: z.string().nullable(),
  leader: z.string().nullable(),
  canceled: z.boolean(),
};

/** A date as the people who run the course see it. */
export const SessionDate = z.object({
  ...shownFields,
  link: z.string().nullable(),
  /** In the company's meeting room. Said only where it is so. */
  meetingRoom: z.boolean().optional(),
  places: z.int().nullable(),
  revision: z.int(),
  /** Of everyone, also those the reader may not see by name. */
  going: z.int(),
  waiting: z.int(),
});
export type SessionDate = z.infer<typeof SessionDate>;

/** `past` are the last ones that began, the newest first, canceled ones among them. */
export const SessionLesson = z.object({
  id: z.guid(),
  title: z.string(),
  /** How many people are on dates to come, each once, with a place or waiting. */
  signedUp: z.int(),
  coming: z.array(SessionDate),
  past: z.array(SessionDate),
});
export type SessionLesson = z.infer<typeof SessionLesson>;

export const CourseSessions = z.object({
  lessons: z.array(SessionLesson),
  /** The caller may add, change and cancel dates. */
  canPlan: z.boolean(),
  /** The caller may see who is on a date. Without it, only the numbers are theirs to read. */
  canSeePeople: z.boolean(),
  /** The caller may mark who was there. */
  canMark: z.boolean(),
  /** The company has a meeting server, so a new date can be in its room. */
  hasMeetingRoom: z.boolean().optional(),
});
export type CourseSessions = z.infer<typeof CourseSessions>;

export const SessionLessonParams = CourseParams.extend({ itemId: z.guid() });
export const SessionDateParams = CourseParams.extend({ dateId: z.guid() });
export type SessionDateParams = z.infer<typeof SessionDateParams>;

export const SavedSessionDate = z.object({ id: z.guid() });
export type SavedSessionDate = z.infer<typeof SavedSessionDate>;

export const SignUpState = z.enum(['going', 'waiting']);
export type SignUpState = z.infer<typeof SignUpState>;
export const ATTENDANCE = ['present', 'absent', 'excused'] as const;
export const Attendance = z.enum(ATTENDANCE);
export type Attendance = z.infer<typeof Attendance>;

/** One person on the list of a date. */
export const SessionPerson = z.object({
  signUpId: z.guid(),
  learner: z.object({
    id: z.guid(),
    name: z.string().nullable(),
    /** Only for someone without a name. */
    email: z.string().nullable(),
  }),
  state: SignUpState,
  mark: Attendance.nullable(),
  /** They went into the meeting room. Only a hint for whoever marks: it marks nobody. */
  joined: z.boolean().optional(),
  /** They began the course again since. A mark is kept, and does not complete the lesson now. */
  past: z.boolean().optional(),
  /** The caller may mark them now. Nobody marks themselves. */
  canMark: z.boolean(),
});
export type SessionPerson = z.infer<typeof SessionPerson>;

/** Who has a place, in the order of their sign-up, and then who waits, the longest first. */
export const SessionPeople = pageOf(SessionPerson);
export type SessionPeople = z.infer<typeof SessionPeople>;

/**
 * Marks one person, or takes the mark back with null. Without `signUpId` it is everyone with a
 * place whom the caller may mark and nobody has marked yet.
 */
export const MarkAttendanceBody = z
  .strictObject({ signUpId: z.guid().optional(), mark: Attendance.nullable() })
  .refine(({ signUpId, mark }) => signUpId !== undefined || mark !== null, {
    path: ['mark'],
    message: 'Say what to mark everyone as',
  });
export type MarkAttendanceBody = z.infer<typeof MarkAttendanceBody>;

export const AttendanceMarked = z.object({ marked: z.int() });
export type AttendanceMarked = z.infer<typeof AttendanceMarked>;

/** A date as a learner sees it. */
export const MySessionDate = z.object({
  ...shownFields,
  online: z.boolean(),
  /** Only for someone with a place. */
  link: z.string().nullable(),
  /** Only for someone with a place: the date is in the meeting room. */
  meetingRoom: z.boolean().optional(),
  /** Null without a limit. */
  placesLeft: z.int().nullable(),
  mine: z.object({ state: SignUpState, mark: Attendance.nullable() }).nullable(),
});
export type MySessionDate = z.infer<typeof MySessionDate>;

export const MySessions = z.object({
  /** Those to come, and those the learner was signed up for. */
  dates: z.array(MySessionDate),
  /** False once the lesson is done. */
  canChoose: z.boolean(),
});
export type MySessions = z.infer<typeof MySessions>;

/** One date of the caller's own attempt. */
export const MySessionDateParams = AttemptParams.extend({ dateId: z.guid() });

/** Opens the meeting room for the caller, and for nobody else. It is never kept or sent on. */
export const RoomAddress = z.object({ url: z.url({ protocol: /^https$/ }) });
export type RoomAddress = z.infer<typeof RoomAddress>;

/**
 * The date the learner chooses, in place of the one they had; null gives theirs up. `waitlist`: a
 * full date puts them on its waitlist, and they keep the place they have until the other one is
 * theirs. Without it a full one is refused, and they keep what they had.
 */
export const ChooseSessionBody = z.strictObject({
  dateId: z.guid().nullable(),
  waitlist: z.boolean().default(false),
  /** With null: gives up only this date. Without it they give up all they had. */
  leaves: z.guid().optional(),
});
export type ChooseSessionBody = z.infer<typeof ChooseSessionBody>;
