import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { updatePerson } from '../edit.js';
import { type PeopleActor } from '../types.js';
import { inLoops } from '../work-loops.js';
import { directManagerLinks } from '../work-read.js';

// These need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 10;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins at one moment', { timeout: 300_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;
  let one: PeopleActor;
  let two: PeopleActor;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'direct_managers');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());
  beforeEach(async () => {
    org = await seedOrganisation(db);
    [one, two] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
  });

  const give = (on: TestDb, by: PeopleActor, id: string, directManagerId: string) =>
    updatePerson(on, by, policy('people'), id, { directManagerId });
  const people = async () => [
    await seedPerson(db, org),
    await seedPerson(db, org),
    await seedPerson(db, org),
    await seedPerson(db, org),
  ];

  it('the second waits for the first, and then may not close the loop', async () => {
    const [ada, ben, cleo, dan] = await people();
    await give(db, one, ben, cleo);
    await give(db, one, dan, ada);
    // No person is in both changes, so nothing but the lock of the company stands between them.
    const second = await whileChanging(
      pg,
      (tx) => give(partOf(tx), one, ada, ben),
      () => give(db, two, cleo, dan),
    );
    expect(second).toEqual({ ok: false, refused: 'manager_loop' });
    expect(await directManagerLinks(db, org)).toEqual(
      new Map([
        [ben, cleo],
        [dan, ada],
        [ada, ben],
      ]),
    );
  });

  it('whoever is first, one of the two is refused and there is never a loop', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [ada, ben] = await people();
      const outcomes = await Promise.all([give(db, one, ada, ben), give(db, two, ben, ada)]);
      expect(outcomes.filter(({ ok }) => ok)).toHaveLength(1);
      expect(outcomes).toContainEqual({ ok: false, refused: 'manager_loop' });
      expect(inLoops(await directManagerLinks(db, org)).size).toBe(0);
    }
  });
});
