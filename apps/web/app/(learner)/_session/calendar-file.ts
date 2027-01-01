import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';

/** Where a date is as a file for a calendar. */
export const calendarFile = (attemptId: string, dateId: string): string =>
  forLms(`/learner-api/me/attempts/${attemptId}/sessions/${dateId}/calendar`, pageLms());
