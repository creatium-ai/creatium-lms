import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENDED, setEnd } from '../../../__tests__/access-end.js';
import { finishedAt, hideItem } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { removeEnrolment } from '../../enrolments.js';
import { confirmCompletion } from '../../progress.js';
import { REVISE, seedAssignment } from './assignment-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const rowsOf = (attemptId: string) =>
  t.db.select().from(schema.handIns).where(eq(schema.handIns.attemptId, attemptId));

describe('handing in', () => {
  it('keeps the work, which waits and completes nothing', async () => {
    const a = await seedAssignment(t.db, org);
    expect(await a.read()).toEqual({ status: 'found', versions: [], files: [], canHandIn: true });

    expect(await a.handIn('My plan')).toMatchObject({
      status: 'handed_in_now',
      versions: [{ number: 1, body: 'My plan', decision: null }],
    });

    expect(await a.read()).toMatchObject({ status: 'found', versions: [{ number: 1 }] });
    expect(await finishedAt(t.db, a.id)).toBeNull();
  });

  it('adds nothing when the same press arrives again', async () => {
    const a = await seedAssignment(t.db, org);
    const id = randomUUID();
    await a.handIn('My plan', id);
    expect(await a.handIn('My plan', id)).toMatchObject({ status: 'handed_in_now' });
    expect(await a.handIn('My plan', id.toUpperCase())).toMatchObject({ status: 'handed_in_now' });
    expect(await rowsOf(a.attemptId)).toHaveLength(1);
  });

  it('refuses other work while one version waits, and keeps that version', async () => {
    const a = await seedAssignment(t.db, org);
    const id = randomUUID();
    await a.handIn('My plan', id);
    expect(await a.handIn('Another plan')).toEqual({ status: 'handed_in' });
    expect(await a.handIn('Another plan', id)).toEqual({ status: 'handed_in' });
    expect(await rowsOf(a.attemptId)).toMatchObject([{ body: 'My plan' }]);
  });

  it('takes a new version once changes were asked for, and none after it is accepted', async () => {
    const a = await seedAssignment(t.db, org);
    await a.review(await a.handedIn('First'), REVISE);
    const second = await a.handedIn('Second');
    expect(await a.read()).toMatchObject({
      versions: [
        { number: 2, body: 'Second', decision: null },
        { number: 1, body: 'First', decision: 'revise', comment: 'Add an ending.', score: 40 },
      ],
    });
    await a.review(second);
    expect(await a.handIn('Third')).toEqual({ status: 'handed_in' });
  });

  it('takes only what the assignment asks for', async () => {
    const a = await seedAssignment(t.db, org);
    await t.db
      .update(schema.courseItems)
      .set({ handInWays: 'link' })
      .where(eq(schema.courseItems.id, a.items[0]));
    expect(await a.handIn('Words')).toEqual({ status: 'handed_in' });
  });

  it('is nobody else’s: not of a colleague, and not of another company', async () => {
    const a = await seedAssignment(t.db, org);
    const b = await seedAssignment(t.db, org);
    await a.handedIn();
    const stranger = { userId: b.userId };
    expect(await a.handIn('Mine now', randomUUID(), stranger)).toEqual({ status: 'not_found' });
    const elsewhere = { organisationId: await seedOrganisation(t.db) };
    expect(await a.handIn('Mine now', randomUUID(), elsewhere)).toEqual({ status: 'not_found' });
    expect(await rowsOf(a.attemptId)).toHaveLength(1);
  });

  it('does not tell that an id is in use for someone else', async () => {
    const a = await seedAssignment(t.db, org);
    const b = await seedAssignment(t.db, org);
    const id = await a.handedIn('Theirs');
    expect(await b.handIn('Theirs', id)).toEqual({ status: 'handed_in' });
    expect(await b.read()).toMatchObject({ status: 'found', versions: [] });
  });

  it('is not finished by the learner’s own word', async () => {
    const a = await seedAssignment(t.db, org);
    expect(await confirmCompletion(t.db, a.mine)).toEqual({ status: 'wrong_rule' });
  });
});

describe('work of a course that is closed to the learner', () => {
  type Seeded = Awaited<ReturnType<typeof seedAssignment>>;
  const CLOSED: [string, (a: Seeded) => Promise<unknown>, string][] = [
    [
      'they were taken out',
      (a) => removeEnrolment(t.db, { organisationId: org, courseId: a.courseId, userId: a.userId }),
      'not_enrolled',
    ],
    ['their access ended', (a) => setEnd(t.db, a, ENDED), 'access_ended'],
    [
      'it is not published',
      (a) => setPublished(t.db, unnamed(org), a.courseId, false),
      'not_published',
    ],
    ['the lesson is gone', (a) => hideItem(t.db, a.items[0]), 'item_not_found'],
    [
      'the lesson only opens next week',
      (a) =>
        t.db
          .update(schema.courseItems)
          .set({ opensAfterDays: 7 })
          .where(eq(schema.courseItems.id, a.items[0])),
      'item_not_found',
    ],
  ];

  it.each(CLOSED)('is not read or added to once %s', async (_when, close, status) => {
    const a = await seedAssignment(t.db, org);
    await a.handedIn();
    await close(a);
    expect(await a.read()).toEqual({ status });
    expect(await a.handIn('More')).toEqual({ status });
    // Closed, not lost.
    expect(await rowsOf(a.attemptId)).toHaveLength(1);
  });
});

it('goes when the person is deleted, and stays when who reviewed it is', async () => {
  const a = await seedAssignment(t.db, org);
  const trainer = await seedPerson(t.db, org);
  const id = await a.handedIn();
  await t.db
    .update(schema.handIns)
    .set({ decision: 'accept', reviewedAt: new Date(), reviewedBy: trainer })
    .where(eq(schema.handIns.id, id));
  await t.db.delete(schema.users).where(eq(schema.users.id, trainer));
  expect(await rowsOf(a.attemptId)).toMatchObject([{ decision: 'accept', reviewedBy: null }]);
  await t.db.delete(schema.users).where(eq(schema.users.id, a.userId));
  expect(await rowsOf(a.attemptId)).toEqual([]);
});
