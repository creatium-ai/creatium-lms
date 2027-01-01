import { randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelArrival,
  claimArrival,
  countMovedRows,
  finishJob,
  readJobs,
  requestRetry,
  startJob,
  openWithoutOldLms,
  readArrival,
  saveArrival,
  schema,
  startArrival,
  type Arrival,
  type MovedFile,
} from '@open-lms/db';
import { seedOrganisation, seedPerson } from '@open-lms/db/testing';
import { MOVE_FINISHING_MESSAGE } from '@open-lms/contracts';
import { loggedApp } from '../../__tests__/logged-app.js';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { memoryMediaStore, type MemoryMediaStore } from '../../storage/memory-multipart.js';
import { keyOwner, type MoveInDeps } from '../deps.js';
import { lookForArrival, startMovingIn } from '../worker.js';
import { bytesOf, otherVersion, ROLE, twoLmses, type TwoLmses } from './two-lmses.js';

const { brandLogos, companyMoves, organisations, roleAssignments, users, videos } = schema;

let lmses: TwoLmses;
let deps: MoveInDeps;
let memory: MemoryMediaStore;
let lines: LogEntry[];
const { signal } = new AbortController();

/** The new LMS has the key, and its admin pressed the button. */
beforeEach(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  lmses = await twoLmses();
  const { to, ownId: organisationId, origin, adminId } = lmses;
  lines = [];
  memory = memoryMediaStore();
  deps = {
    mailer: fakeMailer(),
    db: to.db,
    box: secretBox(randomBytes(32)),
    store: memory,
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
    expect(await countMovedRows(to.db, id)).toEqual(await countMovedRows(from.db, id));
    // After everything was copied, each of the two wrote down its own end of the move.
    const actionsIn = async (db: typeof to.db) => {
      const events = await db.select().from(schema.auditEvents);
      return events.filter(({ organisationId }) => organisationId === id).map((e) => e.action);
    };
    const [there, here] = [await actionsIn(from.db), await actionsIn(to.db)];
    expect(there.filter((action) => !here.includes(action))).toEqual([
      'organisation.move_finished',
    ]);
    expect(here.filter((action) => !there.includes(action))).toEqual(['organisation.moved_here']);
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

  it('does not count an interrupted import as a success, but counts its resumed completion', async () => {
    const previous = new Date('2000-01-01T00:00:00.000Z');
    const job = 'company-import';
    const previousRun = await startJob(deps.db, job);
    if (!previousRun) {
      throw new Error('Could not start the previous import run');
    }
    await finishJob(deps.db, job, previousRun, { outcome: 'worked', failures: 0 });
    await deps.db
      .update(schema.backgroundJobs)
      .set({ lastSuccess: previous })
      .where(eq(schema.backgroundJobs.name, job));
    const readImport = async () => {
      const run = (await readJobs(deps.db)).find(({ name }) => name === job);
      if (!run) {
        throw new Error('Import job row is missing');
      }
      return run;
    };

    const reached = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const put = deps.store.put.bind(deps.store);
    const held = vi.spyOn(deps.store, 'put').mockImplementationOnce(async (...args) => {
      await put(...args);
      reached.resolve();
      await release.promise;
    });
    const stop = startMovingIn(deps);
    let running;
    try {
      await reached.promise;
      running = await readImport();
    } finally {
      const stopped = stop();
      release.resolve();
      await stopped;
      held.mockRestore();
    }
    const interrupted = await readImport();
    const pending = await arrival();

    const stopResumed = startMovingIn(deps);
    let resumed;
    try {
      resumed = await vi.waitFor(async () => {
        const run = await readImport();
        expect(run.runId).not.toBe(interrupted.runId);
        expect(run.outcome).toBe('worked');
        return run;
      }, 30_000);
    } finally {
      await stopResumed();
    }
    expect(running).toMatchObject({ outcome: 'running', lastSuccess: previous });
    expect(pending).toMatchObject({ step: 'copying', worker: null, trouble: null });
    expect(pending?.copiedRows).toBeGreaterThan(0);
    expect(await isOpenHere()).toBe(true);
    expect(await lmses.isClosed()).toBe(true);
    expect(await arrival()).toBeUndefined();
    expect(resumed.lastSuccess?.getTime()).toBeGreaterThan(previous.getTime());
    expect(interrupted).toMatchObject({ outcome: 'failed', failures: 1, lastSuccess: previous });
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

  /** Does something on the way back of an answer, before it is sent. */
  const beforeAnswer = (path: string, act: () => Promise<unknown>) =>
    lmses.server.prependListener('request', (req, res) => {
      if (req.url === path) {
        const end = res.end.bind(res) as (...given: unknown[]) => typeof res;
        res.end = ((...given: unknown[]) => {
          void act().then(() => end(...given));
          return res;
        }) as typeof res.end;
      }
    });

  it('opens whatever happens in the new LMS while the old one closes for good', async () => {
    const { to, ownId, adminId, id } = lmses;
    beforeAnswer('/move/finish', async () => {
      await seedPerson(to.db, ownId);
      await seedOrganisation(to.db);
      const renamed = { email: 'renamed@example.test' };
      await to.db.update(users).set(renamed).where(eq(users.id, adminId));
      await to.db.delete(brandLogos).where(eq(brandLogos.organisationId, id));
    });
    await look();
    expect(await lmses.isClosed()).toBe(true);
    expect(await isOpenHere()).toBe(true);
    expect(await to.db.$count(organisations, eq(organisations.id, ownId))).toBe(0);
    // Nothing goes without a word.
    expect(lines).toContainEqual(expect.objectContaining({ level: 'warn', lost: { users: 1 } }));
  });

  it('lets nobody and nothing be added while the old LMS closes, and says why', async () => {
    const { to, ownId: organisationId, adminId: id } = lmses;
    const admin: Principal = {
      ...PERSON,
      id,
      organisationId,
      roles: [ROLE],
      permissions: ['people.read', 'people.manage', 'courses.manage'],
    };
    const { app } = loggedApp({ db: to.db, authenticate: signedInAs(admin) });
    const person = { displayName: 'Late', email: 'late@example.test' };
    const answers: unknown[] = [];
    beforeAnswer('/move/finish', async () => {
      const added = await request(app).post('/people').send(person);
      answers.push(added.status, added.body.error?.message);
      const course = await request(app).post('/courses').send({ title: 'Late' });
      answers.push(course.status, course.body.error?.code);
      answers.push((await request(app).get('/people')).status);
    });
    await look();
    expect(answers).toEqual([409, MOVE_FINISHING_MESSAGE, 409, 'move_finishing', 200]);
    expect(await isOpenHere()).toBe(true);
    expect(lines.map(({ msg }) => msg)).toEqual(['a company moved in']);
  });

  /** Holds this server in the middle of a file until the test lets go. */
  const heldInAFile = async () => {
    const letGo = Promise.withResolvers<void>();
    const reached = Promise.withResolvers<void>();
    const { put } = deps.store;
    vi.spyOn(deps.store, 'put').mockImplementation(async (...args) => {
      reached.resolve();
      await letGo.promise;
      await put(...args);
    });
    const working = lookForArrival({ ...deps, keepEveryMs: 20 }, signal);
    await reached.promise;
    return { working, letGo: letGo.resolve };
  };
  const setWorker = (changes: Partial<Arrival>) =>
    lmses.to.db.update(schema.companyArrivals).set(changes);

  it('keeps the copy while one file takes longer than the minute', async () => {
    const { working, letGo } = await heldInAFile();
    await setWorker({ workerUntil: new Date(0) });
    await vi.waitFor(async () => {
      expect((await arrival())?.workerUntil?.getTime()).toBeGreaterThan(Date.now());
    });
    expect(await claimArrival(lmses.to.db, randomUUID())).toBeUndefined();
    letGo();
    await working;
    expect(await isOpenHere()).toBe(true);
  });

  const put = (key: string) => {
    const options = { length: 1, contentType: 'video/mp4' };
    return deps.store.put(key, Readable.from(['x']), options);
  };

  it('clears up after a cancel, once the server that copies writes nothing any more', async () => {
    const { to, ownId, id } = lmses;
    const others = ['videos/of-somebody-else/a', `videos/${ownId}/a`];
    const kinds = ['videos', 'scorm', 'cmi5', 'lesson-files', 'course-backups'];
    const its = kinds.map((kind) => `${kind}/${id}/early`);
    for (const key of [...others, ...its]) {
      await put(key);
    }
    const { working, letGo } = await heldInAFile();
    expect(await cancelArrival(to.db, ownId)).toMatchObject({ step: 'copying' });
    // Another server sees the cancel, but the first one is still in the middle of a file.
    await look();
    expect((await arrival())?.step).toBe('canceling');
    letGo();
    await working;
    expect(await deps.store.sizeOf(its[0])).toBe(1);
    await look();
    expect(await arrival()).toBeUndefined();
    expect(memory.keys().sort()).toEqual([...others].sort());
    expect(lines).toEqual([]);
  });

  it('keeps a canceled move until storage has let go of its files', async () => {
    await cancelArrival(lmses.to.db, lmses.ownId);
    await setWorker({ arrivingId: lmses.id });
    vi.spyOn(deps.store, 'deletePrefix').mockRejectedValueOnce(new Error('storage is down'));
    await look();
    expect(await arrival()).toMatchObject({ step: 'canceling', trouble: 'broken' });
    await setWorker({ workerUntil: new Date(0) });
    await look();
    expect(await arrival()).toBeUndefined();
  });

  it('deletes no file of the next move after it stood still for longer than its minute', async () => {
    const { to, ownId, id, origin, adminId } = lmses;
    const file = `videos/${id}/a`;
    await cancelArrival(to.db, ownId);
    await setWorker({ arrivingId: id });
    const { sealedKey, sealedWith } = (await arrival()) as Arrival;
    const { deletePrefix } = deps.store;
    vi.spyOn(deps.store, 'deletePrefix').mockImplementationOnce(async (...args) => {
      // Meanwhile another server clears up, and the same company begins to arrive again.
      await setWorker({ workerUntil: new Date(0) });
      await look();
      expect(await arrival()).toBeUndefined();
      const size = { counts: {}, files: 0, bytes: 0, company: 'Oak' };
      const whose = { organisationId: ownId, origin, adminId };
      await saveArrival(to.db, { ...whose, ...size, sealedKey, sealedWith });
      await put(file);
      await deletePrefix(...args);
    });
    await look();
    expect(await deps.store.sizeOf(file)).toBe(1);
    expect(await arrival()).toMatchObject({ step: 'connected', trouble: null });
    expect(lines).toEqual([]);
  });

  it('leaves no file of the empty company behind when the other one opens', async () => {
    const { ownId, id } = lmses;
    await put(`videos/${ownId}/late`);
    await look();
    expect(await isOpenHere()).toBe(true);
    expect(memory.keys().filter((key) => key.includes(ownId))).toEqual([]);
    expect(lines).toEqual([expect.objectContaining({ organisationId: id })]);
  });

  const ownFiles = () => memory.keys().filter((key) => key.includes(lmses.ownId));
  /** Holds this server at one kind of files of the empty company until the test lets go. */
  const heldClearing = async (kind: string) => {
    for (const each of ['videos', 'scorm', 'cmi5']) {
      await put(`${each}/${lmses.ownId}/early`);
    }
    const letGo = Promise.withResolvers<void>();
    const reached = Promise.withResolvers<void>();
    const { deletePrefix } = deps.store;
    let held = false;
    vi.spyOn(deps.store, 'deletePrefix').mockImplementation(async (prefix, mayGoOn) => {
      if (!held && prefix === `${kind}/${lmses.ownId}/`) {
        held = true;
        reached.resolve();
        await letGo.promise;
      }
      await deletePrefix(prefix, mayGoOn);
    });
    const working = look();
    await reached.promise;
    return { working, letGo: letGo.resolve };
  };

  it.each([
    ['videos', 3],
    ['scorm', 2],
    ['cmi5', 1],
  ])(
    'leaves no file behind when it stopped before the %s of the empty company',
    async (kind, n) => {
      const { working, letGo } = await heldClearing(kind);
      expect(ownFiles()).toHaveLength(n);
      // The next server finds the move, and so the files.
      expect(await arrival()).toMatchObject({ step: 'opening' });
      expect(await isOpenHere()).toBe(false);
      await setWorker({ workerUntil: new Date(0) });
      await look();
      expect(await isOpenHere()).toBe(true);
      expect(ownFiles()).toEqual([]);
      // The first one was only slow. It finds that the move is over, and leaves it at that.
      letGo();
      await working;
      expect(lines.map(({ msg }) => msg)).toEqual(['a company moved in']);
    },
  );

  it('touches no file of a company that stays, or that has something in it, before it is gone', async () => {
    const { to, ownId, id } = lmses;
    const seen: boolean[] = [];
    const { deletePrefix } = deps.store;
    vi.spyOn(deps.store, 'deletePrefix').mockImplementation(async (...args) => {
      seen.push((await to.db.$count(organisations, eq(organisations.id, ownId))) === 0);
      await deletePrefix(...args);
    });
    await put(`videos/${ownId}/early`);
    beforeAnswer('/move/finish', () => setWorker({ arrivingId: randomUUID() }));
    await look();
    expect(await arrival()).toMatchObject({ step: 'opening', trouble: 'not_arriving' });
    expect([seen, ownFiles()]).toEqual([[], [`videos/${ownId}/early`]]);

    await seedPerson(to.db, ownId);
    await setWorker({ arrivingId: id, workerUntil: new Date(0) });
    await look();
    expect(await isOpenHere()).toBe(true);
    expect(seen).toEqual([true, true, true, true]);
    expect(ownFiles()).toEqual([]);
  });

  it('opens although storage does not delete the files of the empty company, and says so', async () => {
    const { ownId } = lmses;
    await put(`videos/${ownId}/early`);
    vi.spyOn(deps.store, 'deletePrefix').mockRejectedValue(new Error('storage is down'));
    await look();
    expect(await isOpenHere()).toBe(true);
    const left = 'the files of the empty company are still in storage';
    expect(lines.map(({ msg }) => msg)).toEqual(['a company moved in', left]);
  });

  it('leaves the rest to the next server when it is told to stop while it clears', async () => {
    const { ownId } = lmses;
    const stop = new AbortController();
    const { deletePrefix } = deps.store;
    const once = vi.spyOn(deps.store, 'deletePrefix').mockImplementation(async (...args) => {
      await deletePrefix(...args);
      stop.abort();
    });
    await put(`cmi5/${ownId}/early`);
    await lookForArrival(deps, stop.signal);
    expect(await arrival()).toMatchObject({ step: 'opening', worker: null, trouble: null });
    expect(ownFiles()).toHaveLength(1);
    once.mockRestore();
    await look();
    expect(await isOpenHere()).toBe(true);
    expect(ownFiles()).toEqual([]);
  });

  it('stops without a word once another server has the copy', async () => {
    const { working, letGo } = await heldInAFile();
    const worker = randomUUID();
    await setWorker({ worker });
    const before = await arrival();
    await sleep(100);
    letGo();
    await working;
    expect(await arrival()).toEqual(before);
    expect(lines).toEqual([]);
  });

  it('keeps the admin an admin when a sign-in group had made them one', async () => {
    const { from, to, personId } = lmses;
    const theirs = eq(roleAssignments.userId, personId);
    await from.db.update(roleAssignments).set({ source: 'group:it' }).where(theirs);
    await look();
    expect(await isOpenHere()).toBe(true);
    const held = await to.db.select().from(roleAssignments).where(theirs);
    expect(held.map(({ role, source }) => `${role} ${source}`).sort()).toEqual([
      `${ROLE} group:it`,
      `${ROLE} manual`,
    ]);
  });

  it('opens by itself after trouble at the very end, also without the key', async () => {
    const stop = new AbortController();
    beforeAnswer('/move/finish', () => Promise.resolve(stop.abort()));
    await lookForArrival(deps, stop.signal);
    expect(await arrival()).toMatchObject({ step: 'finishing' });
    expect(await lmses.isClosed()).toBe(true);
    const last = { step: 'opening', trouble: 'broken', sealedKey: 'of another install' } as const;
    await lmses.to.db.update(schema.companyArrivals).set(last);
    await look();
    expect(await isOpenHere()).toBe(true);
  });

  it('waits for an old LMS that is gone, until the operator opens the company', async () => {
    const { to, id, server } = lmses;
    const slug = 'oak-here';
    server.prependListener('request', (req, res) => {
      if (req.url === '/move/finish') {
        res.end = () => res.destroy() as never;
      }
    });
    const silent = { ...deps, sayAfterMs: 1 };
    await lookForArrival(silent, signal);
    expect(await arrival()).toMatchObject({ step: 'finishing', trouble: 'later' });
    expect(await isOpenHere()).toBe(false);
    // It goes on by itself, so an old LMS that comes back is enough.
    await lookForArrival(silent, signal);
    expect(lines.map(({ msg }) => msg)).toContain('a move waits');
    await to.db.update(organisations).set({ slug }).where(eq(organisations.id, id));
    expect(await openWithoutOldLms(to.db, slug)).toBe(true);
    await look();
    expect(await isOpenHere()).toBe(true);
  });

  it('says which file the old LMS has lost, and goes on once it is back', async () => {
    const { oldStore, files } = lmses;
    const file = files.find(({ of }) => of === 'video') as MovedFile;
    const { key, size: length, contentType, id: videoId } = file;
    await oldStore.deletePrefix(key);
    await look();
    const [video] = await lmses.from.db.select().from(videos).where(eq(videos.id, videoId));
    const troubleFile = video.fileName;
    expect(await arrival()).toMatchObject({ trouble: 'file_missing', troubleFile });
    await oldStore.put(key, Readable.from([bytesOf(file)]), { length, contentType });
    await startArrival(lmses.to.db, lmses.ownId);
    await look();
    expect(await isOpenHere()).toBe(true);
  });

  it('copies nothing from an LMS of another version', async () => {
    otherVersion(lmses);
    await look();
    expect(await arrival()).toMatchObject({ trouble: 'other_version', arrivingId: null });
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

  it('retains an import failure and its retry request through an idle poll', async () => {
    otherVersion(lmses);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const stop = startMovingIn(deps);
    try {
      const failure = await vi.waitFor(async () => {
        const [run] = await readJobs(deps.db);
        expect(run).toMatchObject({ outcome: 'failed', failures: 1 });
        return run;
      });
      expect(await requestRetry(deps.db, 'company-import', failure.runId)).toBe('requested');
      await vi.advanceTimersByTimeAsync(5_000);
      await stop();
      expect(await readJobs(deps.db)).toMatchObject([
        { runId: failure.runId, outcome: 'failed', retryRunId: failure.runId },
      ]);
      expect(await arrival()).toMatchObject({ trouble: 'other_version' });
    } finally {
      await stop();
      vi.useRealTimers();
    }
  });

  it('starts and heartbeats an import claimed between idle polls', async () => {
    expect(await claimArrival(deps.db, randomUUID())).toBeDefined();
    const put = deps.store.put.bind(deps.store);
    const release = Promise.withResolvers<void>();
    const reached = Promise.withResolvers<void>();
    const copy = vi.spyOn(deps.store, 'put').mockImplementation(async (...args) => {
      reached.resolve();
      await release.promise;
      await put(...args);
    });
    const updates = vi.spyOn(lmses.to.db, 'update');
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const stop = startMovingIn(deps);
    try {
      await vi.waitFor(() => expect(updates).toHaveBeenCalledWith(schema.companyArrivals));
      await arrival();
      await lmses.to.db.update(schema.companyArrivals).set({ worker: null, workerUntil: null });
      await vi.advanceTimersByTimeAsync(5_000);
      await reached.promise;
      const [started] = await readJobs(deps.db);
      expect(started).toMatchObject({ outcome: 'running', finishedAt: null });
      const claims = updates.mock.calls.filter(
        ([table]) => table === schema.companyArrivals,
      ).length;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(updates.mock.calls.filter(([table]) => table === schema.companyArrivals)).toHaveLength(
        claims,
      );
      await vi.advanceTimersByTimeAsync(25_000);
      await vi.waitFor(async () => {
        const [current] = await readJobs(deps.db);
        expect(current.runId).toBe(started.runId);
        expect(current.heartbeatAt.getTime()).toBeGreaterThan(started.heartbeatAt.getTime());
      });
      expect(copy).toHaveBeenCalledTimes(1);
      release.resolve();
      await vi.waitFor(async () => expect(await isOpenHere()).toBe(true));
    } finally {
      release.resolve();
      await stop();
      vi.useRealTimers();
    }
    expect(await readJobs(deps.db)).toMatchObject([{ outcome: 'worked' }]);
  }, 30_000);

  it('does not strand a move when another server already owns the job retry', async () => {
    const failed = await startJob(deps.db, 'company-import');
    if (!failed) {
      throw new Error('Expected initial run');
    }
    await finishJob(deps.db, 'company-import', failed, { outcome: 'failed', failures: 1 });
    expect(await requestRetry(deps.db, 'company-import', failed)).toBe('requested');
    const retry = await startJob(deps.db, 'company-import', true);
    expect(retry).toEqual(expect.any(String));
    const stop = startMovingIn(deps);
    try {
      await vi.waitFor(async () => expect(await isOpenHere()).toBe(true), 15_000);
      expect(await arrival()).toBeUndefined();
      expect(await readJobs(deps.db)).toMatchObject([{ runId: retry, outcome: 'running' }]);
    } finally {
      await stop();
    }
  });

  it('completes the claimed move once even if writing its status fails', async () => {
    vi.spyOn(deps.db, 'insert').mockImplementationOnce(() => {
      throw new Error('tracking unavailable');
    });
    const stop = startMovingIn(deps);
    try {
      await vi.waitFor(async () => expect(await isOpenHere()).toBe(true), 15_000);
      expect(await arrival()).toBeUndefined();
      expect(lines.filter(({ msg }) => msg === 'a company moved in')).toHaveLength(1);
      expect(lines).toContainEqual({ level: 'warn', msg: 'background job tracking unavailable' });
    } finally {
      await stop();
    }
  });

  it('records a failed arrival claim without swallowing the warning', async () => {
    vi.spyOn(deps.db, 'update').mockImplementationOnce(() => {
      throw new Error('arrival claim unavailable');
    });
    const stop = startMovingIn(deps);
    try {
      await vi.waitFor(async () => {
        expect(await readJobs(deps.db)).toMatchObject([{ outcome: 'failed', failures: 1 }]);
      });
      expect(lines).toContainEqual(
        expect.objectContaining({
          level: 'error',
          msg: 'could not look for a move',
        }),
      );
      expect(await arrival()).toMatchObject({ worker: null, trouble: null });
    } finally {
      await stop();
    }
  });
});
