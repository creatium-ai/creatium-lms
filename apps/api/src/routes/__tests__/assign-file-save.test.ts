import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AssignFileCheckResponse,
  AssignFileResponse,
  CourseProgress,
  endOfDay,
  ErrorBody,
  IMPORT_CHANGED_SINCE,
} from '@open-lms/contracts';
import { assignByFile, schema } from '@open-lms/db';
import { deactivate, seedCourse, seedPerson } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { peoplePolicy } from '../../people/policy.js';

const { auditEvents, courses, enrolments, mailQueue } = schema;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFromNow = (days: number): string =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const [SOON, LATER] = [dayFromNow(10), dayFromNow(20)];
const instant = (day: string) => new Date(endOfDay(day));

let w: World;
let admin: Actor;
let org: string;
let ana: string;
let ben: string;
let fire: string;
let water: string;

beforeAll(async () => {
  w = await openWorld();
});
beforeEach(async () => {
  const [row] = await w.db.insert(schema.organisations).values({ name: 'Oak' }).returning();
  org = row.id;
  admin = await w.actor(['admin'], org);
  ana = await seedPerson(w.db, org, { email: 'ana@example.test', status: 'active' });
  ben = await seedPerson(w.db, org, { email: 'ben@example.test', status: 'active' });
  fire = await seedCourse(w.db, org, { title: 'Fire' });
  water = await seedCourse(w.db, org, { title: 'Water' });
});
afterAll(() => w.close());

const csv = (...lines: string[]): string =>
  ['email,course,due date,access ends', ...lines].join('\n');
const FILE = csv(
  `ana@example.test,Fire,${SOON},${LATER}`,
  'ana@example.test,Water',
  `ben@example.test,Fire,${SOON},`,
);
const send = (path: string, file: string, caller = admin) =>
  caller.upload(path, Buffer.from(file), 'text/csv', 'post');
const check = async (file: string, caller = admin) => {
  const res = await send('/enrolments/spreadsheet/check', file, caller);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return AssignFileCheckResponse.parse(res.body);
};
const NONE = '0'.repeat(128);
const saveAs = (seen: string | undefined, file: string, caller = admin) =>
  send(`/enrolments/spreadsheet?seen=${seen ?? NONE}`, file, caller);
const saved = async (res: Promise<{ status: number; body: unknown }>) => {
  const { status, body } = await res;
  expect(status, JSON.stringify(body)).toBe(200);
  return AssignFileResponse.parse(body);
};
const save = async (file: string) => saved(saveAs((await check(file)).seen, file));
const held = () =>
  w.db
    .select()
    .from(enrolments)
    .where(eq(enrolments.organisationId, org))
    .orderBy(asc(enrolments.userId), asc(enrolments.courseId));
const heldBy = async (userId: string, courseId: string) =>
  (await held()).find((row) => row.userId === userId && row.courseId === courseId);
const records = () => w.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
const waiting = () => w.db.select().from(mailQueue).where(eq(mailQueue.organisationId, org));
const NOTHING = { assigned: 0, returned: 0, also: 0, existing: 0, leftOut: 0 };
const expectChanged = async (res: { status: number; body: unknown }) => {
  expect(res.status).toBe(409);
  expect(ErrorBody.parse(res.body).error.details?.[0].path).toBe(IMPORT_CHANGED_SINCE);
};

