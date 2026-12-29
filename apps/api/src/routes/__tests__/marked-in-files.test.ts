import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson, stored } from '@open-lms/db/testing';
import { openWorld, seedTree, type Caller, type World } from '../../__tests__/org-tree-world.js';

// Marked at 01:30 in India on December 26, which is still December 25 in UTC.
const MARKED = {
  completedAt: new Date('2026-12-25T20:00:00Z'),
  completedReason: 'Attended the class on site',
  completedDay: '2026-12-26',
};

let w: World;
let admin: Caller;
let org: string;
let courseId: string;

beforeAll(async () => {
  w = await openWorld();
  ({ org } = await seedTree(w.db));
  admin = await w.signedIn(org, 'admin');
  courseId = await seedCourse(w.db, org, {
    title: 'Fire safety',
    completionRule: 'on_open',
  });
  const userId = await seedPerson(w.db, org, { displayName: 'Ada', status: 'active' });
  const enrolment = { organisationId: org, userId, courseId, ...MARKED };
  await w.db.insert(schema.enrolments).values(enrolment);
});
afterAll(() => w.close());

const FILES = [
  ['one course', () => `/progress/courses/${courseId}/learners/export`],
  ['every course', () => '/progress/learners/export'],
] as const;

it.each(FILES)('the file of %s has the day that was marked by hand', async (_what, path) => {
  const { status, text } = await w.as(admin).get(path());
  expect(status).toBe(200);
  expect(text).toContain('"Finished"');
  expect(text).toContain('"2026-12-26"');
  expect(text).not.toContain('2026-12-25');
});

describe('whether a course was completed by hand', () => {
  const DAY = '2026-12-01';
  const REASON = 'Attended the class on site';
  let finishedDay: string;
  let bothOwnDay: string;
  const mark = (userId: string) =>
    w
      .as(admin)
      .put(`/courses/${courseId}/enrolments/${userId}/completion`)
      .send({ day: DAY, reason: REASON });
  const finish = (caller: Caller) => w.as(caller).post(`/me/courses/${courseId}/launch`);
  const ownDay = async (caller: Caller): Promise<string> => {
    const [enrolment] = await stored.enrolmentsOf(w.db, caller.id);
    const [attempt] = enrolment ? await stored.attemptsOf(w.db, enrolment.id) : [];
    if (!attempt?.completedAt) {
      throw new Error('The learner’s own completion is missing');
    }
    return attempt.completedAt.toISOString().slice(0, DAY.length);
  };
  /** The status, the day it was finished, and the last cell, of the person with this name. */
  const said = (text: string, name: string): (string | undefined)[] => {
    const lines = text.trimEnd().split('\r\n');
    const cells = lines.map((line) => line.slice(1, -1).split('","'));
    const row = cells.find(([who]) => who === name) ?? [];
    return [row.at(-7), row.at(-3), row.at(-1)];
  };
  const called = async (displayName: string): Promise<Caller> => {
    const caller = await w.signedIn(org);
    await w.db.update(schema.users).set({ displayName }).where(eq(schema.users.id, caller.id));
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: org, userId: caller.id, courseId });
    return caller;
  };

  beforeAll(async () => {
    await called('Not yet');
    const finished = await called('Finished it');
    await finish(finished);
    finishedDay = await ownDay(finished);
    await mark((await called('Marked')).id);
    const both = await called('Marked, then finished it too');
    await mark(both.id);
    await finish(both);
    bothOwnDay = await ownDay(both);
  });

  it.each(FILES)('is the last column of the file of %s', async (_what, path) => {
    const { text } = await w.as(admin).get(path());
    expect(text.split('\r\n')[0]).toMatch(/"Finished \(UTC\)","Score","Completed by hand"$/);
    expect(said(text, 'Not yet')).toEqual(['Not started', '', 'No']);
    expect(said(text, 'Finished it')).toEqual(['Finished', finishedDay, 'No']);
    expect(said(text, 'Marked')).toEqual(['Finished', DAY, 'Yes']);
    expect(said(text, 'Marked, then finished it too')).toEqual(['Finished', DAY, 'Yes']);
    expect(text).not.toContain(REASON);
  });

  it('is "No" once the mark is taken back from somebody who finished it too', async () => {
    const [, path] = FILES[0];
    const both = 'Marked, then finished it too';
    const people = await w.db.select().from(schema.users).where(eq(schema.users.displayName, both));
    const at = `/courses/${courseId}/enrolments/${people[0]!.id}/completion`;
    expect((await w.as(admin).delete(at)).status).toBe(200);
    const { text } = await w.as(admin).get(path());
    expect(said(text, both)).toEqual(['Finished', bothOwnDay, 'No']);
  });
});
