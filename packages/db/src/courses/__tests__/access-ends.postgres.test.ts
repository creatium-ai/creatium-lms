import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setEnd } from '../../__tests__/access-end.js';
import { seedEnrolment } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

const url = process.env.TEST_POSTGRES_URL;

describe.runIf(url)('a write that began before the end and lands after it', () => {
  let real: RealPostgres;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'access_ends');
  });

  afterAll(async () => {
    await real.close();
  });

  it('is judged by when it began, and the next one is refused', async () => {
    const org = await seedOrganisation(real.db);
    const who = await seedEnrolment(real.db, org, { completionRule: 'on_confirm' });
    const launched = await launchCourse(real.db, who);
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    const owner = { ...who, attemptId: launched.attempt.id };
    const other = await real.pool.connect();
    try {
      const inTime = await real.db.transaction(async (tx) => {
        // The clock of this transaction stands from here; the end is set after it, and passes.
        await tx.execute(sql`select now()`);
        await setEnd(drizzle(other, { schema }), who, 0);
        return confirmCompletion(tx, owner);
      });
      expect(inTime.status).toBe('ok');
    } finally {
      other.release();
    }
    expect((await launchCourse(real.db, who)).status).toBe('access_ended');
  });
});
