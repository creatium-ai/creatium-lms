import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { leaveUnit, setStatus } from '../../__tests__/enrolment-rules.js';
import { openTestDb, seedPerson, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import { dropEmail, emailSent, takeEmail } from '../../mail-queue/index.js';
import { courses, mailQueue, organisations } from '../../schema.js';
import { TEAM_FINISHED } from '../settings.js';
import { dayOf, finishedTeam, lastWeek, type FinishedTeam } from './finished.js';
import { monday } from './managers.js';

let t: OpenTestDb;
let w: FinishedTeam;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  w = await finishedTeam(t.db);
});

const queued = () => t.db.select().from(mailQueue);

it('queues one email for each manager of somebody who finished, once across teams', async () => {
  const { org, manager, role, someone, join } = w;
  const second = await seedUnit(t.db, org);
  await role(manager, 'manager', second);
  await join(someone, second);
  await role(
    await seedPerson(t.db, org, { status: 'active' }),
    'manager',
    await seedUnit(t.db, org),
  );
  await w.finish(someone, 'Fire safety');
  await finishedTeam(t.db);
  expect(await w.look()).toBe(1);
  const key = `team_finished ${manager} ${dayOf(monday())}`;
  expect(await queued()).toMatchObject([
    { organisationId: org, userId: manager, kind: 'team_finished', courseId: null, key },
  ]);
});

it('sends once a week, also after a restart or an empty letter', async () => {
  await emailSent(t.db, await w.take());
  await w.settings({ lookedAt: monday(1) });
  expect(await w.look()).toBe(0);
  await t.db.delete(mailQueue);
  await w.settings({ lookedAt: monday(1) });
  await dropEmail(t.db, await w.take());
  expect(await w.look()).toBe(0);
  expect(await queued()).toEqual([]);
});

it('adds and hands out one email when two servers look at the same time', async () => {
  expect((await Promise.all([w.look(), w.look()])).sort()).toEqual([0, 1]);
  const take = () => takeEmail(t.db, { kinds: [TEAM_FINISHED] });
  expect((await Promise.all([take(), take()])).filter(Boolean)).toHaveLength(1);
});

it('drops a retry from last week, and keeps both kinds of this week', async () => {
  const late = await seedPerson(t.db, w.org, { status: 'active' });
  await w.join(late);
  await w.give(late, 'Safety');
  await w.settings({ managersSince: monday(2), lookedAt: monday(1) });
  await t.db.insert(mailQueue).values({
    ...{ organisationId: w.org, userId: w.manager, kind: 'team_finished', tries: 1 },
    ...{ key: `team_finished ${w.manager} ${dayOf(monday(1))}`, sendAt: new Date() },
  });
  expect(await w.look()).toBe(2);
  const rows = await queued();
  expect(rows.map(({ kind }) => kind).sort()).toEqual(['team_finished', 'team_late']);
  expect(rows.every(({ tries }) => tries === 0)).toBe(true);
});

const skipped: [string, () => Promise<unknown>][] = [
  ['they were never turned on', () => w.settings({ completionsSince: null })],
  ['they came on this week', () => w.settings({ completionsSince: new Date(+monday() + 1) })],
  ['reminders are off', () => w.settings({ enabled: false })],
  ['nobody finished', () => w.change({ completedAt: null })],
  ['it was this week', () => w.change({ completedAt: monday() })],
  ['it was the week before', () => w.change({ completedAt: new Date(+monday(1) - 1) })],
  ['the person left the team', () => leaveUnit(t.db, w.someone, w.unit)],
  ['the person was deactivated', () => setStatus(t.db, w.someone, 'deactivated')],
  ['the manager was deactivated', () => setStatus(t.db, w.manager, 'deactivated')],
  ['the course was taken from them', () => w.change({ removedAt: new Date() })],
  [
    'the course was deleted',
    () =>
      t.db
        .update(courses)
        .set({ published: false, deletedAt: new Date() })
        .where(eq(courses.id, w.course)),
  ],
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

it('leaves the manager out, also when only they finished something', async () => {
  await w.change({ completedAt: null });
  await w.join(w.manager);
  await w.finish(w.manager, 'My course');
  expect(await w.look()).toBe(0);
});

it.each([
  ['the first moment', () => monday(1)],
  ['the last moment', () => new Date(+monday() - 1)],
])('counts %s of last week', async (_which, at) => {
  await w.change({ completedAt: at() });
  expect(await w.look()).toBe(1);
});

it('finds a renewal that gave no certificate, as certificates were turned off', async () => {
  await w.change({ completedAt: lastWeek(-400) });
  await w.renew(lastWeek(-400));
  expect(await w.look()).toBe(0);
  await w.renewWithout(lastWeek(2));
  await w.settings({ lookedAt: monday(1) });
  expect(await w.look()).toBe(1);
});

it('finds somebody who finished a renewal last week', async () => {
  await w.change({ completedAt: lastWeek(-400) });
  expect(await w.look()).toBe(0);
  await w.renew(lastWeek(2));
  await w.settings({ lookedAt: monday(1) });
  expect(await w.look()).toBe(1);
});
