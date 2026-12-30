import { randomBytes } from 'node:crypto';
import { type RequestListener, type Server } from 'node:http';
import { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isNewLms, readArrival, schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';
import { fakeMailer, type FakeMailer, type MailResult } from '../../mail/mailer.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { moveInDeps } from '../../move-in/settings.js';
import { lookForArrival } from '../../move-in/worker.js';
import { otherVersion, twoLmses, type TwoLmses } from '../../move-in/__tests__/two-lmses.js';
import { memoryMediaStore, type MemoryMediaStore } from '../../storage/memory-multipart.js';

const { auditEvents, companyArrivals, companyMoves, organisations } = schema;
const PATH = '/admin/move-in';
const { signal } = new AbortController();
const WAIT_FOR_SIZE_MS = 15_000;

let lmses: TwoLmses;
let signIn: SignIn;
let world: ReturnType<typeof loggedApp>;
let mailer: FakeMailer;
let mailResult: MailResult;
let deps: NonNullable<ReturnType<typeof moveInDeps>>;

beforeEach(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  lmses = await twoLmses({ codeUsed: false });
  signIn = await startSignIn(lmses.to.db);
  const aiProviders = { box: secretBox(randomBytes(32)) };
  mailer = fakeMailer(() => mailResult);
  mailResult = { outcome: 'sent' };
  const own = { db: lmses.to.db, media: memoryMediaStore() };
  const given = { ...own, aiProviders, mailer, log: () => undefined };
  const found = moveInDeps({ MOVE_IN: 'true' }, given);
  // Both LMSs of the test are on this machine.
  deps = { ...(found as typeof deps), rules: { allowThisMachine: true }, firstWaitMs: 1 };
  world = loggedApp({ db: deps.db, authenticate: signIn.authenticate, moveIn: deps });
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await signIn.idp.close();
  await lmses.close();
});

async function ask(
  method: 'get' | 'post' | 'delete',
  path = '',
  body?: object,
  sub = 'new-account',
) {
  const at = { auth_time: Math.floor(Date.now() / 1000), sign_in_service_reported: true };
  const token = await signIn.idp.token({ sub, ...at });
  const asked = request(world.app)[method](`${PATH}${path}`);
  return asked.set({ authorization: `Bearer ${token}` }).send(body);
}
const connect = (changes = {}) =>
  ask('post', '/connect', { address: `${lmses.origin}/admin`, code: lmses.code, ...changes });
const moveThere = async () => (await lmses.from.db.select().from(companyMoves))[0];

/** The old LMS has redeemed the code by the time it answers this request. */
function holdSourceSize(server: Server) {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let reached = (): void => undefined;
  const sized = new Promise<void>((resolve, reject) => {
    reached = resolve;
    deadline = setTimeout(
      () => reject(new Error('The old LMS did not answer size')),
      WAIT_FOR_SIZE_MS,
    );
  });
  let resume = (): void => undefined;
  const later = new Promise<void>((resolve) => (resume = resolve));
  const listener: RequestListener = (req, res) => {
    if (req.method !== 'POST' || req.url !== '/move/size') {
      return;
    }
    const end = res.end.bind(res) as (body: unknown) => typeof res;
    res.end = ((body: unknown) => {
      clearTimeout(deadline);
      reached();
      void later.then(() => end(body));
      return res;
    }) as typeof res.end;
  };
  server.prependListener('request', listener);
  return {
    sized,
    release: () => {
      clearTimeout(deadline);
      server.removeListener('request', listener);
      resume();
    },
  };
}

