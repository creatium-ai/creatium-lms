import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countMovedRows,
  readArrival,
  saveArrival,
  schema,
  startArrival,
  type Arrival,
} from '@open-lms/db';
import { type LogEntry } from '../../http/request-context.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { keyOwner, type MoveInDeps } from '../deps.js';
import { lookForArrival, startMovingIn } from '../worker.js';
import { twoLmses, type TwoLmses } from './two-lmses.js';

const { companyMoves, organisations, users } = schema;

let lmses: TwoLmses;
let deps: MoveInDeps;
let lines: LogEntry[];
const { signal } = new AbortController();

/** The new LMS has the key, and its admin pressed the button. */
beforeEach(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  lmses = await twoLmses();
  const { to, ownId: organisationId, origin, adminId } = lmses;
  lines = [];
  deps = {
    db: to.db,
    box: secretBox(randomBytes(32)),
    store: memoryMediaStore(),
    rules: { allowThisMachine: true },
    log: (entry) => lines.push(entry),
    firstWaitMs: 1,
  };
  const { sealedKey, sealedWith } = deps.box.seal(lmses.key, keyOwner({ organisationId, origin }));
  const size = { counts: {}, files: 0, bytes: 0, company: 'Oak' };
  const whose = { organisationId, origin, adminId };
  expect(await saveArrival(to.db, { ...whose, ...size, sealedKey, sealedWith })).toBe('saved');
  expect(await startArrival(to.db, organisationId)).toBe(true);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await lmses.close();
});

const look = () => lookForArrival(deps, signal);
const arrival = () => readArrival(lmses.to.db, lmses.ownId);
const isOpenHere = async () => {
  const { to, id } = lmses;
  const [company] = await to.db.select().from(organisations).where(eq(organisations.id, id));
  return !!company && company.closedAt === null;
};

describe('a whole move from one LMS to another', () => {
  it('brings everything, closes the old one for good and opens here', async () => {
    const { from, to, id, files, personId } = lmses;
    await look();
    expect(lines.map(({ msg }) => msg)).toEqual(['a company moved in']);
    expect(await isOpenHere()).toBe(true);
    expect(await lmses.isClosed()).toBe(true);
    const [move] = await from.db.select().from(companyMoves);
    expect(move.finishedAt).not.toBeNull();
    // The old LMS wrote down the end of the move after everything was copied.
    const { audit_events: events, ...rows } = await countMovedRows(from.db, id);
    expect(await countMovedRows(to.db, id)).toEqual({ ...rows, audit_events: events - 1 });
    for (const { key, size } of files) {
      expect(await deps.store.sizeOf(key)).toBe(size);
    }
    const [admin] = await to.db.select().from(users).where(eq(users.id, personId));
    expect(admin.externalId).toBe('new-account');
    expect(await arrival()).toBeUndefined();
    expect(JSON.stringify(lines)).not.toContain(lmses.key);
  });

  it('goes on after this server was stopped in the middle', async () => {
    const stop = new AbortController();
    const { put } = deps.store;
    const once = vi.spyOn(deps.store, 'put').mockImplementation(async (...args) => {
      await put(...args);
      stop.abort();
    });
    await lookForArrival(deps, stop.signal);
    const stopped = (await arrival()) as Arrival;
    expect(stopped).toMatchObject({ step: 'copying', worker: null, trouble: null });
    expect(stopped.copiedRows).toBeGreaterThan(0);
    once.mockRestore();
    await look();
    expect(await isOpenHere()).toBe(true);
  });

  it('opens here even when the yes of the old LMS was lost', async () => {
    const { server } = lmses;
    let lost = 0;
    server.prependListener('request', (req, res) => {
      if (req.url === '/move/finish' && lost === 0) {
        lost += 1;
        res.end = () => res.destroy() as never;
      }
    });
    await look();
    expect(lost).toBe(1);
    expect(await isOpenHere()).toBe(true);
    expect(await lmses.isClosed()).toBe(true);
  });

  it('opens nothing here when the old LMS ended the move before the end', async () => {
    const { from, id } = lmses;
    const real = deps.store.sizeOf.bind(deps.store);
    vi.spyOn(deps.store, 'sizeOf').mockImplementation(async (key) => {
      await from.db.update(companyMoves).set({ canceledAt: new Date() });
      await from.db.update(organisations).set({ closedAt: null }).where(eq(organisations.id, id));
      return real(key);
    });
    await look();
    expect((await arrival())?.trouble).toBe('gone');
    expect(await isOpenHere()).toBe(false);
    expect(await lmses.isClosed()).toBe(false);
    // Nobody tries again until the admin says so.
    await look();
    expect(lines.filter(({ msg }) => msg === 'a move stopped')).toHaveLength(1);
  });

  it('keeps the old LMS able to open while the admin is not one of the company', async () => {
    const { from, personId } = lmses;
    await from.db.update(users).set({ email: 'other@example.test' }).where(eq(users.id, personId));
    await look();
    expect(await arrival()).toMatchObject({ step: 'copying', trouble: 'not_the_admin' });
    const [move] = await from.db.select().from(companyMoves);
    expect(move.finishedAt).toBeNull();
  });

  it('stops when the key was moved to another address', async () => {
    const { to } = lmses;
    await to.db.update(schema.companyArrivals).set({ origin: 'https://other.example.test' });
    await look();
    expect((await arrival())?.trouble).toBe('locked_key');
    expect(await lmses.isClosed()).toBe(false);
  });

  it('is found by the server that looks for it, and can be stopped', async () => {
    const stop = startMovingIn(deps);
    await vi.waitFor(async () => expect(await isOpenHere()).toBe(true), 30_000);
    await stop();
  });
});
