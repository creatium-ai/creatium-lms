import { endCalendarLink, makeCalendarLink } from '../../../_api/calendar-link';
import { learnerRoute } from '../../learner-route';

export const POST = learnerRoute(() => makeCalendarLink());

export const DELETE = learnerRoute(() => endCalendarLink());
