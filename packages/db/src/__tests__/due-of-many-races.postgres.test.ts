import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type DueValues } from '../learning-paths/index.js';
import { DUE_OF_MANY, recordedIn, type DueOfMany } from './due-of-many.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';
import { partOf, whileChanging } from './while-changing.js';

const url = process.env.TEST_POSTGRES_URL;
const NONE: DueValues = { kind: 'none' };
const WEEK: DueValues = { kind: 'relative', days: 7 };
const MONTH: DueValues = { kind: 'relative', days: 30 };

describe.runIf(url)('two admins who move the due date of many at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;
  let given: DueOfMany;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'due_of_many_races');
    db = real.db as unknown as TestDb;
  });
  afterAll(async () => {
    await real.close();
  });

  describe.each(DUE_OF_MANY)('for %s', (_what, { give, change, now }) => {
    beforeEach(async () => {
      org = await seedOrganisation(db);
      given = await give(db, org);
    });
    const first = (other: TestDb) => change(partOf(other), given, { due: WEEK, dueWas: NONE });
    const second = (due: DueValues) => () => change(db, given, { due, dueWas: NONE });

    it('the second waits for the first, and is refused because they saw none', async () => {
      expect(await whileChanging(real, first, second(MONTH))).toBe('due_moved');
      expect(await now(db, given)).toEqual(WEEK);
      expect(await recordedIn(db, org)).toHaveLength(1);
    });

    it('the second waits for the first, and is fine with the same date', async () => {
      expect(await whileChanging(real, first, second(WEEK))).toBe('changed');
      expect(await now(db, given)).toEqual(WEEK);
    });
  });
});
