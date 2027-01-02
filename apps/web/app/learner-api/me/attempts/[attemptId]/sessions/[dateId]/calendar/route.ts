import { readSessionCalendar } from '../../../../../../../_api/my-sessions';
import { learnerCalendar } from '../../../../../../learner-route';

export const GET = learnerCalendar<{ attemptId: string; dateId: string }>((date) =>
  readSessionCalendar(date),
);
