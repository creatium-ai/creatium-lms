import { MyCalendar, type MyCalendarEntry } from '@open-lms/contracts';
import { myComingEvents, myDueCourses, type Database } from '@open-lms/db';
import { dueDayOf } from '../calendar/due-day.js';
import { type Api } from '../http/route.js';
import { registerCalendarImportRoutes } from './calendar-import.js';
import { registerCalendarEventRoutes, withTimes } from './calendar-events.js';

const startOf = (entry: MyCalendarEntry): string =>
  entry.kind === 'due' ? entry.day : entry.startsAt;

/** The caller's own calendar: when their courses are due, and the events for them, in one list. */
function registerMyCalendarRoute(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/calendar',
    access: 'signed-in',
    response: MyCalendar,
    handler: async ({ principal: { id: userId, organisationId } }) => {
      const learner = { userId, organisationId };
      const [courses, events] = await Promise.all([
        myDueCourses(db(), learner),
        myComingEvents(db(), learner),
      ]);
      const due = courses.flatMap((course): MyCalendarEntry[] => {
        const day = dueDayOf(course);
        return day === null ? [] : [{ kind: 'due', id: course.id, title: course.title, day }];
      });
      const own = events.map(({ revision: _revision, ...event }): MyCalendarEntry => ({
        kind: 'event',
        ...withTimes(event),
      }));
      return {
        items: [...due, ...own].toSorted((a, b) => (startOf(a) < startOf(b) ? -1 : 1)),
      };
    },
  });
}

/** The events as they are planned, and the calendar of each person. */
export function registerCompanyCalendarRoutes(api: Api, db: () => Database): void {
  registerCalendarEventRoutes(api, db);
  registerCalendarImportRoutes(api, db);
  registerMyCalendarRoute(api, db);
}