describe('saving a file', () => {
  it('assigns each course with its days', async () => {
    expect(await save(FILE)).toEqual({ ...NOTHING, assigned: 3 });
    expect(await heldBy(ana, fire)).toMatchObject({
      byHand: true,
      removedAt: null,
      dueAt: instant(SOON),
      endsAt: instant(LATER),
    });
    expect(await heldBy(ana, water)).toMatchObject({ dueAt: null, endsAt: null });
    expect(await heldBy(ben, fire)).toMatchObject({ dueAt: instant(SOON), endsAt: null });
  });

  it('adds nobody and changes nothing when the same file comes again', async () => {
    await w.db.insert(schema.courseEmailSettings).values({ organisationId: org });
    const { seen } = await check(FILE);
    await saved(saveAs(seen, FILE));
    await w.db
      .update(enrolments)
      .set({ completedAt: new Date() })
      .where(and(eq(enrolments.userId, ana), eq(enrolments.courseId, fire)));
    const [before, log, mail] = [await held(), await records(), await waiting()];

    const again = await check(FILE);
    expect(again.counts).toEqual({ new: 0, returns: 0, also: 0, existing: 3, refused: 0 });
    expect(again.seen).toBeUndefined();
    expect(await saved(saveAs(seen, FILE))).toEqual({ ...NOTHING, existing: 3 });

    expect(await held()).toEqual(before);
    expect(await records()).toEqual(log);
    expect(await waiting()).toEqual(mail);
  });

  it('keeps the days they have when the file has others', async () => {
    await save(FILE);
    const other = csv(`ana@example.test,Fire,${LATER},`, `ben@example.test,Water,${LATER},`);
    expect(await save(other)).toEqual({ ...NOTHING, assigned: 1, existing: 1 });
    expect((await heldBy(ana, fire))?.dueAt).toEqual(instant(SOON));
  });

  it('says the same again when the answer was lost and it is sent once more', async () => {
    const { seen } = await check(FILE);
    await saved(saveAs(seen, FILE));
    expect(await saved(saveAs(seen, FILE))).toEqual({ ...NOTHING, existing: 3 });
    expect(await held()).toHaveLength(3);
  });

  it('says so too when a line that was wrong stands before the good one of the same person', async () => {
    const twice = csv('ana@example.test,Fire,soon,', `ana@example.test,Fire,${SOON},`);
    const { seen, rows } = await check(twice);
    expect(rows.map(({ line, reason, outcome }) => [line, reason ?? outcome])).toEqual([
      [2, 'bad_due'],
      [3, 'new'],
    ]);
    expect(await saved(saveAs(seen, twice))).toMatchObject({ assigned: 1, leftOut: 1 });
    expect(await saved(saveAs(seen, twice))).toMatchObject({
      assigned: 0,
      existing: 1,
      leftOut: 1,
    });
    expect(await held()).toHaveLength(1);
  });

  it('leaves out the lines that are wrong', async () => {
    const file = csv('ana@example.test,Fire', 'nobody@example.test,Fire', 'ben@example.test,Air');
    expect(await save(file)).toEqual({ ...NOTHING, assigned: 1, leftOut: 2 });
    expect(await held()).toHaveLength(1);
  });

  it('gives back what was taken away, with the new days and what they completed', async () => {
    const completedAt = new Date('2026-01-05T10:00:00Z');
    const old = { dueAt: instant(LATER), endsAt: instant(LATER) };
    await w.db.insert(enrolments).values({
      ...{ organisationId: org, userId: ana, courseId: fire, removedAt: new Date() },
      ...{ completedAt, ...old },
    });
    expect(await save(csv(`ana@example.test,Fire,${SOON},`))).toEqual({ ...NOTHING, returned: 1 });
    expect(await heldBy(ana, fire)).toMatchObject({
      ...{ removedAt: null, completedAt, dueAt: instant(SOON), endsAt: null, byHand: true },
    });
  });

  it('assigns by hand what a group gives too, and keeps the end it has', async () => {
    await w.db.insert(enrolments).values([
      { organisationId: org, userId: ana, courseId: fire, byHand: false, endsAt: instant(LATER) },
      { organisationId: org, userId: ben, courseId: fire, byHand: false },
    ]);
    const file = csv(`ana@example.test,Fire,${SOON},${SOON}`, `ben@example.test,Fire,,${SOON}`);
    expect(await save(file)).toEqual({ ...NOTHING, also: 2 });
    expect(await heldBy(ana, fire)).toMatchObject({
      ...{ byHand: true, dueAt: instant(SOON), endsAt: instant(LATER) },
    });
    expect(await heldBy(ben, fire)).toMatchObject({ byHand: true, endsAt: instant(SOON) });
    const ends = (await records()).filter(({ action }) => action === 'enrolment.end_changed');
    expect(ends.map(({ targetId }) => targetId)).toEqual([ben]);
  });

  it('leaves the records that enrolling each of them by hand leaves', async () => {
    await save(FILE);
    const log = (await records()).map(({ action, actorId, targetId, details }) => ({
      ...{ action, actorId, targetId, details },
    }));
    const by = { actorId: admin.id };
    const added = { ...by, action: 'enrolment.added' };
    expect(log).toHaveLength(4);
    expect(log).toEqual(
      expect.arrayContaining([
        { ...added, targetId: ana, details: { courseId: fire, due: 'fixed' } },
        { ...added, targetId: ana, details: { courseId: water } },
        { ...added, targetId: ben, details: { courseId: fire, due: 'fixed' } },
        {
          ...{ ...by, action: 'enrolment.end_changed', targetId: ana },
          details: { courseId: fire, from: 'none', to: LATER },
        },
      ]),
    );
    expect(new Set((await records()).map(({ requestId }) => requestId)).size).toBe(1);
  });
});

