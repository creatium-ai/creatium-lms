import { EnrolmentRuleSaved } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { pathCalls } from '../learning-paths.js';
import { sure } from '../same-counts/doings.js';
import { openWorld, type Actor, type World } from '../world.js';
import { itIs } from './clock.js';

export const WEB = 'https://learn.example.test';

export interface Company extends World {
  admin: Actor;
  /** Somebody with a name, as the files and lists have it. */
  person: (name: string) => Actor & { name: string };
}

/** A company that opened at this moment, with its people. */
export async function openCompany(moment: string, names: readonly string[]): Promise<Company> {
  itIs(moment);
  const w = await openWorld({ mcp: true, tokenLasts: '2y', invites: { webOrigin: WEB } });
  const people = new Map<string, Actor & { name: string }>();
  for (const name of names) {
    const actor = await w.actor();
    await w.db.update(schema.users).set({ displayName: name }).where(eq(schema.users.id, actor.id));
    people.set(name, { ...actor, name });
  }
  const person = (name: string) => people.get(name) as Actor & { name: string };
  return { ...w, admin: await w.actor(['admin']), person };
}

export const newCourse = (c: Company, title: string): Promise<string> =>
  seedCourse(c.db, c.org, { title });

export async function newGroup({ db, org }: Company, name: string): Promise<string> {
  const [{ id }] = await db.insert(schema.groups).values({ organisationId: org, name }).returning();
  return id;
}

export const join = (c: Company, groupId: string, { id }: Actor) =>
  sure(c.admin, 'post', `/groups/${groupId}/members/add`, { personIds: [id] });

export const enrolmentPath = (courseId: string, { id }: Actor): string =>
  `/courses/${courseId}/enrolments/${id}`;

/** Gives a group a course by a rule, and answers the id of the rule. */
export async function assignToGroup(c: Company, courseId: string, groupId: string, due: object) {
  const body = { target: { kind: 'group', groupId }, due };
  const saved = await sure(c.admin, 'post', `/courses/${courseId}/enrolment-rules`, body);
  return EnrolmentRuleSaved.parse(saved).id;
}

/** Gives a group a learning path of one course, and answers the id of the path. */
export async function assignPath(c: Company, courseId: string, groupId: string, due: object) {
  const paths = pathCalls(c, c.admin);
  const pathId = await paths.path([courseId], `Path of ${courseId}`);
  await paths.give(pathId, { kind: 'group', groupId }, due);
  return pathId;
}

export const fixed = (at: string) => ({ kind: 'fixed', at });
