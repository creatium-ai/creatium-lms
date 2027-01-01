import {
  CALENDAR_ASK_AUDIENCE,
  CALENDAR_CHANGED_SINCE,
  CALENDAR_EVENT_LIMITS,
  CALENDAR_IMPORT_LIMITS,
  type CalendarFileProblem,
  type CalendarImportCheck,
  type CalendarImportDone,
  type CalendarImportState,
  type CalendarLeftOut,
} from '@open-lms/contracts';
import { eventReason, type EventReason } from '../_reasons';

const MEGABYTE = 1024 * 1024;

export const TITLE = 'Import events';
export const FILE_LABEL = 'Calendar file';
export const FILE_HINT =
  'An .ics file, as Google Calendar, Outlook and Apple Calendar save it. Repeated events come in for the next 12 months.';
export const DROP_HERE = 'Drop your file here, or';
export const CHOOSE_FILE = 'Choose a file';
export const NOT_ICS = 'Choose a file that ends in .ics';
export const TOO_BIG = `The file is larger than ${CALENDAR_IMPORT_LIMITS.bytes / MEGABYTE} MB. Export fewer events and try again.`;
export const CHECKING = 'Reading your file';

export const CANCEL = 'Cancel';
export const CLOSE = 'Close';
export const OTHER_FILE = 'Choose another file';
export const IMPORT = 'Import';
export const IMPORTING = 'Importing';

export const STATES: Readonly<Record<CalendarImportState, string>> = {
  new: 'New',
  changed: 'Changed',
  gone: 'Goes away',
};
export const CHANGES = 'What changes';
export const LEFT_OUT = 'Not imported';
export const KEEPS = 'Events that are here already keep who they are for.';
export const followingText = (count: number): string =>
  count === 1
    ? '1 new time is for the same people as the rest of its event.'
    : `${count} new times are for the same people as the rest of their events.`;
/** Their times here are for different people, or for a deleted course. */
export function unclearText({ count, titles }: CalendarImportCheck['unclear']): string {
  const names = `${titles.join(', ')}${count > titles.length ? ' and more' : ''}`;
  return `It is not clear who the new times are for: ${names}. Choose who the new events are for.`;
}
export const NOTHING = 'Nothing in this file is new, so there is nothing to import.';
/** "Goes away: 12. New: 3." Each with its number, as a long list shows only its start. */
export const countsText = (counts: CalendarImportDone): string =>
  (['gone', 'changed', 'new'] as const)
    .filter((state) => counts[state] > 0)
    .map((state) => `${STATES[state]}: ${counts[state]}.`)
    .join(' ');
export const hiddenText = (count: number): string =>
  count === 1
    ? '1 event of this file belongs to a deleted course, so nobody sees it.'
    : `${count} events of this file belong to deleted courses, so nobody sees them.`;
export const sameText = (count: number): string =>
  count === 1 ? '1 event is here already.' : `${count} events are here already.`;
export const moreText = (count: number): string => `And ${count} more.`;

const REASONS: Readonly<Record<CalendarLeftOut, string>> = {
  over: 'Already over',
  canceled: 'Canceled',
  private: 'Marked as private',
  no_title: 'No title',
  no_end: 'No end time',
  too_long: `Longer than ${CALENDAR_EVENT_LIMITS.days} days`,
  time: 'A date that cannot be read',
  zone: 'A time zone that is not known',
  repeats: 'Repeats in a way that cannot be read',
};
/** "Already over (3): Town hall, Picnic and more". */
export function leftOutText({ reason, count, titles }: CalendarImportCheck['leftOut'][number]) {
  const names = titles.length > 0 ? `: ${titles.join(', ')}` : '';
  const more = names !== '' && count > titles.length ? ' and more' : '';
  return `${REASONS[reason]} (${count})${names}${more}`;
}

export function doneText({ new: added, changed, gone }: CalendarImportDone): string {
  const parts = [
    [added, 'added'],
    [changed, 'changed'],
    [gone, 'removed'],
  ].filter(([count]) => count !== 0);
  return `Your file was imported: ${parts.map((part) => part.join(' ')).join(', ')}.`;
}

const FILE: Readonly<Record<CalendarFileProblem, string>> = {
  'file.not_calendar': 'This is not a calendar file, or a part of it is missing. Export it again.',
  'file.own': 'This file comes from your own LMS, so its events are here already.',
  'file.too_many': `The file has more than ${CALENDAR_EVENT_LIMITS.coming} events to come. Export fewer and try again.`,
  'file.too_much': 'The file has too many events to read. Export a shorter time and try again.',
};
const OTHER: Readonly<Record<string, string>> = {
  ...FILE,
  limit: `With this file you would have more than ${CALENDAR_EVENT_LIMITS.coming} events to come. Nothing was imported.`,
  'body.audience': eventReason('no_audience', null),
  [CALENDAR_ASK_AUDIENCE]: 'Choose who the new events are for.',
  [CALENDAR_CHANGED_SINCE]: 'The calendar changed meanwhile. Look at the list again.',
};
const CODES: Readonly<Record<string, EventReason>> = {
  unauthenticated: 'signed_out',
  forbidden: 'not_allowed',
  conflict: 'busy',
  unreachable: 'unreachable',
};
const NO_ANSWER = 'No answer came. Press Import again: nothing comes in twice.';
const UNREADABLE = 'The file cannot be read any more. Choose it again.';

interface Problem {
  code: string;
  problems: readonly string[];
}

/** Why a file was not read or imported. */
export function problemText({ code, problems }: Problem, isImport: boolean): string {
  const named = problems.flatMap((path) => OTHER[path] ?? [])[0];
  if (named !== undefined) {
    return named;
  }
  if (code === 'payload_too_large') {
    return TOO_BIG;
  }
  if (code === 'file_unreadable') {
    return UNREADABLE;
  }
  const isLost = code === 'unreachable' || code === 'unexpected';
  return isImport && isLost ? NO_ANSWER : eventReason(CODES[code] ?? 'failed', null);
}
