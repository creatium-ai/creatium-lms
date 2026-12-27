import {
  type AuditEventsPage,
  type CompletionMark,
  type MyCourse,
  type MyPathDetail,
  type MyPaths,
  type PathLearners,
} from '@open-lms/contracts';
import request from 'supertest';
import { asBytes, readZip } from '../read-zip.js';
import { fileOf, read, told } from '../same-counts/places.js';
import { type Actor } from '../world.js';
import { type Company } from './company.js';

export interface Marked {
  c: Company;
  learner: Actor & { name: string };
  courseId: string;
  path: string;
}

type SaysDay = (marked: Marked) => Promise<string | undefined>;

const learnersPath = ({ courseId }: Marked): string => `/progress/courses/${courseId}/learners`;
const finishedIn = async ({ c, learner }: Marked, path: string) => {
  const rows = await fileOf(c.admin, path, {});
  return rows.find(({ Name }) => Name === learner.name)?.['Finished (UTC)'];
};

/**
 * What the page in a person's data says in the column "Completed" of their only course. They ask
 * for it themselves, as an admin may not take so many in a while.
 */
async function dataPageSays({ c, learner }: Marked): Promise<string | undefined> {
  const { body } = await request(c.server)
    .get('/me/data-export')
    .set('authorization', `Bearer ${learner.token}`)
    .buffer(true)
    .parse(asBytes);
  const page = (await readZip(body as Buffer))['index.html'];
  const [, table] = page.split('<h2>Enrollments</h2>');
  const [head, row] = [...table.matchAll(/<tr>(.*)<\/tr>/g)].map(([, cells]) =>
    [...cells.matchAll(/>([^<]*)<\/t[hd]>/g)].map(([, text]) => text),
  );
  return row[head.indexOf('Completed')];
}

/** Where the learner is told on which day a course was completed that was marked by hand. */
const FOR_THE_LEARNER: Record<string, SaysDay> = {
  'the courses of the learner': async ({ learner, courseId }) => {
    const { items } = await read<{ items: MyCourse[] }>(learner, '/me/courses');
    return items.find(({ course }) => course.id === courseId)?.completedDay;
  },
  'the page of the course': async ({ learner, courseId }) =>
    (await read<MyCourse>(learner, `/me/courses/${courseId}`)).completedDay,
  'the outline of the course': async ({ learner, courseId }) =>
    (await read<MyCourse>(learner, `/me/courses/${courseId}/outline`)).completedDay,
  'the learning path with it': async ({ learner, path }) =>
    (await read<MyPathDetail>(learner, `/me/learning-paths/${path}`)).courses[0].completedDay,
  'the learning path as a whole': async ({ learner, path }) =>
    (await read<MyPathDetail>(learner, `/me/learning-paths/${path}`)).completedDay,
  'the learning paths of the learner': async ({ learner, path }) => {
    const { items } = await read<MyPaths>(learner, '/me/learning-paths');
    return items.find(({ id }) => id === path)?.completedDay;
  },
  'the tool list_my_courses': async ({ c, learner, courseId }) => {
    const { items } = await told<{ items: MyCourse[] }>(c, learner, 'list_my_courses');
    return items.find(({ course }) => course.id === courseId)?.completedDay;
  },
  'the tool get_course': async ({ c, learner, courseId }) =>
    (await told<MyCourse>(c, learner, 'get_course', { courseId })).completedDay,
  'the tool get_my_progress': async ({ c, learner, courseId }) =>
    (await told<MyCourse>(c, learner, 'get_my_progress', { courseId })).completedDay,
};

type WithMark = { completionMark?: CompletionMark };

/** Where those who manage learning are. */
const FOR_MANAGERS: Record<string, SaysDay> = {
  'the People tab': async (m) => {
    const { items } = await read<{ items: (WithMark & { userId: string })[] }>(
      m.c.admin,
      learnersPath(m),
    );
    return items.find(({ userId }) => userId === m.learner.id)?.completionMark?.day;
  },
  'the page of the person': async ({ c, learner }) => {
    const { items } = await read<{ items: WithMark[] }>(
      c.admin,
      `/progress/people/${learner.id}/courses`,
    );
    return items[0].completionMark?.day;
  },
  'the tool list_course_learners': async ({ c, learner, courseId }) => {
    const { items } = await told<{ items: { id: string; completedDay?: string }[] }>(
      c,
      c.admin,
      'list_course_learners',
      { courseId },
    );
    return items.find(({ id }) => id === learner.id)?.completedDay;
  },
  'the tool get_person_progress': async ({ c, learner }) => {
    const { items } = await told<{ items: { completedDay?: string }[] }>(
      c,
      c.admin,
      'get_person_progress',
      { id: learner.id },
    );
    return items[0].completedDay;
  },
  'the people on the learning path': async ({ c, learner, path }) => {
    const { items } = await read<PathLearners>(
      c.admin,
      `/progress/learning-paths/${path}/learners`,
    );
    return items.find(({ userId }) => userId === learner.id)?.completedDay;
  },
  "the page in a person's data": dataPageSays,
  'the file of the course': (m) => finishedIn(m, `${learnersPath(m)}/export`),
  'the file of every course': (m) => finishedIn(m, '/progress/learners/export'),
  'the audit log': async ({ c, learner }) => {
    const { items } = await read<AuditEventsPage>(c.admin, '/audit-events', {
      subjectType: 'person',
      subjectId: learner.id,
      action: 'enrolment.marked_complete',
    });
    return items[0].details.day as string;
  },
};

export const MARK_PLACES = { ...FOR_THE_LEARNER, ...FOR_MANAGERS };