describe('emails', () => {
  const turnOn = () => w.db.insert(schema.courseEmailSettings).values({ organisationId: org });

  it('wait together, so that one person gets one email', async () => {
    await turnOn();
    await save(FILE);
    const ofAna = (await waiting()).filter(({ userId }) => userId === ana);
    expect(ofAna).toHaveLength(2);
    expect(new Set(ofAna.map(({ sendAt }) => sendAt.getTime())).size).toBe(1);
  });

  it('go to nobody who has the course through a group already, nor when they are off', async () => {
    await save(csv('ben@example.test,Water'));
    await turnOn();
    await w.db
      .insert(enrolments)
      .values({ organisationId: org, userId: ana, courseId: fire, byHand: false });
    await w.db.delete(mailQueue).where(eq(mailQueue.organisationId, org));
    await save(csv('ana@example.test,Fire'));
    expect(await waiting()).toEqual([]);
  });
});

describe('what changed since the check', () => {
  const file = csv('ana@example.test,Fire', 'ben@example.test,Water');
  const enrolled = (userId: string, courseId: string) =>
    w.db.insert(enrolments).values({ organisationId: org, userId, courseId });

  it.each([
    ['someone was deactivated', () => deactivate(w.db, ana)],
    [
      'a course was deleted',
      () =>
        w.db
          .update(courses)
          .set({ published: false, deletedAt: new Date() })
          .where(eq(courses.id, water)),
    ],
    ['a course got the same name', () => seedCourse(w.db, org, { title: 'fire' })],
    ['someone was given one of them', () => enrolled(ana, fire)],
    [
      'people are emailed now',
      () => w.db.insert(schema.courseEmailSettings).values({ organisationId: org }),
    ],
  ])('stops it: %s', async (_what, change) => {
    const { seen } = await check(file);
    await change();
    const before = await held();
    await expectChanged(await saveAs(seen, file));
    expect(await held()).toEqual(before);
    expect(await records()).toEqual([]);
  });

  it.each([
    ['a group gives one of them now', { byHand: false }],
    ['one of them was given and taken away', { removedAt: new Date() }],
  ])('stops it when a line would do something else: %s', async (_what, row) => {
    const { seen } = await check(file);
    await w.db
      .insert(enrolments)
      .values({ organisationId: org, userId: ana, courseId: fire, ...row });
    const before = await held();
    await expectChanged(await saveAs(seen, file));
    expect(await held()).toEqual(before);
  });

  it.each([
    ['the person was deactivated', () => deactivate(w.db, ana)],
    [
      'the course was deleted',
      () =>
        w.db
          .update(courses)
          .set({ published: false, deletedAt: new Date() })
          .where(eq(courses.id, fire)),
    ],
  ])(
    'does not say that all is well when the only line can no longer be used: %s',
    async (_what, change) => {
      const one = csv('ana@example.test,Fire', 'nobody@example.test,Fire');
      const { seen } = await check(one);
      await change();
      await expectChanged(await saveAs(seen, one));
    },
  );

  it.each([
    ['its access ends sooner now', { endsAt: instant(dayFromNow(15)) }, {}],
    ['the group makes it due sooner now', {}, { dueAt: instant(dayFromNow(5)) }],
  ])('stops it when a group gives the course and %s', async (_what, enrolment, rule) => {
    const { enrolmentRules, groups, groupMembers } = schema;
    const ofOrg = { organisationId: org };
    const [group] = await w.db
      .insert(groups)
      .values({ ...ofOrg, name: 'Night shift' })
      .returning();
    await w.db.insert(groupMembers).values({ ...ofOrg, groupId: group.id, userId: ana });
    await w.db.insert(enrolmentRules).values({
      ...{ ...ofOrg, courseId: fire, kind: 'group', groupId: group.id, dueAt: instant(SOON) },
    });
    await w.db
      .update(enrolments)
      .set({ endsAt: instant(LATER) })
      .where(eq(enrolments.userId, ana));
    const one = csv(`ana@example.test,Fire,${dayFromNow(12)},`);
    const { seen, rows } = await check(one);
    expect(rows).toMatchObject([{ outcome: 'also', earlierDue: SOON }]);
    if (enrolment.endsAt) {
      await w.db.update(enrolments).set(enrolment).where(eq(enrolments.userId, ana));
    }
    if (rule.dueAt) {
      await w.db.update(enrolmentRules).set(rule).where(eq(enrolmentRules.groupId, group.id));
    }
    const before = await held();
    await expectChanged(await saveAs(seen, one));
    expect(await held()).toEqual(before);
  });

  const inAnHour = new Date(Date.now() + 60 * 60 * 1000);
  const hadIt = (completedAt: Date | null) => () =>
    w.db.insert(enrolments).values({
      ...{ organisationId: org, userId: ana, courseId: fire, completedAt },
      removedAt: completedAt ?? new Date(),
    });
  const byGroup = async () => {
    const { enrolmentRules, groups, groupMembers } = schema;
    const ofOrg = { organisationId: org };
    const [{ id: groupId }] = await w.db
      .insert(groups)
      .values({ ...ofOrg, name: 'Night shift' })
      .returning();
    await w.db.insert(groupMembers).values({ ...ofOrg, groupId, userId: ana });
    await w.db.insert(enrolmentRules).values({ ...ofOrg, courseId: fire, kind: 'group', groupId });
  };

  it.each([
    ['they had it before', 'returns', hadIt(null)],
    // Then it is taken away at the moment it was completed, each time.
    ['they had completed it for later today', 'returns', hadIt(inAnHour)],
    ['a group gives it too', 'also', byGroup],
  ])(
    'does not assign again what was taken away after it was saved: %s',
    async (_what, outcome, begin) => {
      await begin();
      const one = csv('ana@example.test,Fire');
      const { seen, rows } = await check(one);
      expect(rows).toMatchObject([{ outcome }]);
      await saved(saveAs(seen, one));
      expect(await saved(saveAs(seen, one))).toEqual({ ...NOTHING, existing: 1 });

      const taken = await admin.call('delete', `/courses/${fire}/enrolments/${ana}`);
      expect(taken.status, JSON.stringify(taken.body)).toBeLessThan(300);
      const before = await held();
      await expectChanged(await saveAs(seen, one));
      expect(await held()).toEqual(before);

      // A new check shows it, so it can be assigned once more.
      await save(one);
      expect(await heldBy(ana, fire)).toMatchObject({ byHand: true, removedAt: null });
    },
  );

  it('finds everything there beside the same lines that cannot be used', async () => {
    const mixed = csv('ana@example.test,Fire', 'nobody@example.test,Fire');
    const { seen } = await check(mixed);
    await enrolled(ana, fire);
    expect(await saved(saveAs(seen, mixed))).toEqual({ ...NOTHING, existing: 1, leftOut: 1 });
  });

  it('does not stop it when everything is there by now', async () => {
    const { seen } = await check(file);
    await enrolled(ana, fire);
    await enrolled(ben, water);
    expect(await saved(saveAs(seen, file))).toEqual({ ...NOTHING, existing: 2 });
  });

  it('is seen when the file is another one, or no check was made', async () => {
    const { seen } = await check(file);
    await expectChanged(await saveAs(seen, csv('ana@example.test,Fire')));
    await expectChanged(await saveAs(NONE, file));
    expect(await held()).toEqual([]);
  });
});

