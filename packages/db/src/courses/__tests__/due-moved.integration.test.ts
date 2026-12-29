import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { enrolmentOf } from '../../__tests__/enrolment-rules.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents } from '../../schema.js';
import { changeByHand, enrolByHand, removeByHand } from '../enrol-by-hand.js';

const MARCH = new Date('2990-03-10T23:59:59.000Z');
const APRIL = new Date('2990-04-10T23:59:59.000Z');
const MAY = new Date('2990-05-10T23:59:59.000Z');

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let person: { courseId: string; userId: string };

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
  const userId = await seedPerson(t.db, org, { status: 'active' });
  person = { courseId: await seedCourse(t.db, org), userId };
});

const dueNow = async () => (await enrolmentOf(t.db, person.userId, person.courseId))?.dueAt;
const recorded = async () => {
  const rows = await t.db
    .select({ action: auditEvents.action })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, org))
    .orderBy(asc(auditEvents.createdAt));
  return rows.map(({ action }) => action);
};

const enrolled = (dueAt?: Date) => enrolByHand(t.db, actor, { ...person, dueAt });
const move = (dueAt: Date | null, dueWas?: Date | null) =>
  changeByHand(t.db, actor, { ...person, dueAt, dueWas });

const WRITERS = [
  ['changing it', changeByHand, 'changed'],
  ['enrolling them again', enrolByHand, 'enrolled'],
] as const;

describe.each(WRITERS)('a due date moved by %s', (_what, write, ok) => {
  const send = (dueAt: Date | null, dueWas?: Date | null) =>
    write(t.db, actor, { ...person, dueAt, dueWas });

  it('is saved for a sender who saw the date that is there', async () => {
    await enrolled(APRIL);
    expect(await send(MAY, APRIL)).toMatchObject({ status: ok });
    expect(await send(null, MAY)).toMatchObject({ status: ok });
    expect(await send(MARCH, null)).toMatchObject({ status: ok });
    expect(await dueNow()).toEqual(MARCH);
  });

  it.each([
    ['another date', MARCH, APRIL],
    ['no date', null, APRIL],
    ['a date where they saw none', MARCH, null],
  ])('is refused with %s after somebody else moved it', async (_case, dueAt, dueWas) => {
    await enrolled(APRIL);
    await move(MAY);
    const before = await recorded();
    expect(await send(dueAt, dueWas)).toEqual({ status: 'due_moved' });
    expect(await dueNow()).toEqual(MAY);
    expect(await recorded()).toEqual(before);
  });

  it('is refused after somebody else took it away', async () => {
    await enrolled(APRIL);
    await move(null);
    expect(await send(MAY, APRIL)).toEqual({ status: 'due_moved' });
    expect(await dueNow()).toBeNull();
  });

  it('takes a repeat of a change that is saved already, and records it once', async () => {
    await enrolled(APRIL);
    await send(MAY, APRIL);
    const before = await recorded();
    expect(await send(MAY, APRIL)).toMatchObject({ status: ok });
    expect(await recorded()).toEqual(before);
  });

  it('refuses a late repeat once somebody else moved it on', async () => {
    await enrolled(APRIL);
    await send(MAY, APRIL);
    await move(MARCH);
    expect(await send(MAY, APRIL)).toEqual({ status: 'due_moved' });
    expect(await dueNow()).toEqual(MARCH);
  });

  it('is written as sent by a sender who does not say what they saw', async () => {
    await enrolled(APRIL);
    expect(await send(MAY)).toMatchObject({ status: ok });
    expect(await dueNow()).toEqual(MAY);
  });

  it('leaves the end of access alone too when the due date is refused', async () => {
    await enrolled(APRIL);
    await move(MARCH);
    const both = { ...person, dueAt: MAY, dueWas: APRIL, end: { at: MAY, was: null } };
    expect(await write(t.db, actor, both)).toEqual({ status: 'due_moved' });
    const row = await enrolmentOf(t.db, person.userId, person.courseId);
    expect(row).toMatchObject({ dueAt: MARCH, endsAt: null });
  });
});

describe('a due date for somebody who was not enrolled', () => {
  it('enrols nobody when the sender saw a date that went with an enrollment', async () => {
    await enrolled(APRIL);
    await removeByHand(t.db, actor, person);
    const before = await recorded();
    const put = await enrolByHand(t.db, actor, { ...person, dueAt: MAY, dueWas: APRIL });
    expect(put).toEqual({ status: 'due_moved' });
    const row = await enrolmentOf(t.db, person.userId, person.courseId);
    expect(row?.removedAt).not.toBeNull();
    expect(await recorded()).toEqual(before);
  });

  it('is given to a sender who saw none', async () => {
    const put = await enrolByHand(t.db, actor, { ...person, dueAt: MAY, dueWas: null });
    expect(put).toMatchObject({ status: 'enrolled', changed: true });
    expect(await dueNow()).toEqual(MAY);
  });
});
