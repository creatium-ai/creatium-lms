import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { anyone, tokenFor } from '../../__tests__/every-table-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { setCompanyClosed } from '../../companies/changes.js';
import * as schema from '../../schema.js';
import { makeMoveCode, readMoveOut } from '../leave.js';
import { cancelMoveByKey, connectMove, pauseForMove } from '../new-server.js';

const { auditEvents, organisations } = schema;
const FROM = { requestId: 'new-lms', policy: anyone };

let t: OpenTestDb;
let oak: string;
let slug: string;
let codeHash: string;
let keyHash: string;
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** A company with a code that no new LMS has used yet. */
beforeEach(async () => {
  serial += 1;
  slug = `oak-${serial}`;
  oak = await seedOrganisation(t.db);
  await t.db.update(organisations).set({ slug }).where(eq(organisations.id, oak));
  const id = await seedPerson(t.db, oak, { status: 'active' });
  codeHash = tokenFor(`code ${serial}`).tokenHash;
  keyHash = tokenFor(`key ${serial}`).tokenHash;
  const admin = { id, organisationId: oak, requestId: 'admin' };
  await makeMoveCode(t.db, admin, anyone, { codeHash, lifetimeMinutes: 60 });
});

const connect = () => connectMove(t.db, { codeHash, keyHash }, FROM);
const pause = () => pauseForMove(t.db, { keyHash: keyHash, pauseHours: 12 }, FROM);
const cancel = () => cancelMoveByKey(t.db, keyHash, 'new-lms');
const isClosed = async () => {
  const [row] = await t.db.select().from(organisations).where(eq(organisations.id, oak));
  return row.closedAt !== null;
};
const byTheOperator = async () => {
  const events = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, oak));
  return events.filter(({ actorId }) => actorId === null).map(({ action }) => action);
};

describe('an operator during a move', () => {
  it('closes a paused company for good: the new LMS cannot open it again', async () => {
    await connect();
    await pause();
    expect(await setCompanyClosed(t.db, slug, true)).toBe('changed');
    // The move is over, and that is all it says. The company stays as the operator left it.
    expect(await cancel()).toBe('canceled');
    expect(await isClosed()).toBe(true);
    expect(await setCompanyClosed(t.db, slug, true)).toBe('unchanged');
    expect((await byTheOperator()).sort()).toEqual([
      'organisation.closed',
      'organisation.move_canceled',
    ]);
  });

  it('opens a paused company for good: the new LMS cannot close it again', async () => {
    await connect();
    await pause();
    expect(await setCompanyClosed(t.db, slug, false)).toBe('changed');
    expect(await pause()).toBe('unknown');
    expect(await isClosed()).toBe(false);
    expect(await readMoveOut(t.db, oak)).toBeUndefined();
    expect((await byTheOperator()).sort()).toEqual([
      'organisation.move_canceled',
      'organisation.reopened',
    ]);
  });

  it('ends a move that has not paused the company, also once it is open again', async () => {
    expect(await setCompanyClosed(t.db, slug, true)).toBe('changed');
    expect(await setCompanyClosed(t.db, slug, false)).toBe('changed');
    expect(await connect()).toBeUndefined();
    expect(await isClosed()).toBe(false);
  });

  it('leaves the move alone when the company was open already', async () => {
    await connect();
    expect(await setCompanyClosed(t.db, slug, false)).toBe('unchanged');
    expect(await pause()).toBe('paused');
    expect(await cancel()).toBe('canceled');
    expect(await isClosed()).toBe(false);
  });
});
