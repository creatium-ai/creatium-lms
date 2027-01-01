import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedGroup } from '../../__tests__/groups.js';
import { seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { groups } from '../../schema.js';
import { createCalendarEvent } from '../change.js';
import { findCalendarEvent } from '../read.js';
import { LIMIT, madeEvent, newEvent, RIGHTS, save } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two people at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'calendar_events');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it('the second to change what both saw is told', async () => {
    const org = await seedOrganisation(db);
    const [one, two] = [await seedActor(db, org, 'it_admin'), await seedActor(db, org, 'it_admin')];
    const event = await madeEvent(db, one);
    const second = await whileChanging(
      pg,
      (other) => save(partOf(other), one, event, { title: 'First' }),
      () => save(db, two, event, { title: 'Second' }),
    );
    expect(second).toEqual({ ok: false, refused: 'changed' });
    const scope = { organisationId: org, all: true };
    expect(await findCalendarEvent(db, scope, event.id)).toMatchObject({ title: 'First' });
  });

  it('an event for a group that is being deleted is refused', async () => {
    const org = await seedOrganisation(db);
    const admin = await seedActor(db, org, 'it_admin');
    const groupId = await seedGroup(db, org);
    const event = newEvent({ audience: { kind: 'chosen', groupIds: [groupId], unitIds: [] } });
    const asked = { id: crypto.randomUUID(), limit: LIMIT, event };
    const answer = await whileChanging(
      pg,
      (other) => other.delete(groups),
      () => createCalendarEvent(db, admin, RIGHTS, asked),
    );
    expect(answer).toEqual({ ok: false, refused: 'no_audience' });
  });
});
