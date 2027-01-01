import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { takeEmail, type TakenEmail } from '../../mail-queue/index.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { mappingSource } from '../../sign-in-groups.js';
import { readReportLetter } from '../letter.js';
import { emailSavedReport, queueReportEmails, REPORT_EMAIL } from '../schedule.js';
import { type ReportEvery } from '../types.js';
import { made, readerOf } from './seeds.js';

const { mailQueue, organisations, reportSchedules, roleAssignments, savedReports, users } = schema;
const LIMIT = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

let t: OpenTestDb;
let org: string;
let owner: PeopleActor;
let reader: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(reportSchedules);
  org = await seedOrganisation(t.db);
  owner = await seedActor(t.db, org, 'it_admin');
  const userId = await seedPerson(t.db, org, {
    email: `${crypto.randomUUID()}@example.test`,
    displayName: 'Kim',
    status: 'active',
  });
  await t.db.insert(roleAssignments).values({ organisationId: org, userId, role: 'admin' });
  reader = { ...owner, id: userId };
});

const email = (who: PeopleActor, id: string, every: ReportEvery | null = 'week') =>
  emailSavedReport(t.db, who, readerOf, { id, every, limit: LIMIT, codeRoles: false });
const shared = async (name: string) => (await made(t.db, owner, { name, shared: true })).id;
const makeDue = () => t.db.update(reportSchedules).set({ nextAt: new Date(Date.now() - 1000) });
const schedules = () => t.db.select().from(reportSchedules);

describe('asking for a report by email', () => {
  it('sends the first on the next Monday, or the next 1st, at midnight in UTC', async () => {
    const id = await shared('Late');
    expect(await email(reader, id)).toMatchObject({ ok: true, report: { emailEvery: 'week' } });
    const [weekly] = await schedules();
    expect(weekly.nextAt.getUTCDay()).toBe(1);
    expect(weekly.nextAt.getTime() - Date.now()).toBeLessThanOrEqual(7 * DAY_MS);
    await email(reader, id, 'month');
    const [monthly, ...more] = await schedules();
    expect(more).toEqual([]);
    expect(monthly.nextAt.getUTCDate()).toBe(1);
    for (const { nextAt } of [weekly, monthly]) {
      expect(nextAt.getTime()).toBeGreaterThan(Date.now());
      expect(nextAt.getTime() % DAY_MS).toBe(0);
    }
  });

  it('is for the person alone, kept once, and in the log', async () => {
    const id = await shared('Late');
    await email(reader, id);
    await email(reader, id);
    await email(reader, id, null);
    expect(await schedules()).toEqual([]);
    const said = (await auditAbout(t.db, id)).slice(1);
    expect(said.map(({ actorId, details }) => [actorId, details])).toEqual([
      [reader.id, { every: 'week' }],
      [reader.id, { every: 'never' }],
    ]);
  });

  it('takes over the roles of a new sign-in that gives the same answer', async () => {
    const id = await shared('Late');
    await email(reader, id);
    const [before] = await schedules();
    expect(before.codeRoles).toBe(false);
    const again = { id, every: 'week', limit: LIMIT, codeRoles: true } as const;
    for (const _ of [1, 2]) {
      const answer = await emailSavedReport(t.db, reader, readerOf, again);
      expect(answer).toMatchObject({ ok: true, report: { emailCodeRoles: true } });
    }
    expect(await schedules()).toEqual([{ ...before, codeRoles: true }]);
    const said = (await auditAbout(t.db, id)).slice(1);
    expect(said.map(({ details }) => details)).toEqual([{ every: 'week' }, { every: 'week' }]);
  });

  it('is refused for a report they cannot open, and over the limit', async () => {
    const hidden = await made(t.db, owner);
    expect(await email(reader, hidden.id)).toEqual({ ok: false, refused: 'not_found' });
    const [one, two] = [await shared('One'), await shared('Two')];
    await email(reader, one);
    await email(owner, one);
    await email(owner, hidden.id);
    expect(await email(owner, two)).toEqual({ ok: false, refused: 'too_many_emails' });
    expect(await email(owner, one, 'month')).toMatchObject({ ok: true });
    expect((await email(reader, two)).ok).toBe(true);
  });

  it('does not count a report that is no longer shared', async () => {
    const [one, two] = [await shared('One'), await shared('Two')];
    const own = await made(t.db, reader);
    await email(reader, one);
    await email(reader, two);
    expect(await email(reader, own.id)).toEqual({ ok: false, refused: 'too_many_emails' });
    await t.db.update(savedReports).set({ shared: false }).where(eq(savedReports.id, one));
    expect(await email(reader, own.id)).toMatchObject({ ok: true });
  });
});

