import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordAudit } from '../../audit.js';
import { giveRoleRow } from '../../__tests__/people.js';
import { openTestDb, type TestDb } from '../../__tests__/test-db.js';
import { courses, enrolments, messageSettings, users } from '../../schema.js';
import { type Me } from '../names.js';
import {
  blockOther,
  messagePeople,
  messagePerson,
  messagePlaces,
  setMyMessages,
} from '../index.js';
import { company, RUNS, write, wrote } from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const UNREACHABLE = { ok: false, refused: 'unreachable' };
const mayWrite = async (from: Me, to: Me) => (await write(db, from, to)).ok;

describe('who may write to whom', () => {
  it('two people who have the same course, and nobody else of the company', async () => {
    const c = await company(db);
    const [ana, ben, cara] = [await c.person(), await c.person(), await c.person()];
    await c.together(ana, ben);
    await c.together(cara);
    expect(await mayWrite(ana, ben)).toBe(true);
    expect(await write(db, ana, cara)).toEqual(UNREACHABLE);
    expect(await write(db, ana, ana)).toEqual(UNREACHABLE);
  });

  it('never somebody of another company', async () => {
    const [one, two] = [await company(db), await company(db)];
    const [ana, ben] = [await one.person(), await two.person()];
    await one.together(ana);
    await two.together(ben);
    expect(await write(db, ana, ben)).toEqual(UNREACHABLE);
    // Also not with the id of a person of theirs under the other company's name.
    expect(await write(db, { ...ana, organisationId: ben.organisationId }, ben)).toEqual(
      UNREACHABLE,
    );
  });

  it('a person and the manager of their team or of the division above, both ways', async () => {
    const c = await company(db);
    const [lead, ben, cara] = [await c.person(), await c.person(), await c.person()];
    await c.team(lead, ben);
    expect([await mayWrite(lead, ben), await mayWrite(ben, lead)]).toEqual([true, true]);
    expect(await mayWrite(cara, lead)).toBe(false);
  });

  it('a learner and whoever runs their course, and not anyone with the role alone', async () => {
    const c = await company(db);
    const [ben, author, other] = [await c.person(), await c.person(), await c.person()];
    const course = await c.together(ben);
    await c.runs(author, course);
    await giveRoleRow(db, c.organisationId, other.id, 'author');
    // The author answers, and does not begin.
    expect(await write(db, author, ben)).toEqual(UNREACHABLE);
    expect([await mayWrite(ben, author), await mayWrite(author, ben)]).toEqual([true, true]);
    expect([await mayWrite(ben, other), await mayWrite(other, ben)]).toEqual([false, false]);
  });

  it('not somebody who only downloaded the course', async () => {
    const c = await company(db);
    const [ben, author] = [await c.person(), await c.person()];
    const targetId = await c.together(ben);
    await giveRoleRow(db, c.organisationId, author.id, 'author');
    await giveRoleRow(db, c.organisationId, author.id, 'manager');
    const actor = { ...author, requestId: 'request' };
    const details = { modules: '1', lessons: '2' };
    await db.transaction((tx) =>
      recordAudit(tx, actor, { action: 'course.exported', targetId, details }),
    );
    expect([await mayWrite(ben, author), await mayWrite(author, ben)]).toEqual([false, false]);
    expect((await messagePlaces(db, author, RUNS)).courses).toEqual([]);
  });

  it('not somebody who changed the course once and may not any more', async () => {
    const c = await company(db);
    const [ben, before] = [await c.person(), await c.person()];
    await c.changed(before, await c.together(ben));
    expect(await mayWrite(before, ben)).toBe(false);
  });
});

describe('what ends it, at the next message', () => {
  async function pair() {
    const c = await company(db);
    const [ana, ben] = [await c.person(), await c.person()];
    const courseId = await c.together(ana, ben);
    return { ana, ben, courseId, conversationId: (await wrote(db, ana, ben)).conversationId };
  }
  type Pair = Awaited<ReturnType<typeof pair>>;
  const enrolment = ({ ben, courseId }: Pair) =>
    and(eq(enrolments.userId, ben.id), eq(enrolments.courseId, courseId));

  it.each<[string, (pair: Pair) => Promise<unknown>]>([
    [
      'their access ended',
      (p) =>
        db
          .update(enrolments)
          .set({ endsAt: new Date(0) })
          .where(enrolment(p)),
    ],
    [
      'the course is hidden',
      (p) => db.update(courses).set({ published: false }).where(eq(courses.id, p.courseId)),
    ],
    [
      'they left the company',
      (p) =>
        db
          .update(users)
          .set({ status: 'deactivated', deactivatedAt: new Date() })
          .where(eq(users.id, p.ben.id)),
    ],
    ['they turned messages off', (p) => setMyMessages(db, p.ben, false)],
    ['I turned messages off', (p) => setMyMessages(db, p.ana, false)],
    ['they blocked me', (p) => blockOther(db, p.ben, { ...p, blocked: true })],
    ['I blocked them', (p) => blockOther(db, p.ana, { ...p, blocked: true })],
    [
      'the company turned messages off',
      (p) =>
        db
          .update(messageSettings)
          .set({ enabled: false })
          .where(eq(messageSettings.organisationId, p.ana.organisationId)),
    ],
  ])('%s, with one and the same answer', async (_what, end) => {
    const both = await pair();
    await end(both);
    expect(await write(db, both.ana, both.ben)).toEqual(UNREACHABLE);
  });

  it('and a block or a switch taken back opens it again', async () => {
    const both = await pair();
    await blockOther(db, both.ben, { ...both, blocked: true });
    await blockOther(db, both.ben, { ...both, blocked: false });
    await setMyMessages(db, both.ben, false);
    await setMyMessages(db, both.ben, true);
    expect(await mayWrite(both.ana, both.ben)).toBe(true);
  });
});

