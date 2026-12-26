import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  joinGroup,
  joinUnit,
  leaveGroup,
  seedRule,
  type RuleTargetValues,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { openTestDb, seedPerson, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import { giveReadyCourses } from '../../courses/give-ready-courses.js';
import { emailSent } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { COURSE_ASSIGNED, turnCourseEmails } from '../settings.js';
import {
  companyWithEmails,
  give,
  next,
  takeAway,
  tenMinutesLater,
  turnOn,
  waitingFor,
} from './world.js';

const { courseEmailSettings, courses, enrolments, mailQueue, personInvites, users } = schema;

let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  ({ org, someone } = await companyWithEmails(t.db));
});

const waiting = () => waitingFor(t.db, someone);
const later = () => tenMinutesLater(t.db, org);
/** Sends all there is, and says to whom. */
const sendAll = async (): Promise<string[]> => {
  const people: string[] = [];
  for (let email = await next(t.db); email; email = await next(t.db)) {
    people.push(email.userId);
    await emailSent(t.db, email);
  }
  return people;
};

describe('an email waits for whoever gets a course', () => {
  it('by hand, for ten minutes, and goes out once', async () => {
    const course = await give(t.db, org, someone);
    const [row] = await t.db.select().from(mailQueue);
    expect(row).toMatchObject({
      ...{ organisationId: org, userId: someone, courseId: course },
      ...{ kind: COURSE_ASSIGNED, state: 'waiting' },
    });
    expect(row.sendAt.getTime() - row.createdAt.getTime()).toBe(10 * 60_000);
    expect(await sendAll()).toEqual([]);
    await later();
    expect(await sendAll()).toEqual([someone]);
    expect(await sendAll()).toEqual([]);
  });

  const targets: [string, () => Promise<RuleTargetValues>][] = [
    [
      'a group',
      async () => {
        const groupId = await seedGroup(t.db, org);
        await joinGroup(t.db, { organisationId: org, userId: someone }, groupId);
        return { kind: 'group', groupId };
      },
    ],
    [
      'a team',
      async () => {
        const orgUnitId = await seedUnit(t.db, org);
        await joinUnit(t.db, { organisationId: org, userId: someone }, orgUnitId);
        return { kind: 'unit', orgUnitId };
      },
    ],
    ['everyone', () => Promise.resolve({ kind: 'organisation' })],
  ];
  it.each(targets)('by a rule for %s', async (_what, target) => {
    const course = await seedCourse(t.db, org);
    await seedRule(t.db, org, course, await target());
    expect(await waiting()).toEqual([course]);
    await later();
    expect(await sendAll()).toEqual([someone]);
  });

  it('by a learning path', async () => {
    const course = await seedCourse(t.db, org);
    const path = await seedPath(t.db, org, [course]);
    await seedAssignment(t.db, org, path, { kind: 'person', userId: someone });
    expect(await waiting()).toEqual([course]);
  });

  it('by joining a group later', async () => {
    const [course, groupId] = [await seedCourse(t.db, org), await seedGroup(t.db, org)];
    await seedRule(t.db, org, course, { kind: 'group', groupId });
    expect(await waiting()).toEqual([]);
    await joinGroup(t.db, { organisationId: org, userId: someone }, groupId);
    expect(await waiting()).toEqual([course]);
  });

  it('everyone at once: one email each', async () => {
    const people = await Promise.all(
      Array.from({ length: 40 }, () => seedPerson(t.db, org, { status: 'active' })),
    );
    for (let n = 0; n < 3; n += 1) {
      await seedRule(t.db, org, await seedCourse(t.db, org), { kind: 'organisation' });
    }
    await later();
    expect((await sendAll()).sort()).toEqual([...people, someone].sort());
  });

  it('five at once: one email', async () => {
    for (let n = 0; n < 5; n += 1) {
      await give(t.db, org, someone);
    }
    await later();
    expect(await sendAll()).toEqual([someone]);
    expect(await waiting()).toEqual([]);
  });

  it('again, when the course was taken away and comes back', async () => {
    const course = await give(t.db, org, someone);
    await later();
    await sendAll();
    await takeAway(t.db, org, someone, course);
    await give(t.db, org, someone, course);
    expect(await waiting()).toEqual([course]);
  });
});

