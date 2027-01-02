import { type PeoplePolicy } from '../people/types.js';

export type EventAudience =
  | { kind: 'everyone' }
  | { kind: 'chosen'; groupIds: string[]; unitIds: string[] }
  | { kind: 'course'; courseId: string };

/** When it is, what it is and where. */
export interface EventWords {
  title: string;
  allDay: boolean;
  startsAt: Date;
  endsAt: Date;
  place: string | null;
  link: string | null;
  note: string | null;
}

export interface NewCalendarEvent extends EventWords {
  timeZone: string;
  audience: EventAudience;
}

interface Named {
  id: string;
  name: string;
}
export interface CalendarEventRow extends EventWords {
  id: string;
  timeZone: string;
  revision: number;
  audience:
    | { kind: 'everyone' }
    /** Both are empty once all of them were deleted: nobody sees it then. */
    | { kind: 'chosen'; groups: Named[]; units: Named[] }
    | { kind: 'course'; course: Named };
}

export type MyEventRow = EventWords & { id: string; revision: number };

/** Who may plan events at all, and who may plan them for more than the people of one course. */
export interface EventRights {
  plan: PeoplePolicy;
  planForAll: PeoplePolicy['mayAct'];
}

/** What of a company's events a person plans: all of them, or those of courses alone. */
export interface EventScope {
  organisationId: string;
  all: boolean;
}

/**
 * `changed`: somebody else changed it meanwhile. `no_audience`: a group, team or course of it is
 * not there. `ask_audience`: it was not said who new events are for. `made_otherwise`: the same try had made another one.
 */
export type CalendarEventRefusal =
  | 'not_allowed'
  | 'not_found'
  | 'no_audience'
  | 'too_many'
  | 'made_otherwise'
  | 'changed'
  | 'busy'
  | 'ask_audience';
export interface CalendarEventRefused {
  ok: false;
  refused: CalendarEventRefusal;
}
export type CalendarEventOutcome = { ok: true; event: CalendarEventRow } | CalendarEventRefused;

/** One event of a file, or one time of an event that repeats. */
export interface ImportedEvent extends EventWords {
  timeZone: string;
  /** The name of the event in its file, made short. */
  uid: string;
  /** Which time of a repeated event. Empty for one that does not repeat. */
  part: string;
  /** Of all that the file says about it. */
  hash: string;
}

export interface ImportedFile {
  events: readonly ImportedEvent[];
  /** The events that the file tells all of. What is here of them and not in the file goes away. */
  whole: readonly string[];
  /** Whether the file has this time of an event as over. Such a time never goes away. */
  isOver: (one: Pick<ImportedEvent, 'uid' | 'part'>) => boolean;
}

/** An event that a file adds, changes or takes away. Others are here already. */
export interface ImportStep {
  state: 'new' | 'changed' | 'gone';
  event: EventWords & { timeZone: string };
}
export interface ImportPlan {
  /** Of all that it would do. It is another one once the calendar was changed. */
  key: string;
  /**
   * `following`: of the new ones, those of an event that is here already, for the same people.
   * `hidden`: of all in the file, those here that no one sees, as their course was deleted.
   */
  counts: Record<ImportStep['state'] | 'same' | 'following' | 'hidden', number>;
  /** The titles of events here whose new times somebody has to say who they are for. */
  unclear: string[];
  steps: ImportStep[];
}
