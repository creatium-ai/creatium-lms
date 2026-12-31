import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { setPublished } from '../../authoring.js';
import { removeEnrolment } from '../../enrolments.js';
import { countAssignments, findHandIn } from '../index.js';
import { ACCEPT, REVISE, seedAssignment } from './assignment-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const rowOf = async (id: string) =>
  (await t.db.select().from(schema.handIns).where(eq(schema.handIns.id, id)))[0];

const auditOf = (userId: string) =>
  t.db
    .select({ details: schema.auditEvents.details })
    .from(schema.auditEvents)
    .where(
      and(
        eq(schema.auditEvents.targetId, userId),
        eq(schema.auditEvents.action, 'enrolment.hand_in_reviewed'),
      ),
    );

describe('accepting', () => {
  it('completes the lesson, and the course with its last one', async () => {
    const a = await seedAssignment(t.db, org, ['Second task']);
    const first = await a.review(await a.handedIn(), { ...ACCEPT, score: 90 });
    expect(first).toMatchObject({
      status: 'saved',
      events: [{ type: 'lesson_completed', itemId: a.items[0], userId: a.userId }],
      found: { versions: [{ decision: 'accept', score: 90 }] },
    });
    expect(await finishedAt(t.db, a.id)).toBeNull();

    const attemptId = await a.attemptOf(a.items[1]);
    const id = crypto.randomUUID();
    await a.handIn('More', id, { attemptId });
    const last = await a.review(id);
    expect(last.status === 'saved' && last.events.map(({ type }) => type)).toEqual([
      'lesson_completed',
      'course_completed',
    ]);
    expect(await finishedAt(t.db, a.id)).toEqual(expect.any(Date));
  });

  it('of an optional one completes that lesson, and the course only with the others', async () => {
    const a = await seedAssignment(t.db, org, ['Required task']);
    const { courseItems } = schema;
    await t.db.update(courseItems).set({ optional: true }).where(eq(courseItems.id, a.items[0]));
    const extra = await a.review(await a.handedIn());
    const typesOf = (result: typeof extra) =>
      result.status === 'saved' && result.events.map(({ type }) => type);
    expect(typesOf(extra)).toEqual(['lesson_completed']);
    expect(await finishedAt(t.db, a.id)).toBeNull();

    const attemptId = await a.attemptOf(a.items[1]);
    const id = crypto.randomUUID();
    await a.handIn('More', id, { attemptId });
    expect(typesOf(await a.review(id))).toEqual(['lesson_completed', 'course_completed']);
  });

  it('of an optional one still works once the course is completed', async () => {
    const a = await seedAssignment(t.db, org, ['Required task']);
    const { courseItems } = schema;
    await t.db.update(courseItems).set({ optional: true }).where(eq(courseItems.id, a.items[0]));
    const attemptId = await a.attemptOf(a.items[1]);
    const id = crypto.randomUUID();
    await a.handIn('More', id, { attemptId });
    await a.review(id);
    expect(await finishedAt(t.db, a.id)).toEqual(expect.any(Date));
    expect(await a.review(await a.handedIn())).toMatchObject({
      status: 'saved',
      events: [{ type: 'lesson_completed', itemId: a.items[0] }],
    });
  });

  it('changes no skill level, whatever the score', async () => {
    const a = await seedAssignment(t.db, org);
    await a.review(await a.handedIn(), { ...ACCEPT, score: 100 });
    const levels = await t.db
      .select()
      .from(schema.learnerSkillLevels)
      .where(eq(schema.learnerSkillLevels.userId, a.userId));
    expect(levels).toEqual([]);
  });

  it('is in the audit log once, without what was written', async () => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    const answer = { ...ACCEPT, comment: 'Well done.' };
    await a.review(id, answer);
    expect(await a.review(id, answer)).toMatchObject({ status: 'saved', events: [] });
    expect(await auditOf(a.userId)).toEqual([
      { details: { courseId: a.courseId, decision: 'accept' } },
    ]);
  });
});

describe('asking for changes', () => {
  it('completes nothing and says what to change', async () => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    expect(await a.review(id, REVISE)).toMatchObject({ status: 'saved', events: [] });
    expect(await rowOf(id)).toMatchObject({ decision: 'revise', comment: 'Add an ending.' });
    expect(await finishedAt(t.db, a.id)).toBeNull();
  });

  it('leaves a newer version alone when it comes late', async () => {
    const a = await seedAssignment(t.db, org);
    const first = await a.handedIn('First');
    await a.review(first, REVISE);
    const second = await a.handedIn('Second');
    expect(await a.review(first)).toEqual({ status: 'reviewed' });
    expect(await rowOf(second)).toMatchObject({ decision: null });
    expect(await rowOf(first)).toMatchObject({ decision: 'revise' });
  });

  it('does not go over the answer someone else gave', async () => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    await a.review(id);
    expect(await a.review(id, REVISE)).toEqual({ status: 'reviewed' });
    expect(await rowOf(id)).toMatchObject({ decision: 'accept' });
  });
});

describe('who may see a hand-in', () => {
  it('is nobody of another team or company', async () => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    const [team, other] = [await seedUnit(t.db, org), await seedUnit(t.db, org)];
    await t.db
      .insert(schema.orgUnitMembers)
      .values({ organisationId: org, orgUnitId: team, userId: a.userId });
    const over = (unit: string) => ({ organisationId: org, units: [unit] });
    expect((await a.list('waiting', over(team))).items).toHaveLength(1);
    expect((await a.list('waiting', over(other))).items).toEqual([]);

    const strangers = [over(other), wholeOrganisation(await seedOrganisation(t.db))];
    for (const scope of strangers) {
      expect(await findHandIn(t.db, { ...a.of, scope, handInId: id })).toBeUndefined();
      expect(await a.review(id, ACCEPT, scope)).toEqual({ status: 'not_found' });
    }
    expect(await rowOf(id)).toMatchObject({ decision: null });
  });

  it('ends for everyone when the learner is taken out of the course', async () => {
    const a = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    await removeEnrolment(t.db, { organisationId: org, courseId: a.courseId, userId: a.userId });
    expect((await a.list()).items).toEqual([]);
    expect(await findHandIn(t.db, { ...a.of, handInId: id })).toBeUndefined();
    expect(await a.review(id)).toEqual({ status: 'not_found' });
  });

  it('needs the course the work is for', async () => {
    const a = await seedAssignment(t.db, org);
    const b = await seedAssignment(t.db, org);
    const id = await a.handedIn();
    expect(await findHandIn(t.db, { ...b.of, handInId: id })).toBeUndefined();
  });
});

it('is not answered in a course that is not published', async () => {
  const a = await seedAssignment(t.db, org);
  const id = await a.handedIn();
  await setPublished(t.db, unnamed(org), a.courseId, false);
  expect(await a.review(id)).toEqual({ status: 'not_published' });
});

it('lists the newest version only, under what it waits for', async () => {
  const a = await seedAssignment(t.db, org);
  const first = await a.handedIn();
  await a.review(first, REVISE);
  const ids = async (show?: 'reviewed') =>
    (await a.list(show)).items.map(({ handIn }) => handIn.id);
  expect([await ids(), await ids('reviewed')]).toEqual([[], [first]]);
  const second = await a.handedIn('Second');
  expect([await ids(), await ids('reviewed')]).toEqual([[second], []]);
  expect(await countAssignments(t.db, a.of)).toBe(1);
});
