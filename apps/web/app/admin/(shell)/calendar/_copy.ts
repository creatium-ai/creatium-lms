import {
  CALENDAR_EVENT_LIMITS as MAX,
  type CalendarEvent,
  type CalendarEventsWhen,
} from '@open-lms/contracts';
import { daysText } from '../../../_ui/event-time';
import { timeText, zoneText } from '../../../_ui/session-time';

export const CALENDAR_PATH = '/admin/calendar';
export const LEAD = 'Your own events. People see them beside the days their courses are due.';
/** What could not be read, in the plural. */
export const ROWS = 'events';
export const ADD = 'Add an event';
export const IMPORT = 'Import a file';
export const FULL = `You can have up to ${MAX.coming} events to come.`;
export const TABS = [
  { key: 'coming', label: 'Coming up', path: CALENDAR_PATH },
  { key: 'past', label: 'Past', path: `${CALENDAR_PATH}?when=past` },
] as const;
export const EMPTY: Readonly<Record<CalendarEventsWhen, { title: string; body: string }>> = {
  coming: { title: 'No events yet', body: 'Add one, such as a town hall or a holiday.' },
  past: { title: 'No past events', body: 'Events move here once they are over.' },
};
/** What stands under a list that is full. */
export const FOOT: Readonly<Record<CalendarEventsWhen, string>> = {
  coming: FULL,
  past: `The newest ${MAX.past} are shown.`,
};
export const LINK = 'Link';
export const CHANGE = 'Change';

type When = Pick<CalendarEvent, 'allDay' | 'startsAt' | 'endsAt' | 'timeZone'>;
export const whenText = (event: When): string =>
  event.allDay
    ? daysText(event)
    : `${timeText(event, event.timeZone)} (${zoneText(event.timeZone)})`;

export function forText({ audience }: CalendarEvent): string {
  if (audience.kind === 'everyone') {
    return 'For everyone';
  }
  if (audience.kind === 'course') {
    return `For people on ${audience.course.name}`;
  }
  const names = [...audience.groups, ...audience.units].map(({ name }) => name);
  return names.length === 0 ? 'For nobody: its groups were deleted' : `For ${names.join(', ')}`;
}

export const FORM = {
  title: 'Title',
  titleExample: 'Town hall',
  allDay: 'Whole day',
  starts: 'Starts',
  ends: 'Ends',
  first: 'First day',
  last: 'Last day',
  zone: 'Time zone',
  zoneSearch: 'Search time zones',
  place: 'Place',
  placeExample: 'Room 4, or leave empty',
  link: 'Link',
  linkExample: 'https://',
  note: 'Note',
  noteExample: 'What to know or bring',
  who: 'Who it is for',
  whoOptions: [
    { value: 'everyone', label: 'Everyone' },
    { value: 'chosen', label: 'Groups and teams' },
    { value: 'course', label: 'People on a course' },
  ],
  course: 'People on this course',
  chosen: 'Chosen groups and teams',
  take: 'Remove',
  add: 'Add',
  save: 'Save',
  saving: 'Saving',
  cancel: 'Cancel',
} as const;
export const takeText = (name: string): string => `${FORM.take} ${name}`;

export const WRONG = {
  title: `Give it a title of up to ${MAX.title} characters.`,
  starts: 'Choose a start.',
  skipped: 'The clocks skip this time on that day. Choose another one.',
  ends: 'Choose an end after the start.',
  long: `An event lasts up to ${MAX.days} days.`,
  place: `Use up to ${MAX.place} characters.`,
  link: 'Give a full address that starts with https://',
  note: `Use up to ${MAX.note} characters.`,
  who: 'Choose who it is for.',
  chosen: 'Choose at least one group or team.',
  tooMany: `Choose up to ${MAX.chosen} groups and teams.`,
  course: 'Choose a course.',
} as const;

export const REMOVE = {
  button: 'Delete',
  title: 'Delete this event?',
  message: 'It goes away for everyone, also in the calendars they linked.',
} as const;

export const SAID = {
  added: 'Your event was added.',
  saved: 'Saved.',
  deleted: 'The event was deleted.',
} as const;
