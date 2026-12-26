import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { leaveUnit, setStatus } from '../../__tests__/enrolment-rules.js';
import { openTestDb, seedPerson, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import { dropEmail, emailSent } from '../../mail-queue/index.js';
import { mailQueue, organisations } from '../../schema.js';
import { queueReminders } from '../look.js';
import { monday, team, type Team } from './managers.js';

let t: OpenTestDb;
let w: Team;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  w = await team(t.db);
});

const queued = () => t.db.select().from(mailQueue);

it('queues only active managers over units, once across teams, roles and sources', async () => {
  const { manager, org, role, unit } = w;
  await role(manager, 'manager', unit, 'hr');
  await role(manager, 'manager', await seedUnit(t.db, org));
  for (const name of ['manager', 'it_admin', 'admin', 'author', 'auditor']) {
    const other = await seedPerson(t.db, org, { status: 'active' });
    await role(other, name);
    if (name !== 'it_admin' && name !== 'manager') {
      await role(other, name, unit);
    }
  }
  await role(await seedPerson(t.db, org, { status: 'invited', source: 'scim' }), 'manager', unit);
  await team(t.db);
  expect(await w.look()).toBe(1);
  const key = `team_late ${manager} ${monday().toISOString().slice(0, 10)}`;
  expect(await queued()).toMatchObject([
    { organisationId: org, userId: manager, kind: 'team_late', courseId: null, key },
  ]);
});

it('takes only this Monday after weeks away and never adds that key twice', async () => {
  await w.settings({ lookedAt: monday(4) });
  const email = await w.take();
  await emailSent(t.db, email);
  await w.settings({ lookedAt: monday(1) });
  expect(await w.look()).toBe(0);
  expect(await queued()).toHaveLength(1);
  await t.db
    .update(mailQueue)
    .set({ key: `team_late ${w.manager} ${monday(1).toISOString().slice(0, 10)}` });
  await w.settings({ lookedAt: monday(1) });
  expect(await w.look()).toBe(1);
});

it('does not repeat the first look even after an empty letter was dropped', async () => {
  await dropEmail(t.db, await w.take());
  expect(await queueReminders(t.db, w.org, 0)).toBe(0);
  expect(await queued()).toEqual([]);
});

it('starts at Monday 00:00 UTC, even in a different database time zone', async () => {
  await t.db.execute(sql`set time zone 'Pacific/Kiritimati'`);
  try {
    await w.settings({ managersSince: new Date(monday().getTime() + 1) });
    expect(await w.look()).toBe(0);
    await w.settings({ managersSince: monday(), lookedAt: monday(1) });
    expect(await w.look()).toBe(1);
    expect((await queued())[0].key).toContain(monday().toISOString().slice(0, 10));
  } finally {
    await t.db.execute(sql`reset time zone`);
  }
});

const skipped: [string, () => Promise<unknown>][] = [
  ['reminders are off', () => w.settings({ enabled: false })],
  ['only learner reminders are on', () => w.settings({ managersSince: null })],
  ['the manager is deactivated', () => setStatus(t.db, w.manager, 'deactivated')],
  ['nobody on the team is late', () => leaveUnit(t.db, w.someone, w.unit)],
  [
    'the company is closed',
    () =>
      t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, w.org)),
  ],
];

it.each(skipped)('adds nothing when %s', async (_why, change) => {
  await change();
  expect(await w.look()).toBe(0);
  expect(await queued()).toEqual([]);
});

it('leaves the manager out even if they are the only late member', async () => {
  await leaveUnit(t.db, w.someone, w.unit);
  await w.join(w.manager);
  await w.give(w.manager, 'First aid');
  expect(await w.look()).toBe(0);
});

it('drops a retry from last week before it can be taken with the new letter', async () => {
  await t.db.insert(mailQueue).values({
    organisationId: w.org,
    userId: w.manager,
    kind: 'team_late',
    tries: 1,
    key: `team_late ${w.manager} ${monday(1).toISOString().slice(0, 10)}`,
    sendAt: new Date(Date.now() + 60_000),
  });
  expect(await w.look()).toBe(1);
  expect(await queued()).toMatchObject([{ userId: w.manager, tries: 0 }]);
});

it('includes Monday midnight itself when the first look starts there', async () => {
  await w.settings({ managersSince: monday(), lookedAt: monday() });
  expect(await queueReminders(t.db, w.org, 0)).toBe(1);
});
