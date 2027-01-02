import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedReportEmail, seedSavedReport } from '../../__tests__/saved-report-seeds.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { changeSavedReport } from '../change.js';
import { queueReportEmails } from '../schedule.js';
import { LIMITS, made, readerOf, report } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two windows at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'saved_reports');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it('the second to save what both saw is told, and nothing of it is kept', async () => {
    const owner = await seedActor(db, await seedOrganisation(db), 'it_admin');
    const { id, revision } = await made(db, owner);
    const save = (on: TestDb, name: string) =>
      changeSavedReport(on, owner, readerOf, { ...report({ name }), id, revision, limits: LIMITS });
    const second = await whileChanging(
      pg,
      (other) => save(partOf(other), 'First'),
      () => save(db, 'Second'),
    );
    expect(second).toEqual({ ok: false, refused: 'changed' });
  });

  it('a report that is due goes to the queue once, however many servers look', async () => {
    const organisationId = await seedOrganisation(db);
    const { id: userId } = await seedActor(db, organisationId, 'it_admin');
    const reportId = await seedSavedReport(db, organisationId, userId);
    await seedReportEmail(db, { organisationId, userId, reportId });
    const added = await Promise.all([1, 2, 3, 4].map(() => queueReportEmails(db)));
    expect(added.reduce((sum, one) => sum + one)).toBe(1);
  });
});
