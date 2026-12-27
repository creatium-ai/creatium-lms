import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type DueValues } from '../learning-paths/index.js';
import { enrolmentRuleCoverage } from '../schema.js';
import { DUE_OF_MANY, recordedIn, type DueOfMany } from './due-of-many.js';
import { withStatus } from './enrolment-rules.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

const NONE: DueValues = { kind: 'none' };
const APRIL: DueValues = { kind: 'fixed', at: '2990-04-10T23:59:59.000Z' };
const MAY: DueValues = { kind: 'fixed', at: '2990-05-10T23:59:59.000Z' };
const WEEK: DueValues = { kind: 'relative', days: 7 };
const MONTH: DueValues = { kind: 'relative', days: 30 };

let t: OpenTestDb;
let org: string;
let given: DueOfMany;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

describe.each(DUE_OF_MANY)('the due date of %s', (_what, { give, drop, change, now }) => {
  beforeEach(async () => {
    org = await seedOrganisation(t.db);
    await seedPerson(t.db, org, withStatus('active'));
    given = await give(t.db, org);
  });
  const send = (due: DueValues, dueWas?: DueValues) => change(t.db, given, { due, dueWas });

  it('is saved for a sender who saw what is there', async () => {
    expect(await send(APRIL, NONE)).toBe('changed');
    expect(await send(WEEK, APRIL)).toBe('changed');
    expect(await send(MONTH, WEEK)).toBe('changed');
    expect(await send(NONE, MONTH)).toBe('changed');
    expect(await now(t.db, given)).toEqual(NONE);
  });

  it.each([
    ['another day', MAY, APRIL, WEEK],
    ['another number of days', WEEK, MONTH, APRIL],
    ['a day where they saw none', APRIL, MONTH, NONE],
    ['none', APRIL, NONE, WEEK],
  ])('is not saved over with %s', async (_case, there, due, dueWas) => {
    await send(there);
    const before = await recordedIn(t.db, org);
    expect(await send(due, dueWas)).toBe('due_moved');
    expect(await now(t.db, given)).toEqual(there);
    expect(await recordedIn(t.db, org)).toEqual(before);
  });

  it('takes a repeat of a change that is saved already', async () => {
    await send(MONTH, NONE);
    expect(await send(MONTH, NONE)).toBe('changed');
    expect(await now(t.db, given)).toEqual(MONTH);
  });

  it('is compared as an instant, whatever offset it came with', async () => {
    await send(APRIL);
    const seen: DueValues = { kind: 'fixed', at: '2990-04-11T01:59:59+02:00' };
    expect(await send(MAY, seen)).toBe('changed');
  });

  it('is written whatever is there for a sender who does not say what they saw', async () => {
    await send(APRIL);
    expect(await send(MONTH)).toBe('changed');
    expect(await now(t.db, given)).toEqual(MONTH);
  });

  it('is gone, not moved, once it was taken away', async () => {
    await drop(t.db, given);
    expect(await send(MAY, APRIL)).toBe('not_found');
  });
});

it('refused, a due date in days does not start again for those who have the course', async () => {
  const [, rule] = DUE_OF_MANY[0];
  org = await seedOrganisation(t.db);
  await seedPerson(t.db, org, withStatus('active'));
  given = await rule.give(t.db, org);
  await rule.change(t.db, given, { due: WEEK });
  const since = new Date('2026-01-01T00:00:00.000Z');
  const ofRule = eq(enrolmentRuleCoverage.ruleId, given.id);
  await t.db.update(enrolmentRuleCoverage).set({ since }).where(ofRule);
  expect(await rule.change(t.db, given, { due: MONTH, dueWas: NONE })).toBe('due_moved');
  const covered = await t.db.select().from(enrolmentRuleCoverage).where(ofRule);
  expect(covered.map((row) => row.since)).toEqual([since]);
});