it('writes nothing when an end was set while the file was held against the company', async () => {
  await w.db
    .insert(enrolments)
    .values({ organisationId: org, userId: ana, courseId: fire, byHand: false });
  const other = new Date(endOfDay(dayFromNow(5)));
  const actor = { id: admin.id, organisationId: org, requestId: null };
  const policy = peoplePolicy('enrolments.manage');
  const given = { userId: ana, courseId: fire, dueAt: instant(SOON) };
  for (const asked of [
    { endsAt: instant(LATER), endIsNew: true },
    { endsAt: null, endIsNew: false },
  ]) {
    const result = await assignByFile(w.db, actor, policy, async (tx) => {
      await tx.update(enrolments).set({ endsAt: other }).where(eq(enrolments.userId, ana));
      return [{ ...given, ...asked }];
    });
    expect(result).toEqual({ status: 'changed_since' });
    expect(await heldBy(ana, fire)).toMatchObject({ byHand: false, dueAt: null, endsAt: null });
  }
  expect(await records()).toEqual([]);
});

it('does not write back an end that was taken away meanwhile', async () => {
  const endsAt = instant(LATER);
  await w.db
    .insert(enrolments)
    .values({ organisationId: org, userId: ana, courseId: fire, byHand: false, endsAt });
  const actor = { id: admin.id, organisationId: org, requestId: null };
  const result = await assignByFile(w.db, actor, peoplePolicy('enrolments.manage'), async (tx) => {
    await tx.update(enrolments).set({ endsAt: null }).where(eq(enrolments.userId, ana));
    return [{ userId: ana, courseId: fire, dueAt: null, endsAt, endIsNew: false }];
  });
  expect(result).toEqual({ status: 'changed_since' });
});

