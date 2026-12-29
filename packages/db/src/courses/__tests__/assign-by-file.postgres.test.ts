import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { CompanyClosedError } from '../../company-access.js';
import {
  auditEvents,
  courses,
  enrolments,
  groupMembers,
  groups,
  mailQueue,
  organisations,
  users,
} from '../../schema.js';
import { assignByFile, type Assignment } from '../assign-by-file.js';
import { heldAmong } from '../assign-file.js';
import { turnCourseEmails } from '../../course-emails/index.js';
import { enrolByHand } from '../enrol-by-hand.js';

// These need TEST_POSTGRES_URL. The in-process database has one connection, so nothing waits there.
const url = process.env.TEST_POSTGRES_URL;
const RULES = policy('people');
const [PEOPLE, COURSES] = [1000, 20];

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('files of assignments on real Postgres', { timeout: 180_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;
  let one: PeopleActor;
  let other: PeopleActor;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'assign_by_file');
    for (const table of ['users', 'courses', 'enrolments', 'audit_events', 'mail_queue']) {
      await real.pool.query(`alter table ${table} set (autovacuum_enabled = false)`);
    }
    db = real.db as unknown as TestDb;
  });
  beforeEach(async () => {
    org = await seedOrganisation(db);
    one = await seedActor(db, org, 'admin');
    other = await seedActor(db, org, 'admin');
  });
  afterAll(() => real.close());

  const to = (userId: string, courseId: string): Assignment => ({
    ...{ userId, courseId, dueAt: null, endsAt: null, endIsNew: false },
  });
  /** Assigns those of them that are not there yet, as the API does. */
  const send = (actor: PeopleActor, asked: readonly Assignment[]) =>
    assignByFile(db, actor, RULES, async (tx) => {
      const held = await heldAmong(tx, org, asked);
      const has = new Set(
        held.filter(({ removed }) => !removed).map((row) => `${row.userId} ${row.courseId}`),
      );
      return asked.filter(({ userId, courseId }) => !has.has(`${userId} ${courseId}`));
    });
  const count = () => db.$count(enrolments, eq(enrolments.organisationId, org));
  const some = async (people: number) => {
    const courseId = await seedCourse(db, org);
    const ids: string[] = [];
    for (let at = 0; at < people; at += 1) {
      ids.push(await seedPerson(db, org, { status: 'active' }));
    }
    return { courseId, ids };
  };

  it('adds everyone once when two admins send the same people in another order', async () => {
    const { courseId, ids } = await some(30);
    const asked = ids.map((id) => to(id, courseId));
    const all = await Promise.all([
      send(one, asked),
      send(other, asked.toReversed()),
      send(one, asked),
      send(other, asked),
    ]);
    expect(all.map(({ status }) => status)).toEqual(Array(4).fill('assigned'));
    expect(await count()).toBe(30);
    const added = and(
      eq(auditEvents.organisationId, org),
      eq(auditEvents.action, 'enrolment.added'),
    );
    expect(await db.$count(auditEvents, added)).toBe(30);
  });

  it('gets along with a page that enrolls the same people, and with a group that does', async () => {
    const { courseId, ids } = await some(20);
    const [group] = await db
      .insert(groups)
      .values({ organisationId: org, name: 'All' })
      .returning();
    await real.pool.query(
      `insert into enrolment_rules (organisation_id, course_id, kind, group_id)
       values ($1, $2, 'group', $3)`,
      [org, courseId, group.id],
    );
    const [file, pages] = await Promise.all([
      send(
        one,
        ids.map((id) => to(id, courseId)),
      ),
      Promise.all(ids.map((userId) => enrolByHand(db, other, { userId, courseId }))),
      db
        .insert(groupMembers)
        .values(ids.map((userId) => ({ organisationId: org, groupId: group.id, userId }))),
    ]);
    // Someone who was enrolled in between takes the whole file back, to be looked at again.
    expect(['assigned', 'changed_since']).toContain(file.status);
    expect(pages.map(({ status }) => status)).toEqual(Array(20).fill('enrolled'));
    // The group alone would give them all the course too, but not by hand.
    const rows = await db.select().from(enrolments).where(eq(enrolments.courseId, courseId));
    expect(rows.map(({ byHand, removedAt }) => [byHand, removedAt])).toEqual(
      Array(20).fill([true, null]),
    );
  });

  it('writes nothing when a person of the file is deactivated while it is looked at', async () => {
    const { courseId, ids } = await some(3);
    const result = await assignByFile(db, one, RULES, async () => {
      await db
        .update(users)
        .set({ status: 'deactivated', deactivatedAt: new Date() })
        .where(eq(users.id, ids[1]));
      return ids.map((id) => to(id, courseId));
    });
    expect(result).toEqual({ status: 'changed_since' });
    expect(await count()).toBe(0);
  });

  it('does not wait for whoever holds the company, as an upload does while it is counted', async () => {
    const { courseId, ids } = await some(1);
    await db.transaction(async (tx) => {
      await tx.select().from(organisations).where(eq(organisations.id, org)).for('no key update');
      expect(await send(one, [to(ids[0], courseId)])).toEqual({ status: 'assigned' });
    });
  });

  it('emails nobody when the emails are turned on while it is being saved', async () => {
    const { courseId, ids } = await some(3);
    let turned: Promise<unknown> = Promise.resolve();
    let isTurned = false;
    const result = await assignByFile(db, one, RULES, async () => {
      turned = turnCourseEmails(db, other, RULES, true).then((answer) => {
        isTurned = true;
        return answer;
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(isTurned).toBe(false);
      return ids.map((id) => to(id, courseId));
    });
    expect(result).toEqual({ status: 'assigned' });
    expect(await turned).toBe('saved');
    expect(await db.$count(mailQueue, eq(mailQueue.organisationId, org))).toBe(0);
  });

  it('says that it is busy when the emails wait too long for a file', async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select enrolment_rules_lock(${org})`);
      expect(await turnCourseEmails(db, other, RULES, true)).toBe('busy');
    });
    expect(await turnCourseEmails(db, other, RULES, true)).toBe('saved');
  });

  it('writes nothing for a company that was closed', async () => {
    const { courseId, ids } = await some(1);
    await db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    await expect(send(one, [to(ids[0], courseId)])).rejects.toThrow(CompanyClosedError);
    expect(await count()).toBe(0);
  });

  it('gives up after a while instead of waiting for ever', async () => {
    const { courseId, ids } = await some(1);
    await db.transaction(async (tx) => {
      await tx.execute(sql`select enrolment_rules_lock(${org})`);
      expect(await send(one, [to(ids[0], courseId)])).toEqual({ status: 'busy' });
    });
    expect(await count()).toBe(0);
  });

  it('refuses whoever lost the right while the file was read', async () => {
    const { courseId, ids } = await some(1);
    const author = await seedActor(db, org, 'author');
    expect(await send(author, [to(ids[0], courseId)])).toEqual({ status: 'not_allowed' });
  });

  it(`assigns ${PEOPLE * COURSES} lines, and finds them again, well within a request`, async () => {
    // Postgres goes on planning for one person in a company it last saw empty.
    await real.pool.query('analyze');
    await real.pool.query(
      `insert into users (organisation_id, email, status)
       select $1, n || '@example.test', 'active' from generate_series(1, $2::int) n`,
      [org, PEOPLE],
    );
    await real.pool.query(
      `insert into courses (organisation_id, title)
       select $1, 'Course ' || n from generate_series(1, $2::int) n`,
      [org, COURSES],
    );
    await real.pool.query('insert into course_email_settings (organisation_id) values ($1)', [org]);
    const people = await db.select().from(users).where(eq(users.organisationId, org));
    const mine = await db.select().from(courses).where(eq(courses.organisationId, org));
    const asked = people
      .filter(({ email }) => email.endsWith('@example.test') && /^\d+@/.test(email))
      .flatMap((person) => mine.map((course) => to(person.id, course.id)));
    expect(asked).toHaveLength(PEOPLE * COURSES);

    const started = performance.now();
    expect(await send(one, asked)).toEqual({ status: 'assigned' });
    const first = performance.now() - started;
    expect(await send(one, asked)).toEqual({ status: 'assigned' });
    const again = performance.now() - started - first;
    console.info(`${asked.length} lines in ms: ${JSON.stringify({ first, again })}`);

    expect(await count()).toBe(asked.length);
    expect(first).toBeLessThan(30_000);
    expect(again).toBeLessThan(10_000);
  });
});
