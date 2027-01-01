import { readJobs, requestRetry, schema, type Database } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPage, seedPicture } from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { startPageSweep } from '../sweep.js';

const JOB = 'lesson-pages';
const { lessonPages, lessonPictures } = schema;
const OLD = sql`now() - interval '31 days'`;

async function round(db: Database, previous?: string) {
  const log = vi.fn();
  const stop = startPageSweep(db, log);
  try {
    const job = await vi.waitFor(
      async () => {
        const run = (await readJobs(db)).find(({ name }) => name === JOB);
        if (!run) {
          throw new Error('Expected a recorded lesson page sweep');
        }
        expect(run.runId).not.toBe(previous);
        expect(run.finishedAt).toBeInstanceOf(Date);
        return run;
      },
      { timeout: 5_000 },
    );
    return { job, log };
  } finally {
    await stop();
  }
}

it.each([
  { broken: 'lesson_pages', outcome: 'failed', pagesLeft: 1, retry: 'requested' },
  { broken: 'lesson_pictures', outcome: 'partly', pagesLeft: 0, retry: 'refused' },
])(
  'reports $outcome when deleting from $broken fails',
  async ({ broken, outcome, pagesLeft, retry }) => {
    const { db, close } = await openTestDb();
    try {
      const org = await seedOrganisation(db);
      const { pageId } = await seedPage(db, org);
      const picture = await seedPicture(db, org);
      const pageIdIs = eq(lessonPages.id, pageId);
      const pictureIdIs = eq(lessonPictures.id, picture);
      await db.update(lessonPages).set({ updatedAt: OLD }).where(pageIdIs);
      await db.update(lessonPictures).set({ createdAt: OLD }).where(pictureIdIs);
      await db.execute(sql`create function fail_cleanup() returns trigger language plpgsql as $$
      begin raise exception 'synthetic lesson cleanup failure'; end $$`);
      const table = sql.identifier(broken);
      await db.execute(sql`create trigger fail_cleanup before delete on ${table}
      for each row execute function fail_cleanup()`);

      const { job, log } = await round(db);
      expect(await db.$count(lessonPages, pageIdIs)).toBe(pagesLeft);
      expect(await db.$count(lessonPictures, pictureIdIs)).toBe(1);
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ level: 'error', msg: 'lesson page sweep failed' }),
      );
      expect(job).toMatchObject({ name: JOB, outcome, failures: 1 });
      expect(await requestRetry(db, JOB, job.runId)).toBe(retry);
      if (pagesLeft === 0) {
        expect(log).toHaveBeenCalledWith({
          level: 'info',
          msg: 'unused lesson pages removed',
          pages: 1,
          pictures: 0,
        });
      }

      await db.execute(sql`drop trigger fail_cleanup on ${table}`);
      const recovered = await round(db, job.runId);
      expect(recovered.job).toMatchObject({ name: JOB, outcome: 'worked', failures: 0 });
      expect(recovered.log).toHaveBeenCalledWith({
        level: 'info',
        msg: 'unused lesson pages removed',
        pages: pagesLeft,
        pictures: 1,
      });
      expect(await db.$count(lessonPages, pageIdIs)).toBe(0);
      expect(await db.$count(lessonPictures, pictureIdIs)).toBe(0);
    } finally {
      await close();
    }
  },
);
