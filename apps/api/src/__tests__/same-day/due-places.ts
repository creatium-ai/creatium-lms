import {
  type AuditEventsPage,
  type LearnerProgress,
  type MyCourse,
  type MyPath,
  type PathLearners,
} from '@open-lms/contracts';
import { queueReminders, schema, takeEmail, COURSE_DUE } from '@open-lms/db';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { readIcs } from '../../calendar/__tests__/read-ics.js';
import { writeReminder } from '../../reminders/write.js';
import { sure } from '../same-counts/doings.js';
import { fileOf, read, told } from '../same-counts/places.js';
import { type Actor } from '../world.js';
import { enrolmentPath, WEB, type Company } from './company.js';
import { dayOf } from './truth.js';

/** Who is asked about, and the courses: each is due on the day, and given in its own way. */
export interface Asked {
  c: Company;
  learner: Actor & { name: string };
  /** Courses with a due date of their own, by the way it was given. */
  courses: Record<string, string>;
  /** The learning path that is due. */
  path: string;
  /** The course of that path. */
  pathCourse: string;
  calendar: string;
}

type Days = Record<string, string | null | undefined>;

/** For each course, the day the place says. */
async function eachCourse(
  { courses }: Asked,
  dayIn: (courseId: string, title: string) => Promise<string | null | undefined>,
): Promise<Days> {
  const days: Days = {};
  for (const [title, id] of Object.entries(courses)) {
    days[title] = await dayIn(id, title);
  }
  return days;
}

type Due = { dueAt: string | null };
const dueDay = (found: Due | undefined): string | undefined =>
  found?.dueAt ? dayOf(found.dueAt) : undefined;

const learnersPath = (courseId: string): string => `/progress/courses/${courseId}/learners`;
const inCsv = (rows: readonly Record<string, string>[], { name }: { name: string }) =>
  rows.find(({ Name }) => Name === name);

/** Where the due date of a course is said. */
export const DUE_PLACES: Record<string, (asked: Asked) => Promise<Days>> = {
  'the courses of the learner': async (a) => {
    const { items } = await read<{ items: MyCourse[] }>(a.learner, '/me/courses');
    return eachCourse(a, async (id) => dueDay(items.find(({ course }) => course.id === id)));
  },
  'the page of the course': (a) =>
    eachCourse(a, async (id) => dueDay(await read<MyCourse>(a.learner, `/me/courses/${id}`))),
  'the outline of the course': (a) =>
    eachCourse(a, async (id) => dueDay(await read<Due>(a.learner, `/me/courses/${id}/outline`))),
  'the tool list_my_courses': async (a) => {
    const { items } = await told<{ items: MyCourse[] }>(a.c, a.learner, 'list_my_courses');
    return eachCourse(a, async (id) => dueDay(items.find(({ course }) => course.id === id)));
  },
  'the tool get_course': (a) =>
    eachCourse(a, async (courseId) =>
      dueDay(await told<MyCourse>(a.c, a.learner, 'get_course', { courseId })),
    ),
  'the People tab': (a) =>
    eachCourse(a, async (id) => {
      const { items } = await read<{ items: LearnerProgress[] }>(a.c.admin, learnersPath(id));
      return dueDay(items.find(({ userId }) => userId === a.learner.id));
    }),
  'the tool list_course_learners': (a) =>
    eachCourse(a, async (courseId) => {
      const { items } = await told<{ items: (Due & { id: string })[] }>(
        a.c,
        a.c.admin,
        'list_course_learners',
        { courseId },
      );
      return dueDay(items.find(({ id }) => id === a.learner.id));
    }),
  'the page of the person': async (a) => {
    const { items } = await read<{ items: (Due & { course: { id: string } })[] }>(
      a.c.admin,
      `/progress/people/${a.learner.id}/courses`,
    );
    return eachCourse(a, async (id) => dueDay(items.find(({ course }) => course.id === id)));
  },
  'the tool get_person_progress': async (a) => {
    const { items } = await told<{ items: (Due & { course: { id: string } })[] }>(
      a.c,
      a.c.admin,
      'get_person_progress',
      { id: a.learner.id },
    );
    return eachCourse(a, async (id) => dueDay(items.find(({ course }) => course.id === id)));
  },
  'the file of the course': (a) =>
    eachCourse(a, async (id) => {
      const rows = await fileOf(a.c.admin, `${learnersPath(id)}/export`, {});
      return inCsv(rows, a.learner)?.['Due (UTC)'];
    }),
  'the file of every course': async (a) => {
    const rows = await fileOf(a.c.admin, '/progress/learners/export', {});
    const theirs = rows.filter(({ Name }) => Name === a.learner.name);
    return eachCourse(
      a,
      async (_, title) => theirs.find(({ Course }) => Course === title)?.['Due (UTC)'],
    );
  },
  'the calendar page': async (a) => {
    const { items } = await read<{ items: { id: string; day?: string }[] }>(
      a.learner,
      '/me/calendar',
    );
    return eachCourse(a, (id) => Promise.resolve(items.find((item) => item.id === id)?.day));
  },
  'the calendar': async (a) => {
    const days = await inCalendar(a);
    return eachCourse(a, async (id) => days.get(id));
  },
};

