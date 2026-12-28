import { eq } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { seedCourse, seedUnit } from '@open-lms/db/testing';
import { type Actor, type World } from '../world.js';
import { finish, sure } from './doings.js';
import { EVERYONE, GROUP, TEAMS, type Who } from './truth.js';

export async function seedUnits({ db, org }: World): Promise<Record<string, string>> {
  const North = await seedUnit(db, org, { name: 'North' });
  const South = await seedUnit(db, org, { name: 'South' });
  return {
    North,
    South,
    'South Desk': await seedUnit(db, org, { name: 'South Desk', parentId: South }),
  };
}

export async function seedPeople(w: World, units: Record<string, string>) {
  const people = {} as Record<Who, Actor>;
  for (const who of EVERYONE) {
    people[who] = await w.actor();
    const { id: userId } = people[who];
    await w.db.update(schema.users).set({ displayName: who }).where(eq(schema.users.id, userId));
    for (const team of TEAMS[who]) {
      const place = { organisationId: w.org, orgUnitId: units[team], userId };
      await w.db.insert(schema.orgUnitMembers).values(place);
    }
  }
  return people;
}

export async function seedGroup({ db, org }: World, people: Record<Who, Actor>): Promise<string> {
  const { groups, groupMembers } = schema;
  const [{ id: groupId }] = await db
    .insert(groups)
    .values({ organisationId: org, name: 'New hires' })
    .returning();
  const members = GROUP.map((who) => ({ organisationId: org, groupId, userId: people[who].id }));
  await db.insert(groupMembers).values(members);
  return groupId;
}

export async function managerOfNorth(w: World, orgUnitId: string): Promise<Actor> {
  const manager = await w.actor();
  const role = { organisationId: w.org, userId: manager.id, orgUnitId, role: 'manager' as const };
  await w.db.insert(schema.roleAssignments).values(role);
  return manager;
}

/** The control: a course of the same name, with one person who finished it. */
export async function otherCompany(w: World): Promise<Actor> {
  const elsewhere = await w.actor(['admin'], w.otherOrg);
  const learner = await w.actor([], w.otherOrg);
  const courseId = await seedCourse(w.db, w.otherOrg, { title: 'Safety' });
  await sure(elsewhere, 'put', `/courses/${courseId}/enrolments/${learner.id}`);
  await finish(learner, courseId);
  return elsewhere;
}
