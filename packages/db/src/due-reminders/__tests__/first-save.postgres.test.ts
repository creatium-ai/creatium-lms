import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { dueReminderSettings } from '../../schema.js';
import { findReminderSettings, saveReminderSettings, type ReminderSettings } from '../settings.js';

// These need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const TIMES = 20;

// Without this, dropping the variable from CI would skip the tests below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

let real: RealPostgres;

describe.skipIf(!url)('two admins at the same moment', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'first_save');
  });
  afterAll(() => real.close());

  it.each(['the first change of all', 'a later change'])(
    'one saves %s and the other is told',
    async (which) => {
      for (let time = 0; time < TIMES; time += 1) {
        const org = await seedOrganisation(real.db);
        const was = await findReminderSettings(real.db, org);
        if (which === 'a later change') {
          await real.db.insert(dueReminderSettings).values({ organisationId: org, ...was });
        }
        const save = async (to: ReminderSettings) => {
          const admin = await seedActor(real.db, org, 'it_admin');
          return () => saveReminderSettings(real.db, admin, policy('roles'), { to, was });
        };
        const both = [
          await save({ ...was, enabled: true }),
          await save({ ...was, daysBefore: [3] }),
        ];
        const said = await Promise.all(both.map((change) => change()));
        expect(said.sort()).toEqual(['changed_meanwhile', 'saved']);
        expect(await auditAbout(real.db, org)).toHaveLength(1);
        const here = eq(dueReminderSettings.organisationId, org);
        expect(await real.db.$count(dueReminderSettings, here)).toBe(1);
      }
    },
  );
});
