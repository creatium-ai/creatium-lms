import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  seedReportEmail,
  seedSavedReport,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { silentLog } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { lookAtMailQueue } from '../../mail-queue/start.js';
import { queueMail } from '../../mail-queue/writers.js';

const ORIGIN = 'https://learn.example.test';
const MANAGER = 'manager@example.test';
const { enrolments, mailQueue, organisations, orgUnitMembers, reportSchedules } = schema;
const go = new AbortController().signal;

let t: OpenTestDb;
let org: string;
let manager: string;
let sales: string;
let reportId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => {
  vi.unstubAllEnvs();
});

async function late(displayName: string, orgUnitId: string, courseId: string): Promise<void> {
  const email = `${displayName.toLowerCase()}@example.test`;
  const userId = await seedPerson(t.db, org, { displayName, email, status: 'active' });
  const place = { organisationId: org, userId };
  await t.db.insert(orgUnitMembers).values({ ...place, orgUnitId });
  await t.db.insert(enrolments).values({ ...place, courseId, dueAt: new Date('2026-01-10') });
}

beforeEach(async () => {
  const { db } = t;
  await db.delete(mailQueue);
  await db.delete(schema.mailQueueTurn);
  await db.delete(reportSchedules);
  org = await seedOrganisation(db);
  const admin = await seedPerson(db, org, { status: 'active' });
  manager = await seedPerson(db, org, { email: MANAGER, status: 'active' });
  sales = await seedUnit(db, org, { name: 'Sales' });
  const role = { organisationId: org, userId: manager, role: 'manager', orgUnitId: sales };
  await db.insert(schema.roleAssignments).values(role);
  const courseId = await seedCourse(db, org, { title: 'Fire safety' });
  await late('Asha', sales, courseId);
  await late('Bo', await seedUnit(db, org, { name: 'Support' }), courseId);
  reportId = await seedSavedReport(db, org, admin, { shared: true });
  await seedReportEmail(db, { organisationId: org, userId: manager, reportId });
});

const round = async () => {
  const mailer = fakeMailer();
  await lookAtMailQueue({ db: t.db, log: silentLog, ...queueMail(mailer, ORIGIN) }, go);
  return mailer.sent;
};
const nextWeek = () => t.db.update(reportSchedules).set({ nextAt: new Date(Date.now() - 1000) });

it('sends the report once, with the people of the team manager who gets it and no others', async () => {
  const sent = await round();
  expect(sent).toMatchObject([{ to: MANAGER, subject: 'Report: Who is late' }]);
  const [{ html, text }] = sent;
  expect(text).toContain('1 line\n\nAsha\nCourse: Fire safety · Late: Yes');
  expect(html).toContain('Course: Fire safety · Late: Yes');
  for (const part of [html, text]) {
    expect(part).toContain(`${ORIGIN}/admin/analytics/reports/${reportId}`);
    expect(part).not.toMatch(/\bBo\b/);
  }
  expect(await round()).toEqual([]);
});

it('opens the report in the right company from a company address', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  await t.db.update(organisations).set({ slug: 'harbor' }).where(eq(organisations.id, org));
  expect((await round())[0].text).toContain(
    `Open the report:\n${ORIGIN}/harbor?to=analytics&report=${reportId}\n`,
  );
});

it('sends nothing the week after the access was taken away', async () => {
  expect(await round()).toHaveLength(1);
  await t.db.delete(mailQueue);
  await nextWeek();
  await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, manager));
  expect(await round()).toEqual([]);
  expect(await t.db.select().from(mailQueue)).toEqual([]);
});

it.each([
  ['the team', 'true', false, false],
  ['everyone', 'true', true, true],
  ['everyone', 'false', false, true],
])('follows the roles of the sign-in that turned it on: %s', async (_who, flag, codeRoles, all) => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', flag);
  const role = { organisationId: org, userId: manager, role: 'admin' };
  await t.db.insert(schema.roleAssignments).values(role);
  await t.db.update(reportSchedules).set({ codeRoles });
  const [{ text }] = await round();
  expect(text).toContain('Asha');
  expect(/\bBo\b/.test(text)).toBe(all);
});

it('says so when nobody is in the report', async () => {
  await t.db.update(enrolments).set({ completedAt: new Date() });
  expect((await round())[0].text).toContain('\nNobody is in this report now.');
});
