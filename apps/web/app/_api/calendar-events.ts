import 'server-only';
import {
  CalendarEvent,
  CalendarEvents,
  MyCalendar,
  type CalendarEventsWhen,
  type ChangeCalendarEventBody,
  type NewCalendarEventBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi } from './call';

const EVENTS = '/calendar-events';
const one = (id: string): string => `${EVENTS}/${encodeURIComponent(id)}`;

/** When the signed-in person's courses are due, and the events for them. */
export const readMyCalendar = () =>
  callApi({ method: 'GET', path: '/me/calendar', shape: MyCalendar });

export const fetchEvents = (when: CalendarEventsWhen) =>
  callAdminApi({ path: EVENTS, query: { when }, shape: CalendarEvents });

export const createEvent = (body: NewCalendarEventBody) =>
  callAdminApi({ method: 'POST', path: EVENTS, body, shape: CalendarEvent });

export const changeEvent = (id: string, body: ChangeCalendarEventBody) =>
  callAdminApi({ method: 'PUT', path: one(id), body, shape: CalendarEvent });

export const deleteEvent = (id: string, revision: number) =>
  callAdminApi({
    method: 'DELETE',
    path: one(id),
    query: { revision: String(revision) },
    shape: z.null(),
  });