describe('what is due', () => {
  it('goes to the queue once, and then waits for the next time', async () => {
    await email(reader, await shared('Late'));
    expect(await queueReportEmails(t.db)).toBe(0);
    await makeDue();
    expect(await queueReportEmails(t.db)).toBe(1);
    expect(await queueReportEmails(t.db)).toBe(0);
    const [{ nextAt }] = await schedules();
    expect(nextAt.getTime()).toBeGreaterThan(Date.now());
    expect(await t.db.select().from(mailQueue)).toMatchObject([
      { kind: REPORT_EMAIL, userId: reader.id, state: 'waiting' },
    ]);
  });

  it('is one and not five after five weeks without a server', async () => {
    await email(reader, await shared('Late'));
    await t.db.update(reportSchedules).set({ nextAt: new Date(Date.now() - 35 * DAY_MS) });
    expect(await queueReportEmails(t.db)).toBe(1);
    expect(await queueReportEmails(t.db)).toBe(0);
  });
});

describe('what the email says', () => {
  let taken: TakenEmail;
  beforeEach(async () => {
    await email(reader, await shared('B list'));
    await email(reader, await shared('A list'));
    await makeDue();
    await queueReportEmails(t.db);
    const one = await takeEmail(t.db, { kinds: [REPORT_EMAIL] });
    if (!one) {
      throw new Error('Missing email');
    }
    taken = one;
  });
  const read = (one = taken) =>
    readReportLetter(
      t.db,
      one,
      () => readerOf,
      (_tx, { scope }) => Promise.resolve(scope.units),
    );
  const held = (values: Partial<typeof roleAssignments.$inferInsert>) =>
    t.db.update(roleAssignments).set(values).where(eq(roleAssignments.userId, reader.id));

  it('is all that is due, by name, as far as the person may see now', async () => {
    const letter = await read();
    expect(letter).toMatchObject({
      name: 'Kim',
      reports: [
        { name: 'A list', told: 'all' },
        { name: 'B list', told: 'all' },
      ],
    });
    const unit = await t.db
      .insert(schema.orgUnits)
      .values({ organisationId: org, name: 'Sales', kind: 'team' })
      .returning();
    await held({ role: 'manager', orgUnitId: unit[0].id });
    expect((await read())?.reports[0].told).toEqual([unit[0].id]);
  });

  it('leaves out a report that is no longer shared, or that they stopped', async () => {
    const [first, second] = await t.db
      .select()
      .from(savedReports)
      .where(eq(savedReports.organisationId, org))
      .orderBy(savedReports.name);
    await t.db.update(savedReports).set({ shared: false }).where(eq(savedReports.id, first.id));
    expect((await read())?.reports.map(({ name }) => name)).toEqual(['B list']);
    await email(reader, second.id, null);
    expect(await read()).toBeUndefined();
  });

  it.each([
    [
      'without a role',
      () => t.db.delete(roleAssignments).where(eq(roleAssignments.userId, reader.id)),
    ],
    [
      'once deactivated',
      () =>
        t.db
          .update(users)
          .set({ status: 'deactivated', deactivatedAt: new Date() })
          .where(eq(users.id, reader.id)),
    ],
    [
      'once the company is closed',
      () =>
        t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org)),
    ],
    [
      'a week after the last sign-in, with a role from a sign-in group',
      () => held({ source: mappingSource('x'), signedInAt: new Date(Date.now() - 8 * DAY_MS) }),
    ],
  ])('is nothing %s', async (_when, change) => {
    await change();
    expect(await read()).toBeUndefined();
  });

  it('is nothing for another person or company', async () => {
    expect(await read({ ...taken, userId: owner.id })).toBeUndefined();
    const other = await seedOrganisation(t.db);
    expect(await read({ ...taken, organisationId: other })).toBeUndefined();
  });
});