describe('the first admin of a new LMS', () => {
  it('brings their LMS here with the code: connect, start, and it opens', async () => {
    expect((await ask('get')).body).toMatchObject({ step: 'none', company: null });
    const connected = await connect();
    expect(connected.status).toBe(200);
    expect(connected.body).toMatchObject({ step: 'connected', trouble: null });
    expect(connected.body.rows.total).toBeGreaterThan(0);
    expect(connected.body.files.total).toBe(lmses.files.length);
    // Nothing happens to the old LMS before the admin starts.
    await lookForArrival(deps, signal);
    expect(await lmses.isClosed()).toBe(false);
    expect((await ask('post', '/start')).status).toBe(204);
    expect((await ask('get')).body.step).toBe('copying');
    await lookForArrival(deps, signal);
    expect(await lmses.isClosed()).toBe(true);
    const [company] = await lmses.to.db
      .select()
      .from(organisations)
      .where(eq(organisations.id, lmses.id));
    expect(company.closedAt).toBeNull();
    const events = await lmses.to.db.select().from(auditEvents);
    const [here] = events.filter(({ action }) => action === 'organisation.moved_here');
    expect(here).toMatchObject({ organisationId: lmses.id, targetId: lmses.id });
    expect((await ask('get')).body.step).toBe('none');
  });

  it('keeps the key locked, and neither it nor the code in the log', async () => {
    const answer = await connect();
    const kept = await readArrival(lmses.to.db, lmses.ownId);
    const key = deps.box.open(kept as never, {
      organisationId: lmses.ownId,
      provider: 'old-lms',
      secretFor: 'move',
      sentTo: lmses.origin,
    }) as string;
    expect(key).toHaveLength(43);
    const seen = JSON.stringify([world.lines(), answer.body, kept]);
    expect(seen).not.toContain(key);
    expect(seen).not.toContain(lmses.code);
  });

  it('is told when the code or the address is wrong', async () => {
    expect((await connect({ code: 'x'.repeat(43) })).status).toBe(404);
    for (const address of ['nonsense', 'ftp://127.0.0.1', 'https://me:pw@old.example.test']) {
      expect((await connect({ address })).body.error.code).toBe('validation_failed');
    }
    expect((await ask('get')).body.step).toBe('none');
    expect((await connect()).status).toBe(200);
    // This LMS says so before it uses a code.
    expect((await connect()).body.error.code).toBe('conflict');
  });

  it('keeps the code for another try when this LMS has something in it', async () => {
    await seedPerson(lmses.to.db, lmses.ownId);
    expect((await connect()).body.error.code).toBe('conflict');
    expect((await moveThere()).connectedAt).toBeNull();
  });

  it('cancels the source connection when the destination changes after preflight', async () => {
    expect(await isNewLms(lmses.to.db, lmses.adminId)).toBe(true);
    expect((await moveThere()).connectedAt).toBeNull();
    const size = holdSourceSize(lmses.server);
    const moving = connect();
    const email = 'new-during-move@example.test';
    const storage = deps.store as MemoryMediaStore;
    try {
      await size.sized;
      expect((await moveThere()).connectedAt).toBeInstanceOf(Date);
      expect((await moveThere()).canceledAt).toBeNull();
      expect(await lmses.to.db.$count(companyArrivals)).toBe(0);
      expect(storage.keys()).toHaveLength(1);
      const token = await signIn.idp.token({
        sub: 'new-account',
        auth_time: Math.floor(Date.now() / 1000),
        sign_in_service_reported: true,
      });
      const added = await request(world.app)
        .post('/people')
        .set({ authorization: `Bearer ${token}` })
        .send({ email, displayName: 'New during transfer' })
        .timeout(WAIT_FOR_SIZE_MS);
      expect(added.status).toBe(201);
    } finally {
      size.release();
      await moving.catch(() => undefined);
    }

    const refused = await moving;
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('conflict');
    expect(await lmses.to.db.$count(companyArrivals)).toBe(0);
    expect(await lmses.to.db.$count(organisations, eq(organisations.id, lmses.id))).toBe(0);
    expect(await lmses.to.db.$count(schema.users, eq(schema.users.email, email))).toBe(1);
    expect(await lmses.isClosed()).toBe(false);
    expect((await moveThere()).canceledAt).toBeInstanceOf(Date);
    expect(storage.keys()).toEqual([]);
  });

  it('keeps the code for another try when its own storage does not work', async () => {
    const down = vi.spyOn(deps.store, 'put').mockRejectedValue(new Error('storage is down'));
    expect((await connect()).body.error.code).toBe('storage_unavailable');
    expect((await moveThere()).connectedAt).toBeNull();
    down.mockRestore();
    expect((await connect()).status).toBe(200);
  });

  it('lets people back into an old LMS of another version, which cannot come here', async () => {
    otherVersion(lmses);
    expect((await connect()).body.error.code).toBe('conflict');
    expect((await moveThere()).canceledAt).not.toBeNull();
    expect((await ask('get')).body.step).toBe('none');
  });

  it('takes the files away with a cancel, and nothing else that is in storage', async () => {
    await connect();
    await ask('post', '/start');
    const stop = new AbortController();
    const { put } = deps.store;
    const copied: string[] = [];
    vi.spyOn(deps.store, 'put').mockImplementation(async (key, ...rest) => {
      await put(key, ...rest);
      copied.push(key);
      stop.abort();
    });
    const other = 'videos/of-somebody-else/a';
    await put(other, Readable.from(['x']), { length: 1, contentType: 'video/mp4' });
    await lookForArrival(deps, stop.signal);
    expect(copied).toHaveLength(1);
    expect((await ask('delete')).status).toBe(200);
    // Files of the next move would have the same places, so it cannot begin before they are gone.
    expect((await ask('get')).body.step).toBe('canceling');
    const refused = (await connect()).body.error;
    expect(refused).toMatchObject({ code: 'conflict', message: expect.stringContaining('minute') });
    await lookForArrival(deps, signal);
    expect((await ask('get')).body.step).toBe('none');
    expect(await deps.store.sizeOf(copied[0])).toBeUndefined();
    expect(await deps.store.sizeOf(other)).toBe(1);
  });

  it('can cancel in the middle, and the old LMS opens again', async () => {
    await connect();
    await ask('post', '/start');
    const stop = new AbortController();
    vi.spyOn(deps.store, 'sizeOf').mockImplementation(() => {
      stop.abort();
      return Promise.resolve(undefined);
    });
    await lookForArrival(deps, stop.signal);
    expect(await lmses.isClosed()).toBe(true);
    const canceled = await ask('delete');
    expect(canceled.body).toEqual({ oldLmsKnows: true });
    expect(await lmses.isClosed()).toBe(false);
    expect(await lmses.to.db.$count(organisations, eq(organisations.id, lmses.id))).toBe(0);
    await lookForArrival(deps, signal);
    expect((await ask('delete')).status).toBe(404);
  });

  it('cannot cancel when the old LMS closed for good and its answer was lost', async () => {
    await connect();
    await ask('post', '/start');
    const stop = new AbortController();
    lmses.server.prependListener('request', (req, res) => {
      if (req.url === '/move/finish' && !stop.signal.aborted) {
        res.end = () => {
          stop.abort();
          return res.destroy() as never;
        };
      }
    });
    await lookForArrival(deps, stop.signal);
    expect((await moveThere()).finishedAt).not.toBeNull();
    expect((await ask('get')).body.step).toBe('finishing');
    expect((await ask('delete')).status).toBe(409);
    const arrived = eq(organisations.id, lmses.id);
    expect(await lmses.to.db.$count(organisations, arrived)).toBe(1);
    // Even if the old LMS seems to know nothing of the move.
    await lmses.from.db.update(companyMoves).set({ keyHash: 'another' });
    expect((await ask('delete')).status).toBe(409);
    expect(await lmses.to.db.$count(organisations, arrived)).toBe(1);
    expect((await ask('get')).body.step).toBe('finishing');
  });

  it('can still cancel before the old LMS has closed for good, which then never does', async () => {
    await connect();
    await lmses.to.db.update(companyArrivals).set({ step: 'finishing' });
    expect((await ask('delete')).body).toEqual({ oldLmsKnows: true });
    expect((await moveThere()).canceledAt).not.toBeNull();
    expect((await ask('get')).body.step).toBe('canceling');
  });

  it('refuses an old LMS with the same storage, whose files a cancel would delete', async () => {
    const { oldStore, files } = lmses;
    deps.store = oldStore;
    expect((await connect()).body.error).toMatchObject({
      code: 'conflict',
      message: expect.stringContaining('same storage'),
    });
    expect((await moveThere()).canceledAt).not.toBeNull();
    expect((await ask('get')).body.step).toBe('none');
    // Every file is still there, and nothing else is.
    expect(oldStore.keys().sort()).toEqual(files.map(({ key }) => key).sort());
  });

  it('starts only when an email reaches the mail server, and pauses nothing before', async () => {
    await connect();
    const answers = [{ outcome: 'not_configured' }, { outcome: 'failed', reason: 'EAUTH 535' }];
    for (const answer of answers as MailResult[]) {
      mailResult = answer;
      expect((await ask('post', '/start')).body.error).toMatchObject({
        code: 'conflict',
        details: [{ path: 'mail' }],
      });
    }
    await lookForArrival(deps, signal);
    expect((await ask('get')).body.step).toBe('connected');
    expect(await lmses.isClosed()).toBe(false);
    mailResult = { outcome: 'sent' };
    expect((await ask('post', '/start')).status).toBe(204);
    expect(mailer.sent).toHaveLength(3);
    expect(JSON.stringify(mailer.sent)).not.toContain(lmses.code);
  });

  it('is an admin: nobody else sees or starts it', async () => {
    const subject = 'learner-here';
    await seedPerson(lmses.to.db, lmses.ownId, { externalId: subject, status: 'active' });
    expect((await ask('get', '', undefined, subject)).status).toBe(403);
    expect((await ask('post', '/start', undefined, subject)).status).toBe(403);
    expect((await ask('delete', '', undefined, subject)).status).toBe(403);
  });
});

describe('the setting for moving in', () => {
  it('has none of this unless MOVE_IN is on and there is a place for keys and files', () => {
    const box = secretBox(randomBytes(32));
    const all = {
      db: lmses.to.db,
      aiProviders: { box },
      media: memoryMediaStore(),
      mailer,
      log: () => undefined,
    };
    expect(moveInDeps({}, all)).toBeUndefined();
    expect(moveInDeps({ MOVE_IN: 'true' }, { ...all, aiProviders: {} })).toBeUndefined();
    expect(moveInDeps({ MOVE_IN: 'true' }, { ...all, media: undefined })).toBeUndefined();
    const on = moveInDeps({ MOVE_IN: 'true' }, all);
    expect(on?.rules).toEqual({ allowThisMachine: false, publicOnly: true });
  });
});