describe('nothing waits', () => {
  it('when the company has the emails off, or for what came before they were on', async () => {
    await t.db.delete(courseEmailSettings).where(eq(courseEmailSettings.organisationId, org));
    await give(t.db, org, someone);
    await turnOn(t.db, org);
    expect(await waiting()).toEqual([]);
  });

  it('when they had the course already', async () => {
    const course = await give(t.db, org, someone);
    await later();
    await sendAll();
    await give(t.db, org, someone, course);
    await seedRule(t.db, org, course, { kind: 'organisation' });
    expect(await waiting()).toEqual([]);
  });

  it('for what they got before, also after it was turned off and on again', async () => {
    const turn = async (on: boolean) => {
      await turnCourseEmails(t.db, admin, policy('roles'), on);
      expect(await waiting()).toEqual([]);
      await later();
      expect(await sendAll()).toEqual([]);
    };
    const admin = await seedActor(t.db, org, 'it_admin');
    await turn(false);
    await give(t.db, org, someone);
    await turn(true);
    await turn(false);
    await turn(true);
    const course = await give(t.db, org, someone);
    expect(await waiting()).toEqual([course]);
  });

  it('for enrollments put back from a backup, or that come from another server', async () => {
    const createdAt = new Date(Date.now() - 1000);
    const row = { organisationId: org, userId: someone, courseId: await seedCourse(t.db, org) };
    await t.db.insert(enrolments).values({ ...row, createdAt });
    expect(await waiting()).toEqual([]);
  });

  it('for the ready-made courses a company comes with', async () => {
    const title = 'Welcome';
    const url = 'https://example.org/welcome';
    const items = [{ type: 'video' as const, title, description: null, url }];
    const course = { title, description: null, category: null, objectives: [] };
    const ready = { ...course, modules: [{ title, items }] };
    const install = { organisationId: org, id: null, requestId: null };
    expect(await giveReadyCourses(t.db, install, [ready])).toBe(true);
    expect(await t.db.select().from(mailQueue)).toEqual([]);
  });

  it('when they completed it long ago', async () => {
    const course = await give(t.db, org, someone);
    await later();
    await sendAll();
    await t.db.update(enrolments).set({ completedAt: new Date() });
    await takeAway(t.db, org, someone, course);
    await give(t.db, org, someone, course);
    expect(await waiting()).toEqual([]);
  });

  it('when a group is written anew in one go', async () => {
    const [course, groupId] = [await seedCourse(t.db, org), await seedGroup(t.db, org)];
    await joinGroup(t.db, { organisationId: org, userId: someone }, groupId);
    await seedRule(t.db, org, course, { kind: 'group', groupId });
    await later();
    await sendAll();
    await t.db.transaction(async (tx) => {
      const db = tx as unknown as typeof t.db;
      await leaveGroup(db, someone, groupId);
      await joinGroup(db, { organisationId: org, userId: someone }, groupId);
    });
    expect(await waiting()).toEqual([]);
  });

  it('when the change itself was undone', async () => {
    const undone = t.db.transaction(async (tx) => {
      await give(tx as unknown as typeof t.db, org, someone);
      tx.rollback();
    });
    await expect(undone).rejects.toThrow();
    expect(await waiting()).toEqual([]);
  });
});

describe('it goes out only', () => {
  it('once the course is published', async () => {
    const course = await seedCourse(t.db, org, { published: false });
    await seedRule(t.db, org, course, { kind: 'organisation' });
    await later();
    expect(await sendAll()).toEqual([]);
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, course));
    expect(await sendAll()).toEqual([someone]);
  });

  it('while it is still published, also when that changed within the ten minutes', async () => {
    const course = await give(t.db, org, someone);
    const publish = (published: boolean) =>
      t.db.update(courses).set({ published }).where(eq(courses.id, course));
    await publish(false);
    await later();
    expect(await sendAll()).toEqual([]);
    await publish(true);
    expect(await sendAll()).toEqual([someone]);
  });

  it('with the courses that are published, and later with the others', async () => {
    const draft = await seedCourse(t.db, org, { published: false });
    await seedRule(t.db, org, draft, { kind: 'organisation' });
    await give(t.db, org, someone);
    await later();
    expect(await sendAll()).toEqual([someone]);
    expect(await waiting()).toEqual([draft]);
  });

  it('after the invite of somebody added by hand or from a file was sent', async () => {
    someone = await seedPerson(t.db, org, { status: 'invited' });
    await give(t.db, org, someone);
    await later();
    expect(await sendAll()).toEqual([]);
    const link = { tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 86_400_000) };
    const [{ id }] = await t.db
      .insert(personInvites)
      .values({ organisationId: org, userId: someone, ...link })
      .returning();
    for (const outcome of ['failed', 'not_configured'] as const) {
      await t.db.update(personInvites).set({ lastMailOutcome: outcome });
      expect(await sendAll()).toEqual([]);
    }
    await t.db
      .update(personInvites)
      .set({ lastMailOutcome: 'sent' })
      .where(eq(personInvites.id, id));
    expect(await sendAll()).toEqual([someone]);
  });

  it('or once such a person signed in without one', async () => {
    someone = await seedPerson(t.db, org, { status: 'invited' });
    await give(t.db, org, someone);
    await later();
    await t.db.update(users).set({ status: 'active' }).where(eq(users.id, someone));
    expect(await sendAll()).toEqual([someone]);
  });

  it('at once for somebody a directory added', async () => {
    someone = await seedPerson(t.db, org, { status: 'invited', source: 'scim' });
    await give(t.db, org, someone);
    await later();
    expect(await sendAll()).toEqual([someone]);
  });
});
