import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  COACH_CONTENT,
  LINK_CONTENT,
  ROLEPLAY_CONTENT,
  seedEnrolment,
  stored,
  type SeededEnrolment,
  unnamed,
} from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { setPublished } from '../authoring.js';
import { removeEnrolment } from '../enrolments.js';
import { recordLaunchResult } from '../launch-result.js';
import { launchCourse } from '../launch.js';
import { findMyCourse } from '../my-course.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const enrolled = (content: object = COACH_CONTENT) => seedEnrolment(t.db, org, content);

async function launch({ userId, courseId }: SeededEnrolment): Promise<string> {
  const launched = await launchCourse(t.db, { organisationId: org, userId, courseId });
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  return launched.launchId;
}

const record = (userId: string, launchId: string, organisationId = org) =>
  recordLaunchResult(t.db, { organisationId, userId, launchId });
const rowsFor = (launchId: string) =>
  t.db.select().from(schema.launchResults).where(eq(schema.launchResults.launchId, launchId));

describe('the result of a coach or roleplay session', () => {
  it.each([COACH_CONTENT, ROLEPLAY_CONTENT])('completes a $kind course', async (content) => {
    const e = await enrolled(content);
    const launchId = await launch(e);

    const result = await record(e.userId, launchId);

    expect(result).toMatchObject({ status: 'recorded', score: null, courseId: e.courseId });
    expect(result).toMatchObject({ attempt: { progress: 1, completedAt: expect.any(Date) } });
    const mine = await findMyCourse(t.db, {
      organisationId: org,
      userId: e.userId,
      courseId: e.courseId,
    });
    expect(mine).toMatchObject({ status: 'found', course: { completedAt: expect.any(Date) } });
  });

  it('keeps every session, and the day the course was first completed', async () => {
    const e = await enrolled();
    const first = await record(e.userId, await launch(e));
    const again = await launch(e);
    const second = await record(e.userId, again);

    const [attempt, ...others] = await stored.attemptsOf(t.db, e.id);
    const kept = await t.db
      .select()
      .from(schema.launchResults)
      .where(eq(schema.launchResults.attemptId, attempt.id));
    expect(others).toEqual([]);
    expect(kept).toHaveLength(2);
    const completedAt = 'attempt' in first ? first.attempt.completedAt : undefined;
    expect(second).toMatchObject({ attempt: { completedAt } });
  });
});

describe('a result that is refused', () => {
  const nothingStored = async (launchId: string) => expect(await rowsFor(launchId)).toEqual([]);

  it('is of an earlier launch', async () => {
    const e = await enrolled();
    const earlier = await launch(e);
    await launch(e);
    expect(await record(e.userId, earlier)).toEqual({ status: 'not_found' });
    await nothingStored(earlier);
  });

  it('is of someone else’s launch, or asked for in another organisation', async () => {
    const launchId = await launch(await enrolled());
    const other = await enrolled();
    const elsewhere = await seedOrganisation(t.db);
    expect(await record(other.userId, launchId)).toEqual({ status: 'not_found' });
    expect(await record(other.userId, launchId, elsewhere)).toEqual({ status: 'not_found' });
    await nothingStored(launchId);
  });

  it('is of a link, which its learner completes', async () => {
    const e = await enrolled(LINK_CONTENT);
    const launchId = await launch(e);
    expect(await record(e.userId, launchId)).toEqual({ status: 'not_found' });
    await nothingStored(launchId);
  });

  it('comes after the enrolment was taken away', async () => {
    const e = await enrolled();
    const launchId = await launch(e);
    await removeEnrolment(t.db, { organisationId: org, courseId: e.courseId, userId: e.userId });
    expect(await record(e.userId, launchId)).toEqual({ status: 'not_enrolled' });
    await nothingStored(launchId);
  });

  it('comes after the course was unpublished', async () => {
    const e = await enrolled();
    const launchId = await launch(e);
    await setPublished(t.db, unnamed(org), e.courseId, false);
    expect(await record(e.userId, launchId)).toEqual({ status: 'not_published' });
    await nothingStored(launchId);
  });
});