describe('looking for somebody', () => {
  it('starts from my courses and my team, never from the company', async () => {
    const c = await company(db);
    const [ana, ben, lead] = [await c.person(), await c.person('Ben Ode'), await c.person()];
    const mine = await c.together(ana, ben);
    const theirs = await c.together(ben);
    expect(await messagePlaces(db, ana, RUNS)).toMatchObject({
      courses: [{ id: mine }],
      team: false,
    });
    await c.team(lead, ana);
    expect((await messagePlaces(db, ana, RUNS)).team).toBe(true);
    expect(await messagePeople(db, ana, RUNS, { courseId: theirs })).toBeUndefined();
    expect(await messagePeople(db, ana, RUNS, { courseId: mine })).toEqual({
      people: [{ id: ben.id, name: 'Ben Ode', leads: false }],
      more: false,
    });
    expect((await messagePeople(db, ana, RUNS, {}))?.people).toMatchObject([
      { id: lead.id, leads: true },
    ]);
  });

  it('puts who runs the course first, and finds a name inside it', async () => {
    const c = await company(db);
    const [ana, ben, zoe] = [await c.person(), await c.person('Ben Ode'), await c.person('Zoe Li')];
    const courseId = await c.together(ana, ben);
    await c.runs(zoe, courseId);
    const names = async (search?: string) =>
      (await messagePeople(db, ana, RUNS, { courseId, search }))?.people.map(({ name }) => name);
    expect(await names()).toEqual(['Zoe Li', 'Ben Ode']);
    expect(await names('ben')).toEqual(['Ben Ode']);
    expect(await names('nobody')).toEqual([]);
  });

  it.each<[string, string[]]>([
    ['no other role', []],
    ['the role of an auditor', ['auditor']],
  ])('finds no learner for who runs a course with %s', async (_what, more) => {
    const c = await company(db);
    const [author, ben, cara] = [await c.person(), await c.person('Ben Ode'), await c.person()];
    const courseId = await c.together(ben, cara);
    await c.runs(author, courseId, ...more);
    expect((await messagePlaces(db, author, RUNS)).courses).toEqual([]);
    expect(await messagePeople(db, author, RUNS, { courseId })).toBeUndefined();
    expect(await messagePeople(db, author, RUNS, { courseId, search: 'ben' })).toBeUndefined();
    expect(await messagePerson(db, author, RUNS, ben.id)).toBeUndefined();
    expect(await mayWrite(author, ben)).toBe(false);

    // Who wrote to them has an answer, and nobody else of the course is found by it.
    const { conversationId } = await wrote(db, ben, author);
    expect(await messagePerson(db, author, RUNS, ben.id)).toMatchObject({ conversationId });
    expect(await mayWrite(author, ben)).toBe(true);
    expect(await mayWrite(author, cara)).toBe(false);
    expect(await messagePeople(db, author, RUNS, { courseId })).toBeUndefined();
  });

  it('finds the learners for who runs a course and may see progress', async () => {
    const c = await company(db);
    const [author, other] = [await c.person(), await c.person()];
    const ben = await c.person('Ben Ode');
    const courseId = await c.together(ben);
    await c.runs(author, courseId, 'manager');
    await c.runs(other, courseId, 'manager');
    const places = await messagePlaces(db, author, RUNS);
    expect(places.courses.map(({ id }) => id)).toEqual([courseId]);
    // Not the other one who runs it: these two could not write to each other.
    expect(await messagePeople(db, author, RUNS, { courseId })).toEqual({
      people: [{ id: ben.id, name: 'Ben Ode', leads: false }],
      more: false,
    });
    expect((await messagePerson(db, author, RUNS, ben.id))?.name).toBe('Ben Ode');
    // The same right, in a sign-in that does not have it.
    const without = { ...RUNS, progress: [] };
    expect(await messagePeople(db, author, without, { courseId })).toBeUndefined();
    expect(await messagePerson(db, author, without, ben.id)).toBeUndefined();
    expect(await mayWrite(author, ben)).toBe(true);
    expect(await mayWrite(author, other)).toBe(false);

    await db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
    expect((await messagePlaces(db, author, RUNS)).courses).toEqual([]);
    expect((await messagePeople(db, author, RUNS, { courseId }))?.people).toEqual([]);
  });

  it('never shows an email address, also not one kept as a name', async () => {
    const c = await company(db);
    const [ana, ben] = [await c.person(), await c.person('ben@example.test')];
    const courseId = await c.together(ana, ben);
    const found = await messagePeople(db, ana, RUNS, { courseId });
    expect(found?.people).toEqual([{ id: ben.id, name: null, leads: false }]);
    const searched = await messagePeople(db, ana, RUNS, { courseId, search: 'example' });
    expect(searched?.people).toEqual([]);
    expect(JSON.stringify(await messagePerson(db, ana, RUNS, ben.id))).not.toContain('@');
  });

  it('leaves out who blocked me or has messages off, without a word', async () => {
    const c = await company(db);
    const [ana, ben, cara] = [await c.person(), await c.person(), await c.person()];
    const courseId = await c.together(ana, ben, cara);
    const { conversationId } = await wrote(db, ana, ben);
    await blockOther(db, ben, { conversationId, blocked: true });
    await setMyMessages(db, cara, false);
    expect((await messagePeople(db, ana, RUNS, { courseId }))?.people).toEqual([]);
    expect(await messagePerson(db, ana, RUNS, ben.id)).toBeUndefined();
  });
});
