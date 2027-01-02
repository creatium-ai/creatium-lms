import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb } from '../../__tests__/test-db.js';
import { seedEnrolment, stored, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import {
  seedOrganisation,
  seedPerson,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { courses, enrolments, organisations, users } from '../../schema.js';
import {
  courseCertificates as awards,
  courseCertificateSettings as settings,
} from '../../schema/course-certificates.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

let t: OpenTestDb;
let who: SeededEnrolment;
const title = 'Sample sales training';
const name = 'Amelia Rose';
const day = '2024-01-31';
const at = new Date(day + 'T23:00:00.000Z');

beforeAll(async () => {
  t = await openTestDb();
  // Force a genuine database failure in one course, without mocking the completion writer.
  await t.db.execute(
    sql`alter table course_certificates add constraint test_failure check (course <> 'Blocked award')`,
  );
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  who = await seedEnrolment(t.db, await seedOrganisation(t.db), { title });
  await setName(name);
});

const setName = (displayName: string | null) =>
  t.db.update(users).set({ displayName }).where(eq(users.id, who.userId));
const setZone = (timeZone: string | null) =>
  t.db.update(users).set({ timeZone }).where(eq(users.id, who.userId));
const setTitle = (value: string) =>
  t.db.update(courses).set({ title: value }).where(eq(courses.id, who.courseId));
const enable = (validForMonths: number | null = null) =>
  t.db.insert(settings).values({
    courseId: who.courseId,
    organisationId: who.organisationId,
    enabled: true,
    validForMonths,
  });
const records = () =>
  t.db.select().from(awards).where(eq(awards.enrolmentId, who.id)).orderBy(awards.completedAt);
const complete = (completedAt: Date = at) =>
  t.db.update(enrolments).set({ completedAt }).where(eq(enrolments.id, who.id));

async function confirmTwice() {
  const launch = await launchCourse(t.db, who);
  if (launch.status !== 'launched') {
    throw new Error(launch.status);
  }
  const confirm = () => confirmCompletion(t.db, { ...who, attemptId: launch.attempt.id });
  expect(await confirm()).toMatchObject({ status: 'ok', attempt: { progress: 1 } });
  expect(await confirm()).toMatchObject({ status: 'ok', attempt: { progress: 1 } });
  const saved = await stored.enrolment(t.db, who.id);
  expect(saved.completedAt).toBeInstanceOf(Date);
  return saved.completedAt;
}

describe('issuing certificates on completion', () => {
  it('leaves courses without settings alone and does not issue retroactively', async () => {
    await confirmTwice();
    await enable();
    await t.db.execute(sql`update enrolments set completed_at = completed_at where id = ${who.id}`);
    expect(await records()).toEqual([]);
  });

  it('defaults to disabled even with a term', async () => {
    await t.db
      .insert(settings)
      .values({ courseId: who.courseId, organisationId: who.organisationId, validForMonths: 6 });
    await confirmTwice();
    expect(await records()).toEqual([]);
  });

  it('snapshots a single private permanent award at the learner’s first completion', async () => {
    await enable();
    expect(await records()).toEqual([]);
    const completedAt = await confirmTwice();
    const [original] = await records();
    expect(original).toMatchObject({
      organisationId: who.organisationId,
      course: title,
      recipient: name,
      completedAt,
      company: expect.any(String),
      issuedAt: expect.any(Date),
      withdrawnAt: null,
      shared: false,
      expiresOn: null,
    });
    await setName('Another name');
    await setTitle('Another course title');
    await t.db
      .update(organisations)
      .set({ name: 'New name' })
      .where(eq(organisations.id, who.organisationId));
    await complete(new Date('2030-01-01T00:00:00Z'));
    expect(await records()).toEqual([original]);
  });

  it('rolls the award back with its enrolment', async () => {
    await enable();
    await expect(
      t.db.transaction(async (tx) => {
        await tx.update(enrolments).set({ completedAt: at }).where(eq(enrolments.id, who.id));
        const seen = await tx.select().from(awards).where(eq(awards.enrolmentId, who.id));
        expect(seen).toHaveLength(1);
        throw new Error('completion failed later');
      }),
    ).rejects.toThrow('completion failed later');
    expect(await records()).toEqual([]);
    expect((await stored.enrolment(t.db, who.id)).completedAt).toBeNull();
  });

  it('still saves the attempt and enrolment if the certificate insert fails', async () => {
    await enable();
    await setTitle('Blocked award');
    await confirmTwice();
    expect(await records()).toEqual([]);
  });

  it.each([null, '', '123', 'a@example.test', 'x＠example.test', 'Ana\u200b', 'Ana\u2068'])(
    'keeps %s pending, then releases the original award after a real name is added',
    async (invalid) => {
      await enable(1);
      await setName(invalid);
      await complete();
      const [pending] = await records();
      expect(pending).toMatchObject({
        issuedAt: null,
        recipient: null,
        shared: false,
        completedOn: day,
        expiresOn: '2024-02-29',
      });
      await setName('  अनन्या  ');
      expect(await records()).toEqual([
        { ...pending, recipient: 'अनन्या', issuedAt: expect.any(Date) },
      ]);
    },
  );

  it('keeps the unspent term on early renewal and starts late renewals from completion', async () => {
    await enable(1);
    await complete();
    await complete();
    await complete(new Date('2023-12-31T01:00:00Z'));
    await complete(new Date('2024-02-22T01:00:00Z'));
    await complete(new Date('2024-05-31T02:00:00Z'));
    expect((await records()).map((a) => [a.completedOn, a.expiresOn])).toEqual([
      [day, '2024-02-29'],
      ['2024-02-22', '2024-03-29'],
      ['2024-05-31', '2024-06-30'],
    ]);
  });

  it.each([
    ['02:00 in India', 'Asia/Kolkata', '2026-01-01T20:30:00Z', '2026-01-02', '2026-02-02'],
    ['20:00 in New York', 'America/New_York', '2026-01-02T01:00:00Z', '2026-01-01', '2026-02-01'],
    [
      'a minute before midnight in India',
      'Asia/Kolkata',
      '2026-01-31T18:29:00Z',
      '2026-01-31',
      '2026-02-28',
    ],
    ['midnight in India', 'Asia/Kolkata', '2026-01-31T18:30:00Z', '2026-02-01', '2026-03-01'],
    [
      'the last evening of a month in New York',
      'America/New_York',
      '2026-02-01T04:59:00Z',
      '2026-01-31',
      '2026-02-28',
    ],
    [
      'summer time in New York',
      'America/New_York',
      '2026-07-01T03:30:00Z',
      '2026-06-30',
      '2026-07-30',
    ],
    ['no zone known', null, '2026-01-01T20:30:00Z', '2026-01-01', '2026-02-01'],
    [
      'a zone this server does not know',
      'West/Nowhere',
      '2026-01-01T20:30:00Z',
      '2026-01-01',
      '2026-02-01',
    ],
  ])(
    'has the own day of the learner: %s',
    async (_when, zone, finished, completedOn, expiresOn) => {
      await enable(1);
      await setZone(zone);
      await complete(new Date(finished));
      expect(await records()).toMatchObject([
        { completedAt: new Date(finished), completedOn, expiresOn, recipient: name },
      ]);
    },
  );

  it('keeps the day when the learner travels later, and uses the new zone for the next one', async () => {
    await enable(1);
    await setZone('Asia/Kolkata');
    await complete(new Date('2026-01-01T20:30:00Z'));
    const first = await records();
    await setZone('America/New_York');
    expect(await records()).toEqual(first);
    await complete(new Date('2026-06-02T01:00:00Z'));
    expect((await records()).map((a) => a.completedOn)).toEqual(['2026-01-02', '2026-06-01']);
  });

  it('keeps a day an admin chose, whatever the zone of the learner', async () => {
    await enable();
    await setZone('Pacific/Auckland');
    const actor = {
      id: await seedPerson(t.db, who.organisationId),
      organisationId: who.organisationId,
      requestId: 'sample',
    };
    await markComplete(t.db, actor, { ...who, day, reason: 'In person' });
    expect(await records()).toMatchObject([{ completedOn: day }]);
  });

  it('uses the marked day, withdraws on undo and can restore the mark without extending the term', async () => {
    await enable(1);
    const actor = {
      id: await seedPerson(t.db, who.organisationId),
      organisationId: who.organisationId,
      requestId: 'sample',
    };
    const mark = () => markComplete(t.db, actor, { ...who, day, reason: 'In person' });
    expect(await mark()).toMatchObject({ status: 'marked' });
    expect(await takeBackMark(t.db, actor, who)).toMatchObject({ status: 'taken_back' });
    const [first] = await records();
    expect(first.withdrawnAt).toBeInstanceOf(Date);
    expect(await mark()).toMatchObject({ status: 'marked' });
    const active = (await records()).filter((a) => !a.withdrawnAt);
    expect(active).toMatchObject([{ completedOn: day, expiresOn: '2024-02-29' }]);
    expect(active[0].id).not.toBe(first.id);
  });

  it('keeps the award when only the reason of a mark changes', async () => {
    await enable(1);
    const actor = {
      id: await seedPerson(t.db, who.organisationId),
      organisationId: who.organisationId,
      requestId: 'sample',
    };
    // Today: its moment is "now" until 10:00 UTC, so writing it again would move it.
    const today = new Date().toISOString().slice(0, 10);
    const mark = (reason: string) => markComplete(t.db, actor, { ...who, day: today, reason });
    await mark('In person');
    const moved = sql`completed_at - interval '3 hours'`;
    await t.db.update(enrolments).set({ completedAt: moved }).where(eq(enrolments.id, who.id));
    const [before] = (await records()).filter((a) => !a.withdrawnAt);
    expect(await mark('In the classroom')).toMatchObject({ status: 'marked', changed: true });
    expect((await records()).filter((a) => !a.withdrawnAt)).toEqual([before]);
  });

  it.each([
    [null, 6, null],
    [1, 6, '2024-02-29'],
    [6, null, '2024-07-30'],
    [12, 1, '2025-01-30'],
    [120, 1, '2034-01-30'],
  ])(
    'keeps the award and its term of %s months when the day is corrected after certificates are off',
    async (term, later, expiresOn) => {
      await enable(term);
      const actor = {
        id: await seedPerson(t.db, who.organisationId),
        organisationId: who.organisationId,
        requestId: 'sample',
      };
      const mark = (on: string) => markComplete(t.db, actor, { ...who, day: on, reason: 'Class' });
      await mark(day);
      await t.db
        .update(settings)
        .set({ enabled: false, validForMonths: later })
        .where(eq(settings.courseId, who.courseId));
      expect(await mark('2024-01-30')).toMatchObject({ status: 'marked', changed: true });
      const active = () => records().then((all) => all.filter((a) => !a.withdrawnAt));
      expect(await active()).toMatchObject([{ completedOn: '2024-01-30', expiresOn }]);
      expect(await takeBackMark(t.db, actor, who)).toMatchObject({ status: 'taken_back' });
      expect(await active()).toEqual([]);
    },
  );

  it('has an index for deleting an enrollment with withdrawn certificates', async () => {
    const { rows } = await t.db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'certificate_of_enrolment'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).toMatch(/\(enrolment_id\)$/);
  });

  it('gives none when an admin edits a completion from before certificates', async () => {
    const actor = {
      id: await seedPerson(t.db, who.organisationId),
      organisationId: who.organisationId,
      requestId: 'sample',
    };
    const mark = (on: string) => markComplete(t.db, actor, { ...who, day: on, reason: 'Class' });
    const own = await confirmTwice();
    // The state an admin's mark leaves on a course the person also finished alone.
    await t.db
      .update(enrolments)
      .set({ completedAt: at, completedDay: day, completedReason: 'Class' })
      .where(eq(enrolments.id, who.id));
    await enable(12);
    expect(await mark('2024-01-30')).toMatchObject({ status: 'marked', changed: true });
    expect(await records()).toEqual([]);
    expect(await takeBackMark(t.db, actor, who)).toMatchObject({
      status: 'taken_back',
      enrolment: { completedAt: own },
    });
    expect(await records()).toEqual([]);
  });

  it('keeps the award of an invited person until they join', async () => {
    const setStatus = (status: 'invited' | 'active') =>
      t.db.update(users).set({ status }).where(eq(users.id, who.userId));
    await enable(1);
    await setStatus('invited');
    await complete();
    const [pending] = await records();
    expect(pending).toMatchObject({ completedOn: day, recipient: null, issuedAt: null });
    await setStatus('active');
    expect(await records()).toEqual([{ ...pending, recipient: name, issuedAt: expect.any(Date) }]);
  });

  it('rejects cross-company settings and awards and invalid terms', async () => {
    const other = await seedOrganisation(t.db);
    await expect(
      sqlStateOf(t.db.insert(settings).values({ courseId: who.courseId, organisationId: other })),
    ).resolves.toBe(SQLSTATE.foreignKey);
    await expect(sqlStateOf(enable(0))).resolves.toBe(SQLSTATE.check);
    await expect(sqlStateOf(enable(121))).resolves.toBe(SQLSTATE.check);
    await expect(
      sqlStateOf(
        t.db.insert(awards).values({
          organisationId: other,
          enrolmentId: who.id,
          completedAt: at,
          completedOn: day,
          company: 'Other',
          course: title,
        }),
      ),
    ).resolves.toBe(SQLSTATE.foreignKey);
  });

  it('does not grant awards for a soft-removed enrolment', async () => {
    await enable(2);
    await t.db.update(enrolments).set({ removedAt: at }).where(eq(enrolments.id, who.id));
    await complete(new Date('2024-03-01T02:00:00Z'));
    expect(await records()).toEqual([]);
  });

  it('does not release a pending award after removal', async () => {
    await setName(null);
    await enable();
    await complete();
    await t.db.update(enrolments).set({ removedAt: new Date() }).where(eq(enrolments.id, who.id));
    await setName(name);
    expect(await records()).toMatchObject([{ recipient: null, issuedAt: null }]);
  });

  it('keeps a pending award private even if a caller tries to share it', async () => {
    await setName(null);
    await enable();
    await complete();
    const share = t.db.update(awards).set({ shared: true }).where(eq(awards.enrolmentId, who.id));
    await expect(sqlStateOf(share)).resolves.toBe(SQLSTATE.check);
  });

  it('guards against a second writer and refuses an email as the recipient', async () => {
    await enable();
    await complete();
    const attempted = {
      organisationId: who.organisationId,
      enrolmentId: who.id,
      completedAt: at,
      completedOn: day,
      company: 'Sample',
      course: title,
      recipient: name,
      issuedAt: at,
    };
    await expect(sqlStateOf(t.db.insert(awards).values(attempted))).resolves.toBe(SQLSTATE.unique);
    const unsafe = t.db
      .update(awards)
      .set({ recipient: 'a@example.test' })
      .where(eq(awards.enrolmentId, who.id));
    await expect(sqlStateOf(unsafe)).resolves.toBe(SQLSTATE.check);
  });
});
