import { and, eq, sql } from 'drizzle-orm';
import { EnrolmentRuleSaved } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { deactivate, seedCourse } from '@open-lms/db/testing';
import { pathCalls, toPerson } from '../learning-paths.js';
import { openWorld, type Actor, type World } from '../world.js';
import {
  finish,
  finishTool,
  open,
  packageCourse,
  passThenFail,
  sure,
  toolCourse,
} from './doings.js';
import { managerOfNorth, otherCompany, seedGroup, seedPeople, seedUnits } from './seeds.js';
import { type CourseName, DEACTIVATED, type Who } from './truth.js';

const DAY_MS = 86_400_000;
const inDays = (days: number): Date => new Date(Date.now() + days * DAY_MS);
/** Marked for this day: not in the last 30 days, and in the 30 before those. */
export const MARKED_DAY = inDays(-45).toISOString().slice(0, 'YYYY-MM-DD'.length);
const MARK = { day: MARKED_DAY, reason: 'Done in the classroom' };

export interface Company extends World {
  admin: Actor;
  /** Manages North, and nothing else. */
  ofNorth: Actor;
  /** Admin of the other company. */
  elsewhere: Actor;
  people: Record<Who, Actor>;
  courses: Record<CourseName, string>;
  units: Record<string, string>;
  group: string;
  path: string;
}

type Built = Omit<Company, 'path' | 'elsewhere' | 'ofNorth'>;

const enrolmentPath = (c: Built, who: Who, course: CourseName) =>
  `/courses/${c.courses[course]}/enrolments/${c.people[who].id}`;
const enrol = (c: Built, who: Who, course: CourseName = 'Safety', days: object = {}) =>
  sure(c.admin, 'put', enrolmentPath(c, who, course), days);
const mark = (c: Built, who: Who, course: CourseName = 'Safety') =>
  sure(c.admin, 'put', `${enrolmentPath(c, who, course)}/completion`, MARK);
const undo = (c: Built, who: Who, course: CourseName = 'Safety') =>
  sure(c.admin, 'delete', `${enrolmentPath(c, who, course)}/completion`, {});

/** Nobody may be given a day that has passed, so it passes in the table. */
async function letPass(
  c: Built,
  who: Who,
  days: Partial<Record<'dueAt' | 'endsAt', Date>>,
  course: CourseName = 'Safety',
): Promise<void> {
  const { enrolments } = schema;
  const isTheirs = eq(enrolments.userId, c.people[who].id);
  await c.db
    .update(enrolments)
    .set(days)
    .where(and(isTheirs, eq(enrolments.courseId, c.courses[course])));
}

async function byThemselves(c: Built): Promise<void> {
  const { people, courses } = c;
  const days = { due: { kind: 'fixed', at: inDays(5).toISOString() } };
  await enrol(c, 'Nia', 'Safety', days);
  for (const who of ['Bea', 'Fin', 'Ivo', 'Rem', 'Bak', 'Dea'] as const) {
    await enrol(c, who);
  }
  await open(people.Bea, courses.Safety);
  await finish(people.Fin, courses.Safety);
  await open(people.Fin, courses.Safety);
  for (const who of ['Rem', 'Bak'] as const) {
    await finish(people[who], courses.Safety);
    await sure(c.admin, 'delete', enrolmentPath(c, who, 'Safety'));
  }
  await enrol(c, 'Bak');
  await finish(people.Dea, courses.Safety);
}

async function byHand(c: Built): Promise<void> {
  for (const who of ['Mar', 'Una'] as const) {
    await enrol(c, who);
    await mark(c, who);
  }
  await undo(c, 'Una');
  await mark(c, 'Ivo');
  await finish(c.people.Ivo, c.courses.Safety);
  await undo(c, 'Ivo');
}

async function pastTheirDays(c: Built): Promise<void> {
  for (const who of ['Lat', 'Ola', 'Edi', 'Rex', 'Dee'] as const) {
    await enrol(c, who);
  }
  await open(c.people.Ola, c.courses.Safety);
  await letPass(c, 'Lat', { dueAt: inDays(-3) });
  await letPass(c, 'Ola', { dueAt: inDays(-3), endsAt: inDays(-1) });
  await letPass(c, 'Edi', { endsAt: inDays(-1) });
  await letPass(c, 'Dee', { dueAt: inDays(-3) });
  await letPass(c, 'Rex', { dueAt: inDays(-3) });
  await sure(c.admin, 'delete', enrolmentPath(c, 'Rex', 'Safety'));
}

