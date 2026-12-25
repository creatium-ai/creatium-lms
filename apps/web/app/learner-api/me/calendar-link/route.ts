import { endCalendarLink, makeCalendarLink, readCalendarLink } from '../../../_api/calendar-link';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute(() => readCalendarLink());

export const POST = learnerRoute(({ body }) => makeCalendarLink(body), { body: true });

export const DELETE = learnerRoute(() => endCalendarLink());
