import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { enrolmentOf, joinGroup, seedRule } from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents } from '../../schema.js';
import { changeByHand, enrolByHand, removeByHand } from '../enrol-by-hand.js';

let t: OpenTestDb;
let org: string;
let course: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  course = await seedCourse(t.db, org);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
});

const MARCH = new Date('2990-03-10T23:59:59.000Z');
const APRIL = new Date('2990-04-10T23:59:59.000Z');
const MAY = new Date('2990-05-10T23:59:59.000Z');
const PAST = new Date('2020-01-01T23:59:59.000Z');

const who = async () => ({
  courseId: course,
  userId: await seedPerson(t.db, org, { status: 'active' }),
});
type Who = Awaited<ReturnType<typeof who>>;

async function enrolled(extra: { dueAt?: Date; endsAt?: Date } = {}): Promise<Who> {
  const person = await who();
  const end = extra.endsAt ? { at: extra.endsAt, was: null } : undefined;
  await enrolByHand(t.db, actor, { ...person, dueAt: extra.dueAt, end });
  return person;
}

const days = async ({ userId }: Who) => {
  const row = await enrolmentOf(t.db, userId, course);
  return row && { dueAt: row.dueAt, endsAt: row.endsAt };
};

/** The end records, as from and to. */
const ends = async () => {
  const rows = await t.db
    .select({ action: auditEvents.action, details: auditEvents.details })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, org))
    .orderBy(asc(auditEvents.createdAt));
  return rows.filter((row) => row.action === 'enrolment.end_changed').map((row) => row.details);
};
const said = (from: string, to: string) => ({ courseId: course, from, to });

const setEnd = (person: Who, at: Date | null, was: Date | null) =>
  changeByHand(t.db, actor, { ...person, end: { at, was } });

describe('setting the day access ends', () => {
  it('sets, moves and clears it, and records from and to each time', async () => {
    const person = await enrolled();
    expect(await setEnd(person, APRIL, null)).toMatchObject({ status: 'changed' });
    await setEnd(person, MAY, APRIL);
    await setEnd(person, null, MAY);
    expect((await days(person))?.endsAt).toBeNull();
    expect(await ends()).toEqual([
      said('none', '2990-04-10'),
      said('2990-04-10', '2990-05-10'),
      said('2990-05-10', 'none'),
    ]);
  });

  it('can be given while enrolling, with the due date', async () => {
    const person = await enrolled({ dueAt: MARCH, endsAt: APRIL });
    expect(await days(person)).toEqual({ dueAt: MARCH, endsAt: APRIL });
    expect(await ends()).toEqual([said('none', '2990-04-10')]);
  });

  it('records nothing when nothing changes, so a retry after a lost answer is harmless', async () => {
    const person = await enrolled({ endsAt: APRIL });
    expect(await setEnd(person, APRIL, null)).toMatchObject({ status: 'changed' });
    const again = await enrolByHand(t.db, actor, { ...person, end: { at: APRIL, was: null } });
    expect(again).toMatchObject({ status: 'enrolled', changed: false });
    expect(await ends()).toHaveLength(1);
  });

  it('refuses to undo a newer value its sender has not seen', async () => {
    const person = await enrolled({ endsAt: APRIL });
    await setEnd(person, MAY, APRIL);
    expect(await setEnd(person, MARCH, APRIL)).toEqual({ status: 'end_moved' });
    expect(await setEnd(person, null, APRIL)).toEqual({ status: 'end_moved' });
    const put = await enrolByHand(t.db, actor, { ...person, end: { at: APRIL, was: null } });
    expect(put).toEqual({ status: 'end_moved' });
    expect((await days(person))?.endsAt).toEqual(MAY);
    expect(await ends()).toHaveLength(2);
  });

  it('refuses a day already past, and enrols nobody who was to get one', async () => {
    const person = await enrolled();
    expect(await setEnd(person, PAST, null)).toEqual({ status: 'end_passed' });
    const other = await who();
    const put = await enrolByHand(t.db, actor, { ...other, end: { at: PAST, was: null } });
    expect(put).toEqual({ status: 'end_passed' });
    expect(await days(other)).toBeUndefined();
  });

  it('refuses an end before their due date', async () => {
    const person = await enrolled({ dueAt: APRIL });
    expect(await setEnd(person, MARCH, null)).toEqual({ status: 'end_before_due' });
    expect(await setEnd(person, APRIL, null)).toMatchObject({ status: 'changed' });
    const other = await who();
    const both = { ...other, dueAt: MAY, end: { at: APRIL, was: null } };
    expect(await enrolByHand(t.db, actor, both)).toEqual({ status: 'end_before_due' });
    expect(await days(other)).toBeUndefined();
  });

  it('refuses a due date past the end, until both move together', async () => {
    const person = await enrolled({ endsAt: APRIL });
    const due = await changeByHand(t.db, actor, { ...person, dueAt: MAY });
    expect(due).toEqual({ status: 'due_after_end' });
    const put = await enrolByHand(t.db, actor, { ...person, dueAt: MAY });
    expect(put).toEqual({ status: 'due_after_end' });
    const both = { ...person, dueAt: MAY, end: { at: MAY, was: APRIL } };
    expect(await changeByHand(t.db, actor, both)).toMatchObject({ status: 'changed' });
    expect(await days(person)).toEqual({ dueAt: MAY, endsAt: MAY });
  });

  it('is for someone only a rule enrolled too, whose due date stays with the rule', async () => {
    const person = await who();
    const group = await seedGroup(t.db, org);
    await seedRule(t.db, org, course, { kind: 'group', groupId: group });
    await joinGroup(t.db, { organisationId: org, userId: person.userId }, group);
    expect(await setEnd(person, APRIL, null)).toMatchObject({ status: 'changed' });
    const due = await changeByHand(t.db, actor, { ...person, dueAt: MARCH });
    expect(due).toEqual({ status: 'only_by_rule' });
  });

  it('starts over for someone removed and enrolled again', async () => {
    const person = await enrolled({ endsAt: APRIL });
    await removeByHand(t.db, actor, person);
    await enrolByHand(t.db, actor, { ...person, end: { at: MAY, was: null } });
    expect((await days(person))?.endsAt).toEqual(MAY);
    expect((await ends()).at(-1)).toEqual(said('none', '2990-05-10'));
  });
});
