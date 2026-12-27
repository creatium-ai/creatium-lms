import request from 'supertest';
import { openCourseWorld } from '../../course-file/__tests__/course-world.js';
import { asBytes, readZip } from '../read-zip.js';
import { type Actor } from '../world.js';
import { type NameKind, NAMES } from './names.js';

const OK = 300;

/** A request that has to work, or the company is not the one the tests are about. */
export async function sure<T = { id: string }>(
  by: Actor,
  ...[method, path, body]: Parameters<Actor['call']>
): Promise<T> {
  const res = await by.call(method, path, body);
  if (res.status >= OK) {
    throw new Error(`${method} ${path}: ${res.status} ${res.text}`);
  }
  return res.body as T;
}

/** What has one of the names, each made the way a page of the LMS makes it. */
export interface Named {
  person: string;
  team: string;
  group: string;
  course: string;
  path: string;
}

type World = Awaited<ReturnType<typeof openCourseWorld>>;
export type Company = World & { admin: Actor; named: Record<NameKind, Named> };

const LESSON = { type: 'link', url: 'https://learn.example.test/one' };

async function publishedCourse(admin: Actor, title: string): Promise<string> {
  const content = { kind: 'link', url: LESSON.url };
  const { id } = await sure(admin, 'post', '/courses', { title, content });
  await sure(admin, 'post', `/courses/${id}/publish`);
  return id;
}

/** A person in a team and a group, with a course and a learning path: all of them of one name. */
async function nameAll(admin: Actor, name: string, at: number): Promise<Named> {
  const email = `person-${at}@example.test`;
  const { id: person } = await sure(admin, 'post', '/people', { email, displayName: name });
  const { id: team } = await sure(admin, 'post', '/org-units', { name, kind: 'team' });
  await sure(admin, 'put', `/org-units/${team}/members/${person}`);
  const { id: group } = await sure(admin, 'post', '/groups', { name });
  await sure(admin, 'post', `/groups/${group}/members/add`, { personIds: [person] });
  const course = await publishedCourse(admin, name);
  await sure(admin, 'put', `/courses/${course}/enrolments/${person}`);
  const { id: path } = await sure(admin, 'post', '/learning-paths', { title: name });
  await sure(admin, 'put', `/learning-paths/${path}/courses`, { courseIds: [course] });
  const target = { kind: 'person', userId: person };
  await sure(admin, 'post', `/learning-paths/${path}/assignments`, {
    target,
    due: { kind: 'none' },
  });
  return { person, team, group, course, path };
}

export async function openCompany(): Promise<Company> {
  const w = await openCourseWorld();
  const admin = await w.actor(['admin']);
  const named: Partial<Record<NameKind, Named>> = {};
  for (const [at, [kind, name]] of NAMES.entries()) {
    named[kind] = await nameAll(admin, name, at);
  }
  return { ...w, admin, named: named as Company['named'] };
}

/** Every file that has something of one name in it, each as it comes from the LMS. */
export interface Files {
  learners: string;
  everyCourse: string;
  logOfPerson: string;
  logOfCourse: string;
  data: Record<string, string>;
  courseFile: Buffer;
}

async function csvOf(by: Actor, path: string, query: Record<string, string> = {}): Promise<string> {
  const { status, text } = await by.call('get', `${path}?${new URLSearchParams(query)}`);
  if (status !== 200) {
    throw new Error(`${path}: ${status} ${text}`);
  }
  return text;
}

/** The files of the ZIP with the data of one person. Each admin may take a few in a while. */
async function dataOf(c: Company, personId: string): Promise<Files['data']> {
  const { token } = await c.actor(['admin']);
  const { body } = await request(c.server)
    .get(`/people/${personId}/data-export`)
    .set('authorization', `Bearer ${token}`)
    .buffer(true)
    .parse(asBytes);
  return readZip(body as Buffer);
}

export async function filesOf(c: Company, kind: NameKind): Promise<Files> {
  const { admin } = c;
  const { person, team, course } = c.named[kind];
  const log = (subjectType: string, subjectId: string) =>
    csvOf(admin, '/audit-events/export', { subjectType, subjectId });
  return {
    learners: await csvOf(admin, `/progress/courses/${course}/learners/export`),
    everyCourse: await csvOf(admin, '/progress/learners/export', { unit: team }),
    logOfPerson: await log('person', person),
    logOfCourse: await log('course', course),
    data: await dataOf(c, person),
    courseFile: await c.download(admin, course),
  };
}