describe('who may save a file', () => {
  it.each(['author', 'manager', 'auditor'] as const)('not an %s', async (role) => {
    const { seen } = await check(FILE);
    expect((await saveAs(seen, FILE, await w.actor([role], org))).status).toBe(403);
    expect(await held()).toEqual([]);
  });

  it('needs the key of a check', async () => {
    expect((await send('/enrolments/spreadsheet', FILE)).status).toBe(400);
    expect((await send('/enrolments/spreadsheet?seen=no', FILE)).status).toBe(400);
  });

  it('writes nothing about anyone to the log of the server', async () => {
    await save(FILE);
    const lines = JSON.stringify(w.logLines());
    expect(lines).toContain('courses assigned by a file');
    expect(lines).not.toMatch(/ana@example|ben@example|"Fire"/);
  });
});

it('keeps a spreadsheet re-enrollment when a reviewed removal is stale', async () => {
  const file = csv(`ana@example.test,Fire,${SOON},${LATER}`);
  const path = `/courses/${fire}/enrolments/${ana}`;
  const readRoster = async () => {
    const answer = await admin.call('get', `/progress/courses/${fire}/learners`);
    expect(answer.status).toBe(200);
    return CourseProgress.parse(answer.body).items[0].removalReview;
  };

  expect(await save(file)).toEqual({ ...NOTHING, assigned: 1 });
  const review = await readRoster();
  expect(review).toEqual(expect.any(String));
  expect((await admin.call('delete', path)).status).toBe(200);
  expect(await save(file)).toEqual({ ...NOTHING, returned: 1 });
  const current = await readRoster();
  expect(current).not.toBe(review);
  const before = await records();

  const stale = await admin.call('delete', path + '?review=' + review);
  expect(stale.status).toBe(409);
  expect(await heldBy(ana, fire)).toMatchObject({ removedAt: null, dueAt: instant(SOON) });
  expect((await records()).map(({ id }) => id).sort()).toEqual(before.map(({ id }) => id).sort());

  const reviewed = path + '?review=' + current;
  expect((await admin.call('delete', reviewed)).status).toBe(200);
  expect((await admin.call('delete', reviewed)).status).toBe(200);
  const after = await records();
  expect(after.length).toBe(before.length + 1);
});
