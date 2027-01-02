import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Database, readJobs, requestRetry, schema } from '@open-lms/db';
import {
  finishCourse,
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  seedRule,
  standing,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { trackJob } from '../../jobs/track.js';
import { looksIn, startNextCourses } from '../look.js';

const { enrolments, organisations } = schema;
let t: OpenTestDb;
const log = vi.fn();

beforeEach(async () => {
  t = await openTestDb();
  log.mockClear();
});
afterEach(() => t.close());

/** A company where someone finished a course and the nudge that follows never came. */
async function missed(completedAt = new Date()) {
  const organisationId = await seedOrganisation(t.db);
  const [first, next] = [
    await seedCourse(t.db, organisationId),
    await seedCourse(t.db, organisationId),
  ];
  await seedRule(t.db, organisationId, next, { kind: 'course', afterCourseId: first });
  const userId = await seedPerson(t.db, organisationId, { status: 'active' });
  await finishCourse(t.db, { organisationId, userId, courseId: first }, { completedAt });
  return { organisationId, first, next, userId };
}
type Missed = Awaited<ReturnType<typeof missed>>;

const finishedAt = ({ first }: Missed, completedAt: Date) =>
  t.db.update(enrolments).set({ completedAt }).where(eq(enrolments.courseId, first));
const close = ({ organisationId }: Missed, closed: boolean) =>
  t.db
    .update(organisations)
    .set({ closedAt: closed ? new Date() : null })
    .where(eq(organisations.id, organisationId));

const AWAY = new Error('the database is away');
/** The database with one of its functions behind `ask`, which may answer in its place. */
const withDb = (name: 'execute' | 'transaction', ask: (run: () => unknown) => unknown): Database =>
  new Proxy(t.db, {
    get(target, asked) {
      const own = Reflect.get(target, asked) as unknown;
      return asked === name && typeof own === 'function'
        ? (...args: unknown[]) => ask(() => own.apply(target, args) as unknown)
        : own;
    },
  }) as unknown as Database;

const longAgo = () => new Date(Date.now() - 5 * 24 * 3600 * 1000);

describe('the look for people who were not given the next course', () => {
  it('gives it, with one line for each company, and says nothing the second time', async () => {
    const [one, two] = [await missed(), await missed()];

    const look = looksIn(t.db, log);
    await look();
    await look();

    expect(await standing(t.db, one.next)).toEqual([one.userId]);
    expect(await standing(t.db, two.next)).toEqual([two.userId]);
    const line = { level: 'info', msg: 'missed next courses given', given: 1 };
    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith({ ...line, organisationId: one.organisationId });
    expect(log).toHaveBeenCalledWith({ ...line, organisationId: two.organisationId });
  });

  it('looks at everyone when the server starts, and then at the last day', async () => {
    const before = await missed(longAgo());
    const stop = startNextCourses(t.db, log, 20);
    try {
      await vi.waitFor(async () =>
        expect(await standing(t.db, before.next)).toEqual([before.userId]),
      );
      const later = await missed();
      const old = await missed(longAgo());
      await vi.waitFor(async () =>
        expect(await standing(t.db, later.next)).toEqual([later.userId]),
      );
      expect(await standing(t.db, old.next)).toEqual([]);
    } finally {
      stop();
    }
  });

  it('looks at everyone again once an hour, and at the last day in between', async () => {
    const look = looksIn(t.db, log);
    await look();
    const old = await missed(longAgo());

    // The looks are a minute apart.
    for (let minute = 1; minute < 60; minute += 1) {
      await look();
    }
    expect(await standing(t.db, old.next)).toEqual([]);
    await look();

    expect(await standing(t.db, old.next)).toEqual([old.userId]);
  });

  it('looks at everyone again after the companies could not be found', async () => {
    let broken = false;
    const db = withDb('execute', (run) => (broken ? Promise.reject(AWAY) : run()));
    const look = looksIn(db, log);
    await look();
    const old = await missed(longAgo());

    broken = true;
    await look();
    broken = false;
    await look();

    expect(await standing(t.db, old.next)).toEqual([old.userId]);
  });

  it('goes on after a look that failed, with a line, and looks at everyone then', async () => {
    const before = await missed(longAgo());
    let broken = true;
    const db = withDb('execute', (run) => (broken ? Promise.reject(AWAY) : run()));
    const stop = startNextCourses(db, log, 20);
    try {
      await vi.waitFor(() => expect(log).toHaveBeenCalled());
      expect(log).toHaveBeenCalledWith({
        level: 'error',
        msg: 'people without their next course could not be looked for',
        error: 'the database is away',
      });
      broken = false;
      await vi.waitFor(async () =>
        expect(await standing(t.db, before.next)).toEqual([before.userId]),
      );
    } finally {
      stop();
    }
  });
});

// A completion of five days ago is found by the first look only, unless the company stays due.
describe('a company that could not be given its courses', () => {
  const FAILS = () => Promise.reject(AWAY);
  const BUSY = () => Promise.resolve({ status: 'busy' });

  it('allows a retry when another worker already gave the only course that would succeed', async () => {
    const first = await missed(longAgo());
    const work = vi.fn((run: () => unknown) => run()).mockImplementationOnce(BUSY);
    const look = looksIn(withDb('transaction', work), log);
    await look();
    await looksIn(t.db, log)();
    expect(await standing(t.db, first.next)).toEqual([first.userId]);

    const other = await missed();
    const track = trackJob(t.db, 'next-courses', log);
    await t.db.execute(
      sql`alter table enrolments add constraint refuse_grant check (false) not valid`,
    );
    try {
      await track(look);
    } finally {
      await t.db.execute(sql`alter table enrolments drop constraint refuse_grant`);
    }
    expect(await standing(t.db, other.next)).toEqual([]);
    const [run] = await readJobs(t.db);
    expect(run).toMatchObject({ outcome: 'failed', failures: 1 });
    expect(await requestRetry(t.db, 'next-courses', run.runId)).toBe('requested');

    work.mockClear();
    expect(await track(look, true)).toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
    expect(await standing(t.db, first.next)).toEqual([first.userId]);
    expect(await standing(t.db, other.next)).toEqual([other.userId]);
  });

  it('keeps a real grant alongside a failure partial', async () => {
    const one = await missed();
    const two = await missed();
    const work = vi.fn((run: () => unknown) => run()).mockImplementationOnce(FAILS);
    await trackJob(t.db, 'next-courses', log)(looksIn(withDb('transaction', work), log));
    const [run] = await readJobs(t.db);
    expect(run).toMatchObject({ outcome: 'partly', failures: 1 });
    expect(await requestRetry(t.db, 'next-courses', run.runId)).toBe('refused');
    const given = [...(await standing(t.db, one.next)), ...(await standing(t.db, two.next))];
    expect(given).toHaveLength(1);
  });

  it.each([
    ['failed', FAILS],
    ['was busy', BUSY],
  ])('gets the full look again when it %s in the first one', async (_what, trouble) => {
    const old = await missed(longAgo());
    const answers = [trouble, trouble];
    const look = looksIn(
      withDb('transaction', (run) => (answers.shift() ?? run)()),
      log,
    );

    await look();
    await look();
    expect(await standing(t.db, old.next)).toEqual([]);
    await look();

    expect(await standing(t.db, old.next)).toEqual([old.userId]);
  });

  it.each([
    ['fails', FAILS],
    ['is busy', BUSY],
  ])('is not lost when it %s for more than a day later on', async (_what, trouble) => {
    let inTrouble = false;
    const look = looksIn(
      withDb('transaction', (run) => (inTrouble ? trouble() : run())),
      log,
    );
    await look();
    const late = await missed();
    inTrouble = true;
    await look();
    await finishedAt(late, longAgo());
    await look();
    inTrouble = false;
    await look();

    expect(await standing(t.db, late.next)).toEqual([late.userId]);
  });

  it('gets the course after it was closed for more than a day', async () => {
    const look = looksIn(t.db, log);
    const old = await missed(longAgo());
    await close(old, true);
    await look();
    await look();
    expect(await standing(t.db, old.next)).toEqual([]);

    await close(old, false);
    await look();

    expect(await standing(t.db, old.next)).toEqual([old.userId]);
  });

  it('does not make the others get the full look again', async () => {
    const troubled = await missed(longAgo());
    let first = true;
    const look = looksIn(
      withDb('transaction', (run) => {
        const answer = first ? FAILS() : run();
        first = false;
        return answer;
      }),
      log,
    );
    await look();
    const other = await missed(longAgo());

    await look();
    await look();

    expect(await standing(t.db, troubled.next)).toEqual([troubled.userId]);
    expect(await standing(t.db, other.next)).toEqual([]);
  });

  it('is off the list once it was given, and is said once', async () => {
    const old = await missed(longAgo());
    const work = vi.fn((run: () => unknown) => run());
    const look = looksIn(withDb('transaction', work), log);
    await look();
    await look();
    await look();

    expect(work).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toEqual([
      [
        {
          level: 'info',
          msg: 'missed next courses given',
          organisationId: old.organisationId,
          given: 1,
        },
      ],
    ]);
  });
});
