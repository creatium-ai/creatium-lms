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
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { listAllLearners, type AllLearnersRequest } from '../learners-of-all.js';
import { pageOfAllLearners, reportPosition, type ReportPosition } from '../report-page.js';

const PAST = new Date('2026-01-10T00:00:00Z');
let t: OpenTestDb;
let org: string;
let everyone: UnitScope;
let team: string;
let group: string;
let fire: string;
let people: string[];

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  everyone = wholeOrganisation(org);
  team = await seedUnit(t.db, org, { name: 'Sales' });
  group = await seedGroup(t.db, org);
  // Two courses of one name, and people of one name: only the ids tell those lines apart.
  fire = await seedCourse(t.db, org, { title: 'Fire safety' });
  const courses = [fire, await seedCourse(t.db, org, { title: 'Fire safety' })];
  people = [];
  for (const displayName of ['Sam', 'sam', 'Zoë', 'Asha', null]) {
    people.push(await seedPerson(t.db, org, { displayName, status: 'active' }));
  }
  const place = { organisationId: org };
  await t.db
    .insert(schema.enrolments)
    .values(
      people.flatMap((userId) =>
        courses.map((courseId) => ({ ...place, userId, courseId, dueAt: PAST })),
      ),
    );
  const [sam, , zoe] = people;
  await t.db
    .insert(schema.orgUnitMembers)
    .values([sam, zoe].map((userId) => ({ ...place, orgUnitId: team, userId })));
  await t.db.insert(schema.groupMembers).values({ ...place, groupId: group, userId: zoe });
});
afterAll(() => t.close());

async function allPages(asked: Partial<AllLearnersRequest>, limit: number) {
  const ids: string[] = [];
  let after: ReportPosition | undefined;
  do {
    const page = await pageOfAllLearners(t.db, { scope: everyone, ...asked, limit, after });
    ids.push(...page.items.map(({ enrolmentId }) => enrolmentId));
    after = page.next ?? undefined;
  } while (after);
  return ids;
}
const whole = async (asked: Partial<AllLearnersRequest> = {}) =>
  (await listAllLearners(t.db, { scope: everyone, limit: 100, ...asked })).map(
    ({ enrolmentId }) => enrolmentId,
  );

describe('a page of every person and course', () => {
  it.each([1, 3, 10])(
    'has each line once in the order of the file, %i at a time',
    async (limit) => {
      const lines = await whole();
      expect(lines).toHaveLength(10);
      expect(await allPages({}, limit)).toEqual(lines);
    },
  );

  it('has the lines of one course, one team or one group', async () => {
    const counts = [{ courseId: fire }, { unitId: team }, { groupId: group }].map(async (asked) => {
      const lines = await whole(asked);
      expect(await allPages(asked, 1)).toEqual(lines);
      return lines.length;
    });
    expect(await Promise.all(counts)).toEqual([5, 4, 2]);
  });

  it('has only people the reader may see, whatever is asked for', async () => {
    const scope = { organisationId: org, units: [team] };
    expect(await allPages({ scope, courseId: fire }, 1)).toHaveLength(2);
    const nobody = { scope: { organisationId: org, units: [] } };
    expect(await pageOfAllLearners(t.db, { ...nobody, limit: 5 })).toEqual({
      items: [],
      next: null,
    });
  });
});

describe('where a line stands', () => {
  it('is known in its own company only', async () => {
    const line = { userId: people[3], courseId: fire };
    const stands = { ...line, sortName: 'asha', title: 'Fire safety' };
    expect(await reportPosition(t.db, org, line)).toEqual(stands);
    expect(await reportPosition(t.db, await seedOrganisation(t.db), line)).toBeUndefined();
  });
});
