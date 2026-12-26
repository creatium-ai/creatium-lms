import { CalendarLink, NewCalendarLink } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

const PATH = '/me/calendar-link';

export const readCalendarLink = (): Promise<ClientResult<CalendarLink>> =>
  callLearnerApi({ method: 'GET', path: PATH, shape: CalendarLink });

/** A new link for the person's calendar app, readable this once, in place of the one they saw. */
export const makeCalendarLink = (replaces: string | null): Promise<ClientResult<NewCalendarLink>> =>
  callLearnerApi({ method: 'POST', path: PATH, body: { replaces }, shape: NewCalendarLink });

export const endCalendarLink = (): Promise<ClientResult<CalendarLink>> =>
  callLearnerApi({ method: 'DELETE', path: PATH, shape: CalendarLink });