const COMPACT = /^(\d{4})(\d{2})(\d{2})$/;

/** The day of each entry, by the id of its course. An entry is for a whole day. */
export async function inCalendar({ c, calendar }: Asked): Promise<Map<string, string>> {
  const { text } = await request(c.server).get(calendar);
  return new Map(
    readIcs(text).entries.map(({ uid, start }) => [
      uid.split('@')[0],
      start.replace(COMPACT, '$1-$2-$3'),
    ]),
  );
}

/** Where the due date of a learning path is said. */
export const PATH_PLACES: Record<string, (asked: Asked) => Promise<string | undefined>> = {
  'the learning paths of the learner': async ({ learner, path }) => {
    const { items } = await read<{ items: MyPath[] }>(learner, '/me/learning-paths');
    return dueDay(items.find(({ id }) => id === path));
  },
  'the page of the path': async ({ learner, path }) =>
    dueDay(await read<Due>(learner, `/me/learning-paths/${path}`)),
  'the page of the course in it': async ({ learner, pathCourse }) => {
    const { pathDueAt } = await read<MyCourse>(learner, `/me/courses/${pathCourse}`);
    return pathDueAt && dayOf(pathDueAt);
  },
  'the report of the path': async ({ c, learner, path }) => {
    const { items } = await read<PathLearners>(
      c.admin,
      `/progress/learning-paths/${path}/learners`,
    );
    return dueDay(items.find(({ userId }) => userId === learner.id));
  },
  'the calendar': async (asked) => (await inCalendar(asked)).get(asked.pathCourse),
};

const accessEnd = (found: { endsAt?: string | null } | undefined) =>
  found?.endsAt ? dayOf(found.endsAt) : undefined;

/** Where the last day of access to a course is said. */
export const ACCESS_PLACES: Record<
  string,
  (asked: Asked, courseId: string) => Promise<string | undefined>
> = {
  'the courses of the learner': async ({ learner }, courseId) => {
    const { items } = await read<{ items: MyCourse[] }>(learner, '/me/courses');
    return accessEnd(items.find(({ course }) => course.id === courseId));
  },
  'the page of the course': async ({ learner }, courseId) =>
    accessEnd(await read<MyCourse>(learner, `/me/courses/${courseId}`)),
  'the tool list_my_courses': async ({ c, learner }, courseId) => {
    const { items } = await told<{ items: MyCourse[] }>(c, learner, 'list_my_courses');
    return accessEnd(items.find(({ course }) => course.id === courseId));
  },
  'the People tab': async ({ c, learner }, courseId) => {
    const { items } = await read<{ items: LearnerProgress[] }>(c.admin, learnersPath(courseId));
    return accessEnd(items.find(({ userId }) => userId === learner.id));
  },
  'the tool list_course_learners': async ({ c, learner }, courseId) => {
    const { items } = await told<{ items: { id: string; endsAt: string }[] }>(
      c,
      c.admin,
      'list_course_learners',
      { courseId },
    );
    return accessEnd(items.find(({ id }) => id === learner.id));
  },
  'the audit log': async ({ c, learner }) => {
    const query = {
      subjectType: 'person',
      subjectId: learner.id,
      action: 'enrolment.end_changed',
    };
    const { items } = await read<AuditEventsPage>(c.admin, '/audit-events', query);
    return items.map(({ details }) => details.to as string | undefined).find(Boolean);
  },
};

export const accessEndsOn = ({ c, learner }: Asked, courseId: string, endsAt: string) =>
  sure(c.admin, 'patch', enrolmentPath(courseId, learner), { endsAt, endsAtWas: null });

/** The reminders as they are written when the LMS looks now, for the days around a due date. */
export async function remindersNow({ c }: Pick<Asked, 'c'>, lookedAt: Date): Promise<string[]> {
  const { dueReminderSettings: settings } = schema;
  const asked = { enabled: true, daysBefore: [1], daysAfter: [1], lookedAt };
  await c.db
    .insert(settings)
    .values({ organisationId: c.org, ...asked })
    .onConflictDoUpdate({ target: settings.organisationId, set: asked });
  await queueReminders(c.db, c.org, 0);
  const texts: string[] = [];
  const next = () => takeEmail(c.db, { kinds: [COURSE_DUE] });
  for (let email = await next(); email; email = await next()) {
    const mail = await writeReminder(WEB)(c.db, email);
    texts.push(mail?.text ?? 'nothing to say');
  }
  await c.db.execute(sql`delete from mail_queue`);
  return texts;
}
