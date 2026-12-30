import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteJobRole } from '../job-delete.js';
import { setJobTitle } from '../job-write.js';
import { jobRoles, learnerProfiles } from '../schema.js';
import type { Database } from '../sign-in.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedJobRole, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

const url = process.env.TEST_POSTGRES_URL;

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

// The in-process database has one connection, so it cannot run two of these at once.
describe.skipIf(!url)(
  'a job title that is deleted while someone is given it',
  { timeout: 60_000 },
  () => {
    let pg: RealPostgres;
    let db: Database & OpenTestDb['db'];
    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'job_delete');
      db = pg.db as unknown as typeof db;
    });
    afterAll(() => pg.close());

    const waiting = async () =>
      (
        await pg.pool.query(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        )
      ).rowCount;

    /** Both wait at the row of the title, in this order, and then go on. */
    async function together(job: string, first: () => Promise<unknown>, second: typeof first) {
      const gate = await pg.pool.connect();
      try {
        await gate.query('begin');
        await gate.query('select 1 from job_roles where id = $1 for update', [job]);
        const one = first();
        await expect.poll(waiting, { timeout: 10_000 }).toBe(1);
        const two = second();
        await expect.poll(waiting, { timeout: 10_000 }).toBe(2);
        await gate.query('rollback');
        return await Promise.all([one, two]);
      } finally {
        await gate.query('rollback');
        gate.release();
      }
    }

    async function setUp() {
      const organisationId = await seedOrganisation(db);
      const id = await seedPerson(db, organisationId);
      const actor = { organisationId, id, requestId: null };
      const job = await seedJobRole(db, organisationId);
      const titleOf = async () => {
        const [row] = await db.select().from(learnerProfiles).where(eq(learnerProfiles.userId, id));
        return row?.jobRoleId ?? null;
      };
      return {
        job,
        titleOf,
        remove: () => deleteJobRole(db, actor, job),
        give: () => setJobTitle(db, actor, id, job, null),
        isThere: async () =>
          (await db.select().from(jobRoles).where(eq(jobRoles.id, job))).length === 1,
      };
    }

    it('stays when the person was first, and they keep it', async () => {
      const { job, give, remove, titleOf, isThere } = await setUp();
      const answers = await together(job, give, remove);
      expect(answers).toEqual(['saved', { refused: 'in_use', people: 1 }]);
      expect([await titleOf(), await isThere()]).toEqual([job, true]);
    });

    it('goes when the delete was first, and the person is told there is no such title', async () => {
      const { job, give, remove, titleOf, isThere } = await setUp();
      const answers = await together(job, remove, give);
      expect(answers).toEqual([{ deleted: true }, 'not_found']);
      expect([await titleOf(), await isThere()]).toEqual([null, false]);
    });
  },
);
