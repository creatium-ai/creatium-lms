import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { orgUnitMembers } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { teamNamesOf } from '../team-names.js';

let t: OpenTestDb;
let org: string;
let ada: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  ada = await seedPerson(t.db, org);
});
afterAll(() => t.close());

async function placed(name: string, { sources = ['manual'], parentId = '' } = {}): Promise<string> {
  const orgUnitId = await seedUnit(t.db, org, { name, ...(parentId && { parentId }) });
  await t.db
    .insert(orgUnitMembers)
    .values(sources.map((source) => ({ organisationId: org, userId: ada, orgUnitId, source })));
  return orgUnitId;
}

it('has every team of a person, by name, however many and whoever placed them there', async () => {
  for (const name of ['E', 'B', 'D', 'A']) {
    await placed(name);
  }
  await placed('C', { sources: ['manual', 'hr'] });
  const names = await teamNamesOf(t.db, wholeOrganisation(org), [ada]);
  expect(names.get(ada)).toEqual(['A', 'B', 'C', 'D', 'E']);
});

it('tells a manager only of teams inside their own', async () => {
  const sales = await seedUnit(t.db, org, { name: 'Sales' });
  await placed('Leeds', { parentId: sales });
  await placed('A secret team');
  const scope = { organisationId: org, units: [sales] };
  expect(await teamNamesOf(t.db, scope, [ada])).toEqual(new Map([[ada, ['Leeds']]]));
});

it('knows nobody in no team, of another company, or when nobody is asked about', async () => {
  const whole = wholeOrganisation(org);
  expect(await teamNamesOf(t.db, whole, [ada])).toEqual(new Map());
  await placed('Sales');
  const other = wholeOrganisation(await seedOrganisation(t.db));
  expect(await teamNamesOf(t.db, other, [ada])).toEqual(new Map());
  expect(await teamNamesOf(t.db, whole, [])).toEqual(new Map());
});
