import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  COACH_CONTENT,
  LINK_CONTENT,
  seedEnrolment,
  stored,
  type SeededEnrolment,
  unnamed,
} from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { setPublished } from '../authoring.js';
import { removeEnrolment } from '../enrolments.js';
import { launchItem } from '../items/launch.js';
import { recordLaunchResult } from '../launch-result.js';
import { launchCourse } from '../launch.js';
import { listKeptResults } from '../scores.js';
import { recordSignedResult, type PlayedContent } from '../signed-result.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const NOT_FOUND = { status: 'not_found' };

async function launch({ userId, courseId }: SeededEnrolment, itemId?: string) {
  const request = { organisationId: org, userId, courseId };
  const launched = await (itemId
    ? launchItem(t.db, { ...request, itemId })
    : launchCourse(t.db, request));
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  return { attemptId: launched.attempt.id, launchId: launched.launchId };
}

type Launch = Awaited<ReturnType<typeof launch>>;

const sign = (at: Launch, score: number | null, isFrom = (_: PlayedContent) => true) =>
  recordSignedResult(t.db, { ...at, score, isFrom });
const shownFor = async (enrolmentId: string) =>
  (await listKeptResults(t.db, org, [enrolmentId])).map(({ signedScore }) => signedScore);

async function open(content: object = LINK_CONTENT) {
  const e = await seedEnrolment(t.db, org, content);
  return { e, at: await launch(e) };
}

describe('a signed result', () => {
  it.each([LINK_CONTENT, COACH_CONTENT])(
    'completes a $kind and shows its score',
    async (content) => {
      const { e, at } = await open(content);
      const recorded = { status: 'recorded', organisationId: org, courseId: e.courseId };
      expect(await sign(at, 0.82)).toEqual(recorded);
      expect(await shownFor(e.id)).toEqual([0.82]);
      expect((await stored.enrolment(t.db, e.id)).completedAt).toBeInstanceOf(Date);
    },
  );

  it('asks whether the sender runs what was opened', async () => {
    const { e, at } = await open(COACH_CONTENT);
    let asked: PlayedContent | undefined;
    const refused = await sign(at, 1, (played) => {
      asked = played;
      return false;
    });
    expect(refused).toEqual(NOT_FOUND);
    const { kind, contentUrl, launchTargetId } = COACH_CONTENT;
    expect(asked).toMatchObject({ kind, contentUrl, launchTargetId });
    expect(await shownFor(e.id)).toEqual([]);
  });

  it('may come again: the newest score counts, and none takes nothing away', async () => {
    const { e, at } = await open();
    await sign(at, 0.4);
    await sign(at, 0.6);
    await sign(at, null);
    expect(await shownFor(e.id)).toEqual([0.6]);
  });

  it('is of one item of a course made of modules', async () => {
    const e = await seedInModules(t.db, org, [
      { ...LINK_CONTENT, title: 'One' },
      { ...LINK_CONTENT, title: 'Two' },
    ]);
    const [one] = e.items;
    expect(await sign(await launch(e, one), 0.5)).toMatchObject({ status: 'recorded' });
    const kept = await listKeptResults(t.db, org, [e.id]);
    expect(kept).toMatchObject([{ item: { id: one }, signedScore: 0.5 }]);
  });
});

describe('a signed result and the learner’s own page', () => {
  it('gives the page its score, whichever comes first', async () => {
    const { e, at } = await open(COACH_CONTENT);
    const say = () =>
      recordLaunchResult(t.db, { organisationId: org, userId: e.userId, launchId: at.launchId });
    expect(await say()).toMatchObject({ score: null });
    expect(await shownFor(e.id)).toEqual([]);
    await sign(at, 0.8);
    expect(await say()).toMatchObject({ score: 0.8 });
  });

  it('takes the late score of a session that ended before the course was opened again', async () => {
    const { e, at: first } = await open(COACH_CONTENT);
    await recordLaunchResult(t.db, {
      organisationId: org,
      userId: e.userId,
      launchId: first.launchId,
    });
    const second = await launch(e);
    expect(await sign(first, 0.3)).toMatchObject({ status: 'recorded' });
    expect(await shownFor(e.id)).toEqual([0.3]);
    await sign(second, 0.9);
    await sign(first, 0.4);
    expect(await shownFor(e.id)).toEqual([0.9]);
  });

  it('is not shown any more once the course opens something else', async () => {
    const { e, at } = await open();
    await sign(at, 0.7);
    await t.db
      .update(schema.courses)
      .set({ contentUrl: 'https://example.test/other' })
      .where(eq(schema.courses.id, e.courseId));
    expect(await shownFor(e.id)).toEqual([]);
  });

  it('is never read from what an older version kept of a browser', async () => {
    const { e, at } = await open(COACH_CONTENT);
    await t.db.insert(schema.launchResults).values({ ...at, organisationId: org, score: 1 });
    expect(await shownFor(e.id)).toEqual([]);
  });
});

describe('a signed result that is refused', () => {
  it('is of no launch of that attempt', async () => {
    const { at } = await open();
    const { at: other } = await open();
    expect(await sign({ ...at, launchId: UNKNOWN }, 1)).toEqual(NOT_FOUND);
    expect(await sign({ ...at, attemptId: UNKNOWN }, 1)).toEqual(NOT_FOUND);
    expect(await sign({ ...at, launchId: other.launchId }, 1)).toEqual(NOT_FOUND);
  });

  it('comes after the enrolment was taken away', async () => {
    const { e, at } = await open();
    await removeEnrolment(t.db, { organisationId: org, courseId: e.courseId, userId: e.userId });
    expect(await sign(at, 1)).toEqual({ status: 'not_enrolled' });
  });

  it('comes after the person was turned off, or the course unpublished', async () => {
    const { e, at } = await open();
    await setPublished(t.db, unnamed(org), e.courseId, false);
    expect(await sign(at, 1)).toEqual({ status: 'not_published' });
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, e.userId));
    expect(await sign(at, 1)).toEqual({ status: 'deactivated' });
  });
});
