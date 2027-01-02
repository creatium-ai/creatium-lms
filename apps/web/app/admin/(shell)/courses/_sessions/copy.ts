import { MAX_SESSION_DAYS, MAX_SESSION_PLACES, type Attendance } from '@open-lms/contracts';
import type { SessionDate, SessionPerson } from '@open-lms/contracts';

export const SESSIONS_COPY = {
  title: 'Classroom sessions',
  none: 'No dates yet.',
  past: 'Past dates',
  add: 'Add date',
  addTitle: 'Add a date',
  changeTitle: 'Change the date',
  change: 'Change date',
  cancelDate: 'Cancel date',
  cancelTitle: 'Cancel this date?',
  cancelText: 'Everyone signed up or waiting is told. It cannot be opened again.',
  keep: 'Keep date',
  tells: 'People on this date are told when the time, place or link changes.',
  canceled: 'Canceled',
  save: 'Save',
  saving: 'Saving',
  close: 'Close',
  unread: 'The dates could not be loaded.',
  retry: 'Try again',
  conflict:
    'Nothing was saved. This date was changed or canceled meanwhile, or it has begun. Close this and look again.',
  gone: 'This date is no longer there.',
} as const;

export const FIELD = {
  starts: 'Starts',
  ends: 'Ends',
  zone: 'Time zone',
  zoneSearch: 'Search time zones',
  place: 'Place',
  placeExample: 'Room 4, second floor',
  link: 'Online link',
  linkExample: 'https://',
  linkHint: 'Only people with a place see it.',
  room: 'Online, in our meeting room',
  roomHint: 'People with a place join from their lesson. It is not recorded.',
  roomClosed: 'This room cannot be opened right now. Turn this off to give a link instead.',
  places: 'Places',
  placesExample: 'No limit',
  leader: 'Led by',
  leaderExample: 'Optional',
} as const;

export const DATE_ERRORS = {
  starts: 'Choose a start later than now.',
  ends: `Choose an end after the start, at most ${MAX_SESSION_DAYS} days later.`,
  place: 'Give a place or an online link.',
  link: 'Start the link with https://',
  places: `Use a whole number from 1 to ${MAX_SESSION_PLACES.toLocaleString('en-US')}, or leave it empty.`,
  leader: 'Use up to 200 characters.',
} as const;

export const PEOPLE_COPY = {
  none: 'Nobody is signed up yet.',
  noneHere: 'None of your people are signed up.',
  waiting: 'Waiting',
  loading: 'Loading the people',
  unread: 'The people could not be loaded.',
  more: 'Show more',
  all: 'Mark everyone else present',
  joined: 'Joined online',
  past: 'Began the course again since. A mark here does not complete the lesson.',
  attendance: (name: string): string => `Attendance of ${name}`,
  changed: 'This changed meanwhile, so nothing was saved. This is how it is now.',
} as const;

export const UNMARKED = 'none';
export const MARKS: readonly { value: Attendance | typeof UNMARKED; label: string }[] = [
  { value: UNMARKED, label: 'Not marked' },
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'excused', label: 'Excused' },
];
export const markLabel = (mark: Attendance): string =>
  MARKS.find(({ value }) => value === mark)?.label ?? mark;

/** "3 of 8 signed up, 2 waiting". */
export function countText({ going, waiting, places }: SessionDate): string {
  const room = places === null ? '' : ` of ${places}`;
  return `${going}${room} signed up${waiting > 0 ? `, ${waiting} waiting` : ''}`;
}

/** Of a lesson that is removed. Null when it is not known how many people are signed up. */
export function signedUpText(count: number | null): string {
  const ends = 'Dates to come are canceled, also if you bring the lesson back.';
  if (count === null) {
    return `Anyone signed up for a date to come is told once you save. ${ends}`;
  }
  if (count === 0) {
    return `Nobody is signed up for a date to come. ${ends}`;
  }
  const people = count === 1 ? '1 person is' : `${count} people are`;
  return `${people} signed up for a date to come. They are told once you save. ${ends}`;
}

/** Of a lesson that is hidden, or a course that is unpublished. Null when it is not known. */
export function keptText(count: number | null): string {
  if (count === null) {
    return 'Anyone signed up for a date to come keeps their place, and is not told.';
  }
  if (count === 0) {
    return 'Nobody is signed up for a date to come.';
  }
  return count === 1
    ? '1 person is signed up for a date to come. They keep their place, and are not told.'
    : `${count} people are signed up for a date to come. They keep their place, and are not told.`;
}

export const whereText = ({ place, link, meetingRoom }: SessionDate): string =>
  [place, link !== null || meetingRoom ? 'Online' : null].filter(Boolean).join(', ');

/** By name, or by address for someone without one. */
export const personName = ({ name, email }: SessionPerson['learner']): string =>
  name ?? email ?? 'Name not given';
