import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedGroup } from '../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { type UnitScope, wholeOrganisation } from '../../unit-scope.js';
import { listCourseLearners, type CourseLearnersRequest } from '../lists.js';

const PAST = new Date('2026-01-10T00:00:00Z');

let t: OpenTestDb;
let org: string;
let course: string;
let everyone: UnitScope;
const units: Record<string, string> = {};
const groups: Record<string, string> = {};
const people: Record<string, string> = {};

interface Place {
  units?: string[];
  groups?: string[];
  late?: boolean;
  /** False for someone who is not in the course. */
  learns?: boolean;
}
/** Sales has North below it, and North has Leeds. Support is beside Sales. */
const PEOPLE: Readonly<Record<string, Place>> = {
  Ada: { units: ['Sales'], groups: ['March class'], late: true },
  Bo: { units: ['Leeds', 'North'], groups: ['March class'] },
  Cy: { units: ['Support'], groups: ['March class', 'Night shift'], late: true },
  Dee: { groups: ['Night shift'] },
  Eve: { units: ['Leeds'] },
  'Not in the course': { units: ['Leeds'], groups: ['March class'], learns: false },
};

async function add([displayName, is]: [string, Place]) {
  const userId = await seedPerson(t.db, org, { displayName, status: 'active' });
  people[displayName] = userId;
  const [inUnits, inGroups] = [is.units ?? [], is.groups ?? []];
  for (const unit of inUnits) {
    await t.db
      .insert(schema.orgUnitMembers)
      .values({ organisationId: org, orgUnitId: units[unit], userId, source: 'manual' });
  }
  for (const group of inGroups) {
    await t.db
      .insert(schema.groupMembers)
      .values({ organisationId: org, groupId: groups[group], userId });
  }
  if (is.learns !== false) {
    await t.db
      .insert(schema.enrolments)
      .values({ organisationId: org, courseId: course, userId, dueAt: is.late ? PAST : null });
  }
}

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  everyone = wholeOrganisation(org);
  course = await seedCourse(t.db, org);
  units.Sales = await seedUnit(t.db, org, { name: 'Sales' });
  units.North = await seedUnit(t.db, org, { name: 'North', parentId: units.Sales });
  units.Leeds = await seedUnit(t.db, org, { name: 'Leeds', parentId: units.North });
  units.Support = await seedUnit(t.db, org, { name: 'Support' });
  for (const name of ['March class', 'Night shift', 'Empty']) {
    groups[name] = await seedGroup(t.db, org, { name });
  }
  for (const person of Object.entries(PEOPLE)) {
    await add(person);
  }
});
afterAll(() => t.close());

async function names(asked: Partial<CourseLearnersRequest>): Promise<(string | null)[]> {
  const page = await listCourseLearners(t.db, {
    scope: everyone,
    courseId: course,
    limit: 50,
    ...asked,
  });
  return page!.items.map(({ displayName }) => displayName);
}
const over = (...held: string[]): UnitScope => ({
  organisationId: org,
  units: held.map((name) => units[name]),
});

describe('the learners of a course in one team', () => {
  it('are those of the team and of the teams below it, each once', async () => {
    expect(await names({ unitId: units.Sales })).toEqual(['Ada', 'Bo', 'Eve']);
    expect(await names({ unitId: units.Leeds })).toEqual(['Bo', 'Eve']);
  });

  it('are nobody for a team the reader may not see', async () => {
    expect(await names({ scope: over('North'), unitId: units.Support })).toEqual([]);
    expect(await names({ scope: over('North'), unitId: units.Sales })).toEqual([]);
    expect(await names({ scope: over('Sales'), unitId: units.North })).toEqual(['Bo', 'Eve']);
  });
});

// A team can change after the caller was let in and before the people are read, so the read itself
// has to leave them out.
describe('the learners in a team that changes in between', () => {
  const learners = async (userId: string, parentId: string) => {
    const unitId = await seedUnit(t.db, org, { name: 'Moving', parentId });
    await t.db
      .insert(schema.orgUnitMembers)
      .values({ organisationId: org, orgUnitId: unitId, userId, source: 'manual' });
    return unitId;
  };

  it('are nobody once the team left the teams of the reader', async () => {
    const unitId = await learners(people.Dee, units.North);
    expect(await names({ scope: over('North'), unitId })).toEqual(['Dee']);
    const cursor = await listCourseLearners(t.db, {
      scope: over('North'),
      courseId: course,
      limit: 1,
    });
    await t.db
      .update(schema.orgUnits)
      .set({ parentId: units.Support })
      .where(eq(schema.orgUnits.id, unitId));
    expect(await names({ scope: over('North'), unitId })).toEqual([]);
    expect(await names({ scope: over('North'), unitId, after: cursor!.next! })).toEqual([]);
    expect(await names({ unitId })).toEqual(['Dee']);
    await t.db.delete(schema.orgUnits).where(eq(schema.orgUnits.id, unitId));
  });

  it('are nobody once the team is deleted, also for who sees everyone', async () => {
    const unitId = await learners(people.Dee, units.North);
    await t.db.delete(schema.orgUnits).where(eq(schema.orgUnits.id, unitId));
    expect(await names({ unitId })).toEqual([]);
    expect(await names({ scope: over('North'), unitId })).toEqual([]);
  });
});

describe('the learners of a course in one group', () => {
  it('are the people of the group who are in the course', async () => {
    expect(await names({ groupId: groups['March class'] })).toEqual(['Ada', 'Bo', 'Cy']);
    expect(await names({ groupId: groups['Night shift'] })).toEqual(['Cy', 'Dee']);
    expect(await names({ groupId: groups.Empty })).toEqual([]);
  });

  it('are once each, also when two sources put them in the group', async () => {
    await t.db.insert(schema.groupMembers).values({
      organisationId: org,
      groupId: groups['March class'],
      userId: people.Ada,
      source: 'sync',
      sourceId: 'hr',
    });
    expect(await names({ groupId: groups['March class'] })).toEqual(['Ada', 'Bo', 'Cy']);
  });

  it('are within the teams of the reader, never more', async () => {
    const groupId = groups['March class'];
    expect(await names({ scope: over('North'), groupId })).toEqual(['Bo']);
    expect(await names({ scope: over('Support'), groupId })).toEqual(['Cy']);
  });

  it('are narrowed by how they stand, and read page by page', async () => {
    const groupId = groups['March class'];
    expect(await names({ groupId, status: 'late' })).toEqual(['Ada', 'Cy']);
    const asked = { scope: everyone, courseId: course, groupId, limit: 2 };
    const first = await listCourseLearners(t.db, asked);
    expect(first!.items.map(({ displayName }) => displayName)).toEqual(['Ada', 'Bo']);
    expect(await names({ groupId, after: first!.next! })).toEqual(['Cy']);
  });

  it('are nobody for a group that was deleted, or of another organisation', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await seedGroup(t.db, other, { name: 'Theirs' });
    expect(await names({ groupId: theirs })).toEqual([]);
    const gone = await seedGroup(t.db, org, { name: 'Gone' });
    await t.db.delete(schema.groups).where(eq(schema.groups.id, gone));
    expect(await names({ groupId: gone })).toEqual([]);
  });
});
