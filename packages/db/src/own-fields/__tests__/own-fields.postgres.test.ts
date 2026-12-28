import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type PeopleActor } from '../../people/types.js';
import { changeOwnField, createOwnField, orderOwnFields } from '../change.js';
import { deleteOwnField } from '../delete.js';
import { listOwnFields } from '../read.js';
import { madeField, newField, RULES } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two admins and one company’s fields', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let one: PeopleActor;
  let two: PeopleActor;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'own_fields');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());
  beforeEach(async () => {
    const org = await seedOrganisation(db);
    [one, two] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
  });

  const list = () => listOwnFields(db, one.organisationId, 'person');
  const listed = async () => (await list()).fields;

  it('the last free place goes to one of them', async () => {
    await madeField(db, one);
    await madeField(db, one);
    const second = await whileChanging(
      pg,
      (other) => createOwnField(partOf(other), one, newField(), RULES),
      () => createOwnField(db, two, newField(), RULES),
    );
    expect(second).toEqual({ ok: false, refused: 'too_many' });
    expect(await listed()).toHaveLength(RULES.limit);
  });

  it('the second to change what both saw is told', async () => {
    const { id } = await madeField(db, one, { name: 'Number' });
    const second = await whileChanging(
      pg,
      (other) => changeOwnField(partOf(other), one, id, { revision: 0, name: 'First' }, RULES),
      () => changeOwnField(db, two, id, { revision: 0, name: 'Second' }, RULES),
    );
    expect(second).toEqual({ ok: false, refused: 'changed' });
    expect(await listed()).toMatchObject([{ name: 'First', revision: 1 }]);
  });

  it('the second to put them in order is told, and undoes nothing', async () => {
    const [a, b, c] = [
      await madeField(db, one),
      await madeField(db, one),
      await madeField(db, one),
    ];
    const { order: seen } = await list();
    const second = await whileChanging(
      pg,
      (other) => orderOwnFields(partOf(other), one, 'person', { seen, ids: [b.id, a.id, c.id] }),
      () => orderOwnFields(db, two, 'person', { seen, ids: [a.id, c.id, b.id] }),
    );
    expect(second).toEqual({ ok: false, refused: 'changed' });
    expect((await listed()).map(({ id }) => id)).toEqual([b.id, a.id, c.id]);
  });

  it('a request that waits for the deletion does not bring the field back', async () => {
    const given = newField({ key: crypto.randomUUID() });
    const made = await createOwnField(db, one, given, RULES);
    const id = made.ok ? made.field.id : '';
    const again = await whileChanging(
      pg,
      (other) => deleteOwnField(partOf(other), two, id, { revision: 0 }),
      () => createOwnField(db, one, given, RULES),
    );
    expect(again).toEqual({ ok: false, refused: 'deleted_meanwhile' });
    expect(await listed()).toEqual([]);
  });

  it('a change that comes after the deletion finds nothing', async () => {
    const { id } = await madeField(db, one);
    const second = await whileChanging(
      pg,
      (other) => deleteOwnField(partOf(other), one, id, { revision: 0 }),
      () => changeOwnField(db, two, id, { revision: 0, managersSee: true }, RULES),
    );
    expect(second).toEqual({ ok: false, refused: 'not_found' });
    expect((await auditAbout(db, id)).map(({ action }) => action)).not.toContain(
      'own_field.updated',
    );
  });

  it('another company does not wait', async () => {
    const other = await seedActor(db, await seedOrganisation(db), 'admin');
    const made = await db.transaction(async (tx) => {
      await createOwnField(partOf(tx as unknown as TestDb), one, newField(), RULES);
      return createOwnField(db, other, newField(), RULES);
    });
    expect(made).toMatchObject({ ok: true });
  });
});
