import {
  type AuditEventsPage,
  type CompletionMark,
  type MyCourse,
  type MyPathDetail,
} from '@open-lms/contracts';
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
