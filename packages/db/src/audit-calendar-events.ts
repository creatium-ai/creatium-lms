import { type Deleted, deleted } from './audit-names.js';
import { fieldsOf } from './audit-roles.js';

const PARTS = ['title', 'time', 'where', 'note', 'audience'] as const;
export type CalendarEventPart = (typeof PARTS)[number];

/** What somebody did with an event of the company's calendar, never its words but a deleted title. */
export interface CalendarEventsAudit {
  'calendar_event.created': Record<string, never>;
  'calendar_event.changed': { changed: CalendarEventPart[] };
  'calendar_event.deleted': Deleted;
}

export const CALENDAR_EVENTS_DETAILS = {
  'calendar_event.created': (): Record<string, never> => ({}),
  'calendar_event.changed': fieldsOf(PARTS),
  'calendar_event.deleted': deleted,
};

const TARGET = 'calendar_event';
export const CALENDAR_EVENTS_TARGETS = {
  'calendar_event.created': TARGET,
  'calendar_event.changed': TARGET,
  'calendar_event.deleted': TARGET,
} as const;
