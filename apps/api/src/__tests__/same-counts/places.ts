import {
  type CourseProgress,
  type LearnerStatus,
  type LearningSummary,
  type PersonCourseList,
  type PersonLearning,
  type ReportCourseList,
  type UnitProgressList,
} from '@open-lms/contracts';
import { ask } from '../../mcp/__tests__/ask.js';
import { type Actor } from '../world.js';
import { type Company } from './company.js';
import { sure } from './doings.js';
import { type CourseName } from './truth.js';

/** What a place says of one person in one course, or of one course or team, as text to compare. */
export type Said = string[];
type Query = Record<string, string>;

const address = (path: string, query: Query): string => `${path}?${new URLSearchParams(query)}`;
export const read = async <T>(by: Actor, path: string, query: Query = {}): Promise<T> =>
  (await sure(by, 'get', address(path, { ...query }))) as T;

/** What a tool answers this person. */
export async function told<T>(
  { server }: Pick<Company, 'server'>,
  by: Actor,
  tool: string,
  args: Query = {},
): Promise<T> {
  const { failed, text } = await ask(server, by.token, tool, args);
  if (failed) {
    throw new Error(`${tool}: ${text}`);
  }
  return JSON.parse(text) as T;
}

/** A line of a file, without the mark in front and with its quotes taken off. */
const cellsOf = (line: string): string[] => line.slice(1, -1).split('","');

export async function fileOf(by: Actor, path: string, query: Query): Promise<Query[]> {
  const { text, status } = await by.call('get', address(path, query));
  if (status !== 200) {
    throw new Error(`${path}: ${text}`);
  }
  const [head, ...lines] = text.replace('\ufeff', '').trimEnd().split('\r\n').map(cellsOf);
  return lines.map((cells) => Object.fromEntries(head.map((name, at) => [name, cells[at]])));
}

export type Counted = { learners: number; completed: number };
type Counts = Record<string, Counted>;
const byName = (rows: readonly (Counted & { name: string })[]): Counts =>
  Object.fromEntries(rows.map(({ name, learners, completed }) => [name, { learners, completed }]));

type Reads<T> = (c: Company, by: Actor, query: Query) => Promise<T>;

const coursesOf = ({ items }: Pick<ReportCourseList, 'items'>): Counts =>
  byName(items.map(({ title: name, learners, completed }) => ({ name, learners, completed })));

/** How many people have each course and completed it. */
export const COURSE_COUNTS: Record<string, Reads<Counts>> = {
  'the list of courses': async (_c, by, query) =>
    coursesOf(await read(by, '/progress/courses', query)),
  'the tool list_course_progress': async (c, by, query) =>
    coursesOf(await told(c, by, 'list_course_progress', query)),
};

const teamsOf = ({ items }: Pick<UnitProgressList, 'items'>): Counts =>
  byName(
    items.map(({ name, enrolments, completed }) => ({ name, learners: enrolments, completed })),
  );

/** The same for each team, at the top or right under one. */
export const TEAM_COUNTS: Record<string, Reads<Counts>> = {
  'the list of teams': async (_c, by, query) => teamsOf(await read(by, '/progress/units', query)),
  'the tool list_team_progress': async (c, by, query) =>
    teamsOf(await told(c, by, 'list_team_progress', query)),
};

export const SUMMARIES: Record<string, Reads<LearningSummary>> = {
  Totals: (_c, by, query) => read(by, '/progress/summary', query),
  'the tool get_progress_summary': (c, by, query) => told(c, by, 'get_progress_summary', query),
};

interface AskedLearners {
  by: Actor;
  course: CourseName;
  status: LearnerStatus;
  among?: Query;
}
type ListsLearners = (c: Company, asked: AskedLearners) => Promise<Said>;

const learnersPath = (c: Company, course: CourseName): string =>
  `/progress/courses/${c.courses[course]}/learners`;

const inFile = (rows: readonly Query[]): Said =>
  rows.map((row) => [row.Name, row.Status, row.Late].join(' | '));

/** The names in one course under one filter. */
export const LEARNER_LISTS: Record<string, ListsLearners> = {
  'the People tab': async (c, { by, course, status, among }) => {
    const query = { status, limit: '100', ...among };
    const { items } = await read<CourseProgress>(by, learnersPath(c, course), query);
    return items.map(({ displayName }) => displayName ?? '');
  },
  'the tool list_course_learners': async (c, { by, course, status, among }) => {
    const query = { courseId: c.courses[course], status, limit: '100', ...among };
    const { items } = await told<{ items: { name: string }[] }>(
      c,
      by,
      'list_course_learners',
      query,
    );
    return items.map(({ name }) => name);
  },
  'the file of the course': async (c, { by, course, status, among }) => {
    const rows = await fileOf(by, `${learnersPath(c, course)}/export`, { status, ...among });
    return rows.map(({ Name }) => Name);
  },
  'the file of every course': async (_c, { by, course, status, among }) => {
    const { unitId: unit, ...others } = among ?? {};
    const query = { status, ...others, ...(unit && { unit }) };
    const rows = await fileOf(by, '/progress/learners/export', query);
    return rows.filter(({ Course }) => Course === course).map(({ Name }) => Name);
  },
};

/** What the files say of each person: name, status and whether they are late. */
export const FILES: Record<string, (c: Company, course: CourseName) => Promise<Said>> = {
  'the file of the course': async (c, course) =>
    inFile(await fileOf(c.admin, `${learnersPath(c, course)}/export`, {})),
  'the file of every course': async (c, course) => {
    const rows = await fileOf(c.admin, '/progress/learners/export', {});
    return inFile(rows.filter(({ Course }) => Course === course));
  },
};

type HowFar = Pick<
  PersonCourseList['items'][number],
  'removedAt' | 'completedAt' | 'overdue' | 'attempt'
> & { course: { title: string } };

const howFar = ({ course, removedAt, completedAt, overdue, attempt }: HowFar): string =>
  [
    course.title,
    removedAt === null ? 'has it' : 'removed',
    completedAt === null ? 'not done' : 'done',
    overdue ? 'late' : 'in time',
    attempt === null ? 'unopened' : 'opened',
  ].join(' | ');

/** Every course of one person. */
export const PERSON_PAGES: Record<string, (c: Company, id: string) => Promise<Said>> = {
  'the page of a person': async (c, id) => {
    const { items } = await read<{ items: HowFar[] }>(c.admin, `/progress/people/${id}/courses`);
    return items.map(howFar);
  },
  'the tool get_person_progress': async (c, id) => {
    const { items } = await told<{ items: HowFar[] }>(c, c.admin, 'get_person_progress', { id });
    return items.map(howFar);
  },
};

type PersonNumbers = (
  c: Company,
  who: { id: string; team: string },
) => Promise<PersonLearning | null | undefined>;

interface Listed {
  id: string;
  learning: PersonLearning | null;
}

const oneOf = ({ items }: { items: Listed[] }, id: string) =>
  items.find((person) => person.id === id)?.learning;

/** The numbers beside a person. The members of a team are those of their first one. */
export const PERSON_NUMBERS: Record<string, PersonNumbers> = {
  'the page of a person': async (c, { id }) =>
    (await read<Listed>(c.admin, `/people/${id}`)).learning,
  'the list of people': async (c, { id }) =>
    oneOf(await read(c.admin, '/people', { limit: '100' }), id),
  'the members of a team': async (c, { id, team }) =>
    oneOf(await read(c.admin, `/org-units/${c.units[team]}/members`, { limit: '100' }), id),
};
