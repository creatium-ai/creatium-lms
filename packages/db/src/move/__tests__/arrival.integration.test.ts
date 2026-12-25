import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { MoveFinishingError } from '../../company-access.js';
import { checkPeopleAdded } from '../../people/capacity.js';
import * as schema from '../../schema.js';
import {
  cancelArrival,
  claimArrival,
  keepArrival,
  letGoOfArrival,
  LostArrival,
  readArrival,
  saveArrival,
  startArrival,
  type Arrival,
} from '../arrival.js';
import { newLms } from './arriving.js';

const { companyArrivals, organisations, users } = schema;
const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';

let t: OpenTestDb;
let mine: string;
let adminId: string;

beforeAll(async () => {
  t = await openTestDb();
  adminId = await newLms(t.db, 'first-admin@example.test');
  const [admin] = await t.db.select().from(users).where(eq(users.id, adminId));
  mine = admin.organisationId;
});
afterAll(() => t.close());

const save = () =>
  saveArrival(t.db, {
    organisationId: mine,
    adminId,
    origin: 'https://old.example.test',
    company: 'Oak',
    sealedKey: 'sealed',
    sealedWith: 'key',
    counts: { users: 2 },
    files: 1,
    bytes: 5_000_000_000,
  });
const now = async () => (await readArrival(t.db, mine)) as Arrival;
const one = () => ({ organisationId: mine, worker: ONE });

beforeEach(async () => {
  await t.db.delete(companyArrivals);
  await t.db.delete(organisations).where(sql`${organisations.id} <> ${mine}`);
  expect(await save()).toBe('saved');
});

describe('a company on its way from another LMS', () => {
  it('is kept once, and only in an LMS that has nothing in it', async () => {
    expect(await save()).toBe('already');
    expect(await now()).toMatchObject({ step: 'connected', bytes: 5_000_000_000 });
    await t.db.delete(companyArrivals);
    const extra = await seedPerson(t.db, mine);
    expect(await save()).toBe('not_empty');
    await t.db.delete(users).where(eq(users.id, extra));
    await seedOrganisation(t.db);
    expect(await save()).toBe('not_empty');
  });

  it('is copied by one server at a time, after the admin starts it', async () => {
    expect(await claimArrival(t.db, ONE)).toBeUndefined();
    expect(await startArrival(t.db, mine)).toBe(true);
    expect(await startArrival(t.db, mine)).toBe(false);
    expect((await claimArrival(t.db, ONE))?.step).toBe('copying');
    expect(await claimArrival(t.db, TWO)).toBeUndefined();
    await keepArrival(t.db, one(), { place: { at: 1 }, rows: 3 });
    await keepArrival(t.db, one(), { rows: 2, copied: 1 });
    expect(await now()).toMatchObject({ place: { at: 1 }, copiedRows: 5, copiedFiles: 1 });
  });

  it('goes to another server when the first one is silent, and the first one finds out', async () => {
    await startArrival(t.db, mine);
    await claimArrival(t.db, ONE);
    const past = sql`clock_timestamp() - interval '1 second'`;
    await t.db.update(companyArrivals).set({ workerUntil: past });
    expect((await claimArrival(t.db, TWO))?.worker).toBe(TWO);
    await expect(keepArrival(t.db, one(), { rows: 9 })).rejects.toThrow(LostArrival);
    await letGoOfArrival(t.db, one(), 'gone');
    expect(await now()).toMatchObject({ worker: TWO, trouble: null, copiedRows: 0 });
  });

  it('waits for the admin when the copy has trouble', async () => {
    await startArrival(t.db, mine);
    await claimArrival(t.db, ONE);
    await letGoOfArrival(t.db, one(), 'not_an_lms');
    expect(await claimArrival(t.db, ONE)).toBeUndefined();
    expect(await startArrival(t.db, mine)).toBe(true);
    expect((await claimArrival(t.db, ONE))?.trouble).toBeNull();
  });

  it.each(['finishing', 'opening'] as const)('lets nobody be added while %s', async (step) => {
    const add = () => t.db.transaction((tx) => checkPeopleAdded(tx, mine));
    await add();
    await t.db.update(companyArrivals).set({ step });
    await expect(add()).rejects.toThrow(MoveFinishingError);
    // Not kept from it by a move that is only copying, nor after a cancel.
    await t.db.update(companyArrivals).set({ step: 'copying' });
    await add();
  });

  it('is tried again without the admin when only the opening is left', async () => {
    await t.db.update(companyArrivals).set({ step: 'opening', trouble: 'broken' });
    expect((await claimArrival(t.db, ONE))?.step).toBe('opening');
  });

  it('is canceled with everything that arrived, and never one that is open', async () => {
    const arriving = await seedOrganisation(t.db);
    await t.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, arriving));
    await t.db.update(companyArrivals).set({ step: 'copying', arrivingId: arriving });
    expect(await cancelArrival(t.db, mine)).toMatchObject({ sealedKey: 'sealed' });
    expect(await readArrival(t.db, mine)).toBeUndefined();
    expect(await t.db.$count(organisations, eq(organisations.id, arriving))).toBe(0);
    expect(await cancelArrival(t.db, mine)).toBe('nothing');

    expect(await save()).toBe('saved');
    const open = await seedOrganisation(t.db);
    await t.db.update(companyArrivals).set({ step: 'copying', arrivingId: open });
    await cancelArrival(t.db, mine);
    expect(await t.db.$count(organisations, eq(organisations.id, open))).toBe(1);
  });

  it.each([
    ['finishing', null],
    ['finishing', 'gone'],
    ['opening', null],
  ] as const)('is not canceled when it is %s with trouble %s', async (step, trouble) => {
    await t.db.update(companyArrivals).set({ step, trouble });
    expect(await cancelArrival(t.db, mine)).toBe('too_late');
    expect(await now()).toMatchObject({ step, trouble });
  });

  it('is never canceled once the old LMS has closed for good, whatever is said later', async () => {
    await t.db.update(companyArrivals).set({ step: 'opening' });
    expect(await cancelArrival(t.db, mine, { canceledThere: true })).toBe('too_late');
  });

  it('can still be canceled when the old LMS said that the move is canceled there', async () => {
    await t.db.update(companyArrivals).set({ step: 'finishing', trouble: 'gone' });
    expect(await cancelArrival(t.db, mine, { canceledThere: true })).toMatchObject({
      step: 'finishing',
    });
  });
});
