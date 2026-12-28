import {
  type MyCourse,
  type MyPath,
  type PathLearners,
  type PathReport,
  type PersonCourseList,
} from '@open-lms/contracts';
import { read, told, fileOf } from '../same-counts/places.js';
import { type Actor } from '../world.js';
import { type Company } from './company.js';

type Person = Actor & { name: string };

export interface Ending {
  c: Company;
  late: Person;
  /** Due for `late`, by hand. */
  dueCourse: string;
  /** Due for `late` as well. */
  path: string;
  closed: Person;
  /** The access of `closed` ends. */
  closingCourse: string;
}

type Says = (e: Ending) => Promise<boolean>;

const learnersPath = (courseId: string): string => `/progress/courses/${courseId}/learners`;
const csvOf = async (e: Ending, path: string, status: string) => {
  const rows = await fileOf(e.c.admin, path, { status });
  return rows.filter(({ Name }) => Name === e.late.name);
};

/** Where somebody is said to be late in a course, or not. */
export const SAYS_LATE: Record<string, Says> = {
  'the People tab, for those overdue': async ({ c, late, dueCourse }) => {
    const query = { status: 'late' };
    const { items } = await read<PathLearners>(c.admin, learnersPath(dueCourse), query);
    return items.some(({ userId }) => userId === late.id);
  },
  'the page of the person': async ({ c, late }) => {
    const { items } = await read<PersonCourseList>(c.admin, `/progress/people/${late.id}/courses`);
    return items.some(({ overdue }) => overdue);
  },
  'the tool list_course_learners': async ({ c, dueCourse }) => {
    const query = { courseId: dueCourse, status: 'late' };
    const { items } = await told<PathLearners>(c, c.admin, 'list_course_learners', query);
    return items.length > 0;
  },
  'the tool get_person_progress': async ({ c, late }) => {
    const query = { id: late.id };
    const { items } = await told<PersonCourseList>(c, c.admin, 'get_person_progress', query);
    return items.some(({ overdue }) => overdue);
  },
  'the file of the course': async (e) => {
    const rows = await csvOf(e, `${learnersPath(e.dueCourse)}/export`, 'all');
    return rows.some(({ Late }) => Late === 'Yes');
  },
  'the file of every course, for those overdue': async (e) =>
    (await csvOf(e, '/progress/learners/export', 'late')).length > 0,
  'the order of their own courses, the late one first': async ({ late, dueCourse }) => {
    const { items } = await read<{ items: MyCourse[] }>(late, '/me/courses');
    return items[0].course.id === dueCourse;
  },
  'their learning path': async ({ late }) => {
    const { items } = await read<{ items: MyPath[] }>(late, '/me/learning-paths');
    return items.some(({ overdue }) => overdue);
  },
  'the report of the path': async ({ c, path }) => {
    const { overdue } = await read<PathReport>(c.admin, `/progress/learning-paths/${path}`);
    return overdue > 0;
  },
};

const FORBIDDEN = 403;

/** Where a course is said to be closed for somebody, or acts so. */
export const SAYS_CLOSED: Record<string, Says> = {
  'the courses of the learner': async ({ closed }) => {
    const { items } = await read<{ items: MyCourse[] }>(closed, '/me/courses');
    return items[0].ended === true && items[0].countedAs === 'ended' && !items[0].available;
  },
  'the figures of the learner': async ({ closed }) =>
    (await read<{ ended: number }>(closed, '/me/progress')).ended === 1,
  'opening the course': async ({ closed, closingCourse }) => {
    const { status } = await closed.call('post', `/me/courses/${closingCourse}/launch`);
    return status >= FORBIDDEN;
  },
};
