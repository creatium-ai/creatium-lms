import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { anyone, tokenFor } from '../../__tests__/every-table-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { cancelMoveOut, makeMoveCode, readMoveOut } from '../leave.js';
import { cancelMoveByKey, connectMove, pauseForMove } from '../new-server.js';

const { auditEvents, companyMoves, organisations } = schema;
const NOBODY = { ...anyone, mayAct: () => false };
const REQUEST = { requestId: 'new-lms', policy: anyone };

let t: OpenTestDb;
let oak: string;
let pine: string;
let admin: { id: string; organisationId: string; requestId: string };
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  oak = await seedOrganisation(t.db);
  pine = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, oak, { status: 'active' });
  admin = { id, organisationId: oak, requestId: 'admin' };
});

const secret = () => tokenFor(`secret ${++serial}`).tokenHash;
const makeCode = async (lifetimeMinutes = 60) => {
  const codeHash = secret();
  await makeMoveCode(t.db, admin, anyone, { codeHash, lifetimeMinutes });
  return codeHash;
};
const connect = async (codeHash: string) => {
  const keyHash = secret();
  const connected = await connectMove(t.db, { codeHash, keyHash }, REQUEST);
  return connected && keyHash;
};
const connected = async () => (await connect(await makeCode())) as string;
const closedAt = async (id: string) => {
  const [row] = await t.db.select().from(organisations).where(eq(organisations.id, id));
  return row.closedAt;
};
const actions = async (id: string) => {
  const events = await t.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, id))
    .orderBy(auditEvents.createdAt);
  return events.map(({ action, actorId }) => {
    expect(actorId).toBe(admin.id);
    return action.replace('organisation.', '');
  });
};

describe('the code', () => {
  it('works once', async () => {
    const code = await makeCode();
    expect(await readMoveOut(t.db, oak)).toMatchObject({ codeExpired: false, connectedAt: null });
    expect(await connect(code)).toBeDefined();
    expect(await connect(code)).toBeUndefined();
    expect((await readMoveOut(t.db, oak))?.connectedAt).toBeInstanceOf(Date);
    expect(await actions(oak)).toEqual(['move_code_made', 'move_connected']);
  });

  it('does not work once its time is over, or for a code nobody made', async () => {
    expect(await connect(await makeCode(0))).toBeUndefined();
    expect((await readMoveOut(t.db, oak))?.codeExpired).toBe(true);
    expect(await connect(secret())).toBeUndefined();
  });

  it('stops working when a new one is made, and so does the key it gave', async () => {
    const first = await makeCode();
    const second = await makeCode();
    expect(await connect(first)).toBeUndefined();
    const key = (await connect(second)) as string;
    await makeCode();
    expect(await pauseForMove(t.db, { keyHash: key, pauseHours: 12 }, REQUEST)).toBe('unknown');
    expect(await closedAt(oak)).toBeNull();
  });

  it('is only for who may manage the platform, also when they stopped being so', async () => {
    const wanted = { codeHash: secret(), lifetimeMinutes: 60 };
    expect(await makeMoveCode(t.db, admin, NOBODY, wanted)).toBeUndefined();
    expect(await t.db.$count(companyMoves, eq(companyMoves.organisationId, oak))).toBe(0);
    const codeHash = await makeCode();
    const from = { ...REQUEST, policy: NOBODY };
    expect(await connectMove(t.db, { codeHash, keyHash: secret() }, from)).toBeUndefined();
  });
});

describe('what is on record', () => {
  const canceled = async () =>
    (await actions(oak)).filter((action) => action === 'move_canceled').length;

  it('says that a move was canceled when a new code takes the place of a connected one', async () => {
    await makeCode();
    await makeCode();
    expect(await canceled()).toBe(0);
    await connected();
    await makeCode();
    expect(await canceled()).toBe(1);
  });
});

describe('pausing and canceling', () => {
  it('closes only the company that moves, once, and opens it again', async () => {
    const key = await connected();
    expect(await pauseForMove(t.db, { keyHash: key, pauseHours: 12 }, REQUEST)).toBe('paused');
    const since = await closedAt(oak);
    expect(since).toBeInstanceOf(Date);
    expect(await pauseForMove(t.db, { keyHash: key, pauseHours: 12 }, REQUEST)).toBe('paused');
    expect(await closedAt(oak)).toEqual(since);
    expect(await closedAt(pine)).toBeNull();

    expect(await cancelMoveByKey(t.db, key, 'new-lms')).toBe('canceled');
    expect(await closedAt(oak)).toBeNull();
    // The first yes may have been lost.
    expect(await cancelMoveByKey(t.db, key, 'new-lms')).toBe('canceled');
    expect(await pauseForMove(t.db, { keyHash: key, pauseHours: 12 }, REQUEST)).toBe('unknown');
    const told = ['move_code_made', 'move_connected', 'move_paused', 'move_canceled'];
    expect(await actions(oak)).toEqual(told);
  });

  it('can be canceled by the admin before the pause', async () => {
    const key = await connected();
    expect(await cancelMoveOut(t.db, admin, NOBODY)).toBe('not_allowed');
    expect(await cancelMoveOut(t.db, admin, anyone)).toBe('canceled');
    expect(await cancelMoveOut(t.db, admin, anyone)).toBe('nothing');
    expect(await readMoveOut(t.db, oak)).toBeUndefined();
    expect(await pauseForMove(t.db, { keyHash: key, pauseHours: 12 }, REQUEST)).toBe('unknown');
  });
});