/** A rule for the group, whose people have had the course long enough to be late in it. */
async function byGroup(c: Built): Promise<void> {
  const rule = { target: { kind: 'group', groupId: c.group }, due: { kind: 'relative', days: 1 } };
  const saved = await sure(c.admin, 'post', `/courses/${c.courses.Safety}/enrolment-rules`, rule);
  const { enrolmentRuleCoverage } = schema;
  await c.db
    .update(enrolmentRuleCoverage)
    .set({ since: sql`now() - interval '9 days'` })
    .where(eq(enrolmentRuleCoverage.ruleId, EnrolmentRuleSaved.parse(saved).id));
}

async function afterAnother(c: Built): Promise<void> {
  const target = { kind: 'course', afterCourseId: c.courses.Basics };
  await sure(c.admin, 'post', `/courses/${c.courses.Safety}/enrolment-rules`, { target });
  await enrol(c, 'Aft', 'Basics');
  await finish(c.people.Aft, c.courses.Basics);
  await enrol(c, 'Tak', 'Basics');
  await mark(c, 'Tak', 'Basics');
  await undo(c, 'Tak', 'Basics');
}

/** A path with Safety whose day has passed, for three people: one of them is deactivated later. */
async function byPath(c: Built): Promise<string> {
  const to = pathCalls(c, c.admin);
  const path = await to.path([c.courses.Safety], 'First weeks');
  for (const who of ['Pat', 'Fin', 'Dea'] as const) {
    await to.letDuePass(await to.give(path, toPerson(c.people[who].id)));
  }
  return path;
}

async function otherContent(c: Built, tool: Awaited<ReturnType<typeof toolCourse>>) {
  await enrol(c, 'Rey', 'Quiz');
  await passThenFail(c, c.people.Rey, c.courses.Quiz);
  await enrol(c, 'Bea', 'Tool');
  await finishTool(c, c.people.Bea, tool);
}

/** One course that was deleted and brought back, and one that was published and is not now. */
async function comeAndGone(c: Built): Promise<void> {
  const [back, hidden] = [c.courses['Brought back'], c.courses['Made hidden']];
  await sure(c.admin, 'delete', `/courses/${back}`);
  await sure(c.admin, 'post', `/deleted-courses/${back}/restore`);
  await sure(c.admin, 'post', `/courses/${back}/publish`);
  await enrol(c, 'Nia', 'Brought back');
  await enrol(c, 'Fin', 'Made hidden');
  await finish(c.people.Fin, hidden);
  await enrol(c, 'Nia', 'Made hidden');
  await letPass(c, 'Nia', { dueAt: inDays(-3) }, 'Made hidden');
  await sure(c.admin, 'post', `/courses/${hidden}/unpublish`);
}

/** Everything in it is done over the API where the API can do it, by the features themselves. */
export async function openCompany(): Promise<Company> {
  const w = await openWorld({ mcp: true });
  const units = await seedUnits(w);
  const people = await seedPeople(w, units);
  const link = (title: string) => seedCourse(w.db, w.org, { title });
  const tool = await toolCourse(w, 'Tool');
  const courses = {
    Basics: await link('Basics'),
    Safety: await link('Safety'),
    Quiz: await packageCourse(w, 'Quiz'),
    Tool: tool.courseId,
    'Brought back': await link('Brought back'),
    'Made hidden': await link('Made hidden'),
  };
  const group = await seedGroup(w, people);
  const c: Built = { ...w, admin: await w.actor(['admin']), people, courses, units, group };
  await byThemselves(c);
  await byHand(c);
  await pastTheirDays(c);
  await byGroup(c);
  await afterAnother(c);
  const path = await byPath(c);
  await otherContent(c, tool);
  await comeAndGone(c);
  for (const who of DEACTIVATED) {
    await deactivate(w.db, people[who].id);
  }
  const ofNorth = await managerOfNorth(w, units.North);
  return { ...c, path, ofNorth, elsewhere: await otherCompany(w) };
}
