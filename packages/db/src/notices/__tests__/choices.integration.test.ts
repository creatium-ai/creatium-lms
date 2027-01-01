import { and, desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  SQLSTATE,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { turnOn } from '../../course-emails/__tests__/world.js';
import { team } from '../../due-reminders/__tests__/managers.js';
import { registerDevice } from '../../notifications/index.js';
import { auditEvents, mutedNotices, organisations, users } from '../../schema.js';
import { noticeChoices } from '../index.js';
import { choose } from './world.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const listed = async (org: string, userId: string) =>
  (await noticeChoices(t.db, { organisationId: org, id: userId })).map(
    ({ notice, channel, on }) => `${notice} ${channel} ${on ? 'on' : 'off'}`,
  );
const recorded = (userId: string) =>
  t.db
    .select({ details: auditEvents.details, by: auditEvents.actorId })
    .from(auditEvents)
    .where(
      and(eq(auditEvents.targetId, userId), eq(auditEvents.action, 'person.notice_choice_changed')),
    )
    .orderBy(desc(auditEvents.createdAt));

describe('what somebody can turn off', () => {
  it('is only what their company sends them', async () => {
    const quiet = await seedOrganisation(t.db);
    expect(await listed(quiet, await seedPerson(t.db, quiet, { status: 'active' }))).toEqual([]);

    const w = await team(t.db);
    expect(await listed(w.org, w.someone)).toEqual(['course_due email on']);
    await turnOn(t.db, w.org);
    expect(await listed(w.org, w.someone)).toEqual([
      'course_assigned email on',
      'course_due email on',
    ]);
    const phone = { token: 'my-phone', key: 'A'.repeat(43), platform: 'ios' } as const;
    const manager = { organisationId: w.org, id: w.manager };
    await registerDevice(t.db, manager, { ...phone, timeZone: 'UTC' });
    expect(await listed(w.org, w.manager)).toEqual([
      'course_assigned email on',
      'course_due email on',
      'team_late email on',
      'message phone on',
    ]);
    await w.settings({ managersSince: null, completionsSince: new Date() });
    expect(await listed(w.org, w.manager)).not.toContain('team_late email on');
    expect(await listed(w.org, w.manager)).toContain('team_finished email on');
    expect(await listed(w.org, w.someone)).not.toContain('team_finished email on');
    await w.settings({ enabled: false });
    expect(await listed(w.org, w.someone)).toEqual(['course_assigned email on']);
  });
});

describe('a choice', () => {
  it('is kept for that one person and that one notice, and recorded once', async () => {
    const w = await team(t.db);
    await turnOn(t.db, w.org);
    const me = { org: w.org, userId: w.someone };
    await choose(t.db, me, 'course_due', false);
    await choose(t.db, me, 'course_due', false);
    expect(await listed(w.org, w.someone)).toEqual([
      'course_assigned email on',
      'course_due email off',
    ]);
    expect(await listed(w.org, w.manager)).not.toContain('course_due email off');
    expect(await recorded(w.someone)).toEqual([
      { details: { notice: 'course_due', channel: 'email', choice: 'off' }, by: w.someone },
    ]);
    await choose(t.db, me, 'course_due', true);
    expect(await listed(w.org, w.someone)).toContain('course_due email on');
    expect(await recorded(w.someone)).toHaveLength(2);
  });

  it('outlives the company turning the emails off and on', async () => {
    const w = await team(t.db);
    await choose(t.db, { org: w.org, userId: w.someone }, 'course_due', false);
    await w.settings({ enabled: false });
    await w.settings({ enabled: true });
    expect(await listed(w.org, w.someone)).toEqual(['course_due email off']);
  });

  it('is not saved for somebody deactivated, or while the company is closed', async () => {
    const org = await seedOrganisation(t.db);
    const userId = await seedPerson(t.db, org, { status: 'active' });
    const gone = { status: 'deactivated', deactivatedAt: new Date() } as const;
    await t.db.update(users).set(gone).where(eq(users.id, userId));
    expect(await choose(t.db, { org, userId }, 'course_due', false)).toBe('deactivated');
    const other = await seedPerson(t.db, org, { status: 'active' });
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    await expect(choose(t.db, { org, userId: other }, 'course_due', false)).rejects.toThrow();
    const kept = eq(mutedNotices.organisationId, org);
    expect(await t.db.select().from(mutedNotices).where(kept)).toEqual([]);
  });

  it('never names a person of another company', async () => {
    const [mine, theirs] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
    const stranger = await seedPerson(t.db, theirs, { status: 'active' });
    expect(await choose(t.db, { org: mine, userId: stranger }, 'message', false)).toBe(
      'deactivated',
    );
    const row = {
      organisationId: mine,
      userId: stranger,
      notice: 'message',
      channel: 'phone',
    } as const;
    expect(await sqlStateOf(t.db.insert(mutedNotices).values(row))).toBe(SQLSTATE.foreignKey);
  });
});
