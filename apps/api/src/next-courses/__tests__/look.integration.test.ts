import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Database } from '@open-lms/db';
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
import { giveMissed, startNextCourses } from '../look.js';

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
  return { organisationId, next, userId };
}

const longAgo = () => new Date(Date.now() - 5 * 24 * 3600 * 1000);

describe('the look for people who were not given the next course', () => {
  it('gives it, with one line for each company, and says nothing the second time', async () => {
    const [one, two] = [await missed(), await missed()];

    await giveMissed(t.db, log, { all: false });
    await giveMissed(t.db, log, { all: false });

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

  it('goes on after a look that failed, with a line, and looks at everyone then', async () => {
    const before = await missed(longAgo());
    let broken = true;
    const db = new Proxy(t.db, {
      get(target, name) {
        if (broken && name === 'execute') {
          return () => Promise.reject(new Error('the database is away'));
        }
        return Reflect.get(target, name) as unknown;
      },
    }) as unknown as Database;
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
