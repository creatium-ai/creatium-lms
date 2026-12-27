import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createGroupByHand, updateGroupByHand } from '../groups/by-hand.js';
import { updateSeenPath } from '../learning-paths/index.js';
import { updateUnit } from '../org-units-change.js';
import { updatePerson } from '../people/edit.js';
import { type PeopleActor } from '../people/types.js';
import { seedPath } from './learning-paths.js';
import { auditAbout, policy, seedActor } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, seedPerson, seedUnit, type TestDb } from './test-db.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins who change the same at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;
  let admins: PeopleActor[];

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'seen_names');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());
  beforeEach(async () => {
    org = await seedOrganisation(db);
    admins = [await seedActor(db, org, 'it_admin'), await seedActor(db, org, 'it_admin')];
  });

  type Save = (by: PeopleActor, mine: string) => Promise<unknown>;

  /** Both saw the same. One is saved and leaves a record; the other is told, by `refusal`. */
  async function oneWins(start: () => Promise<{ about: string; save: Save }>, refusal: object) {
    for (let done = 0; done < ROUNDS; done += 1) {
      const { about, save } = await start();
      const answers = await Promise.all(admins.map((by, index) => save(by, `mine-${index}`)));
      const told = answers.filter((answer) => JSON.stringify(answer) === JSON.stringify(refusal));
      expect(told).toHaveLength(1);
      const records = await auditAbout(db, about);
      expect(records.filter(({ action }) => action.endsWith('.updated'))).toHaveLength(1);
    }
  }

  it('email of a person', () =>
    oneWins(
      async () => {
        const email = `${crypto.randomUUID()}@example.test`;
        const about = await seedPerson(db, org, { status: 'invited', email });
        const save: Save = (by, mine) =>
          updatePerson(db, by, policy('people'), about, {
            email: `${mine}${email}`,
            was: { email },
          });
        return { about, save };
      },
      { ok: false, refused: 'email_moved' },
    ));

  it('name of a group', () =>
    oneWins(
      async () => {
        const name = crypto.randomUUID();
        const made = await createGroupByHand(db, admins[0], { name });
        const about = made.ok ? made.group.id : '';
        const save: Save = (by, mine) =>
          updateGroupByHand(db, by, about, { name: `${mine}${name}`, was: { name } });
        return { about, save };
      },
      { ok: false, refused: 'changed_meanwhile', fields: ['name'] },
    ));

  it('title of a learning path', () =>
    oneWins(
      async () => {
        const about = await seedPath(db, org, [], 'Start');
        const save: Save = (by, title) =>
          updateSeenPath(db, by, about, { title, was: { title: 'Start' } });
        return { about, save };
      },
      { changed: ['title'] },
    ));

  it('name of a team', () =>
    oneWins(
      async () => {
        const name = crypto.randomUUID();
        const about = await seedUnit(db, org, { name });
        const save: Save = (by, mine) =>
          updateUnit(db, by, about, { name: `${mine}${name}`, was: { name } });
        return { about, save };
      },
      { refused: 'changed_meanwhile', fields: ['name'] },
    ));

  it('place of a team', () =>
    oneWins(
      async () => {
        const about = await seedUnit(db, org, {});
        const places = {
          'mine-0': await seedUnit(db, org, {}),
          'mine-1': await seedUnit(db, org, {}),
        };
        const save: Save = (by, mine) =>
          updateUnit(db, by, about, {
            parentId: places[mine as keyof typeof places],
            was: { parentId: null },
          });
        return { about, save };
      },
      { refused: 'changed_meanwhile', fields: ['parentId'] },
    ));
});
