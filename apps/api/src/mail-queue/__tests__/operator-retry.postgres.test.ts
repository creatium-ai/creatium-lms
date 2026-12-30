import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { schema, startJob } from '@open-lms/db';
import { openRealPostgres, seedOrganisation, seedPerson, type TestDb } from '@open-lms/db/testing';
import { fakeMailer } from '../../mail/mailer.js';
import { sendWaiting, type MailQueue } from '../send.js';
import { startMailQueue } from '../start.js';

const { backgroundJobs, mailQueue, mailQueueTurn } = schema;
const url = process.env.TEST_POSTGRES_URL;
const run = promisify(execFile);

async function jobs(address: URL, ...args: string[]) {
  const result = await run(
    process.execPath,
    ['--import', 'tsx', '../../packages/db/src/background-jobs/main.ts', ...args],
    {
      cwd: new URL('../../../', import.meta.url),
      env: { ...process.env, DATABASE_URL: address.toString() },
      timeout: 60_000,
    },
  );
  return result.stdout.trim();
}

async function enqueue(db: TestDb, organisationId: string) {
  const userId = await seedPerson(db, organisationId, { status: 'active' });
  await db.insert(mailQueue).values({ organisationId, userId, kind: 'news', key: userId });
  return userId;
}

function queueOf(db: TestDb, mailer: MailQueue['mailer']): MailQueue {
  return {
    db,
    mailer,
    log: () => undefined,
    writers: {
      news: async (_db, { userId }) => ({
        to: 'fixture@example.test',
        subject: userId,
        html: 'fixture',
        text: 'fixture',
      }),
    },
  };
}

it.skipIf(!url)(
  'lets an operator retry one stopped mail run without repeating uncertain mail',
  async () => {
    const pg = await openRealPostgres(url ?? '', 'operator_retry');
    const db = pg.db as unknown as TestDb;
    let stop: (() => Promise<void>) | undefined;
    try {
      const address = new URL(url ?? '');
      const { rows: databases } = await pg.pool.query<{ name: string }>(
        'select current_database() as name',
      );
      const [database] = databases;
      if (!database?.name.startsWith('operator_retry_')) {
        throw new Error('Expected a scratch database');
      }
      address.pathname = '/' + database.name;
      const org = await seedOrganisation(db);
      const oldRun = await startJob(db, 'mail');
      if (!oldRun) {
        throw new Error('Expected an original run');
      }
      const uncertain = await enqueue(db, org);
      const timeout = fakeMailer(() => ({ outcome: 'failed', reason: 'DEADLINE', unsure: true }));
      await sendWaiting(queueOf(db, timeout), new AbortController().signal);
      expect(timeout.sent.map(({ subject }) => subject)).toEqual([uncertain]);
      const waiting = await enqueue(db, org);
      await db.update(mailQueueTurn).set({ pausedUntil: new Date(0) });
      await db.update(backgroundJobs).set({ heartbeatAt: sql`now() - interval '3 minutes'` });

      const original = JSON.parse(await jobs(address, 'list'));
      expect(original).toMatchObject([{ name: 'mail', runId: oldRun, stopped: true }]);
      expect(await jobs(address, 'retry', 'mail', oldRun)).toBe('requested');
      expect(await jobs(address, 'retry', 'mail', oldRun)).toBe('already_requested');
      expect(await db.select().from(backgroundJobs)).toMatchObject([
        { runId: oldRun, retryRunId: oldRun, outcome: 'running' },
      ]);

      const recovered = fakeMailer();
      let claimedRetry: string | null | undefined;
      stop = startMailQueue({
        ...queueOf(db, recovered),
        fill: async () => {
          const [job] = await db.select().from(backgroundJobs);
          claimedRetry = job?.retryRunId;
          return 0;
        },
      });
      await expect
        .poll(async () => (await db.select().from(backgroundJobs))[0]?.outcome, { timeout: 20_000 })
        .toBe('worked');
      const stopWorker = stop;
      stop = undefined;
      await stopWorker();
      expect(claimedRetry).toBe(oldRun);

      const final = JSON.parse(await jobs(address, 'list'));
      expect(final).toMatchObject([
        { name: 'mail', outcome: 'worked', stopped: false, retryRunId: null },
      ]);
      expect(final[0].runId).not.toBe(oldRun);
      expect(recovered.sent.map(({ subject }) => subject)).toEqual([waiting]);
      const rows = await db.select().from(mailQueue);
      expect(rows.find(({ userId }) => userId === uncertain)).toMatchObject({ state: 'unsure' });
      expect(rows.find(({ userId }) => userId === waiting)).toMatchObject({ state: 'sent' });
      await expect(jobs(address, 'retry', 'mail', oldRun)).rejects.toMatchObject({
        code: 1,
        stdout: 'refused\n',
      });
    } finally {
      try {
        await stop?.();
      } finally {
        await pg.close();
      }
    }
  },
  240_000,
);
