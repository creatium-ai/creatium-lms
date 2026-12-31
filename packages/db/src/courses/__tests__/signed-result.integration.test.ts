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
import { CompanyClosedError } from '../../company-access.js';
import { setPublished } from '../authoring.js';
import { removeEnrolment } from '../enrolments.js';
import { launchItem } from '../items/launch.js';
import { recordLaunchResult } from '../launch-result.js';
import { launchCourse } from '../launch.js';
import { listKeptResults } from '../scores.js';
import { keepSignedLaunch, recordSignedResult, type PlayedContent } from '../signed-result.js';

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
    ? launchItem(t.db, { ...request, itemId }, keepSignedLaunch)
    : launchCourse(t.db, request, keepSignedLaunch));
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  return { attemptId: launched.attempt.id, launchId: launched.launchId };
}

type Launch = Awaited<ReturnType<typeof launch>>;

const sign = (at: Launch, score: number | null, isFrom = (_: PlayedContent) => true) =>
  recordSignedResult(t.db, { ...at, score, isFrom, signedAt: new Date() });
const at = (time: string) => new Date(`2026-12-24T${time}Z`);
const signAt = (one: Launch, score: number | null, signedAt: Date) =>
  recordSignedResult(t.db, { ...one, score, signedAt, isFrom: () => true });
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
      expect(await sign(at, 0.82)).toMatchObject({
        ...recorded,
        events: [{ type: 'course_completed', courseId: e.courseId }],
      });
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
  it('gives the page its score, and leaves what the browser said as practice', async () => {
    const { e, at: launched } = await open(COACH_CONTENT);
    const { launchId } = launched;
    const say = () =>
      recordLaunchResult(t.db, { organisationId: org, userId: e.userId, launchId, score: 1 });
    expect(await say()).toMatchObject({ score: 1 });
    expect(await shownFor(e.id)).toEqual([]);
    await sign(launched, 0.8);
    expect(await say()).toMatchObject({ score: 0.8 });
    expect(await shownFor(e.id)).toEqual([0.8]);
    const kept = await t.db
      .select({ score: schema.launchResults.score })
      .from(schema.launchResults)
      .where(eq(schema.launchResults.launchId, launchId));
    expect(kept).toEqual([{ score: 1 }]);
  });

  it('leaves the skill levels alone, as does what the browser said', async () => {
    const { e, at: launched } = await open(COACH_CONTENT);
    const { learnerSkillLevels: levels, skills } = schema;
    const person = { organisationId: org, userId: e.userId };
    const [skill] = await t.db
      .insert(skills)
      .values({ organisationId: org, name: 'Discovery' })
      .returning();
    await t.db
      .insert(levels)
      .values({ ...person, skillId: skill.id, level: 4, source: 'assessment' });
    const kept = () => t.db.select().from(levels).where(eq(levels.userId, e.userId));
    const before = await kept();
    await recordLaunchResult(t.db, { ...person, launchId: launched.launchId, score: 0.1 });
    await sign(launched, 0.2);
    expect(before).toHaveLength(1);
    expect(await kept()).toEqual(before);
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
});

describe.each([LINK_CONTENT, COACH_CONTENT])('a $kind opened again before its score', (content) => {
  it('keeps the first session’s score, until the later one has its own', async () => {
    const { e, at: first } = await open(content);
    const second = await launch(e);
    expect(await sign(first, 0.3)).toMatchObject({ status: 'recorded' });
    expect(await shownFor(e.id)).toEqual([0.3]);
    await sign(second, 0.9);
    await sign(first, 0.4);
    expect(await shownFor(e.id)).toEqual([0.9]);
    await launch(e);
    await sign(first, 0.5);
    expect(await shownFor(e.id)).toEqual([0.9]);
  });
});

describe('signed results out of order', () => {
  it.each([
    [0.4, 0.9],
    [0.9, 0.4],
  ])('keeps the higher score when %s and %s have the same signing time', async (first, second) => {
    const { e, at: one } = await open();
    const sameSecond = at('10:00:00');
    await signAt(one, first, sameSecond);
    await signAt(one, second, sameSecond);
    expect(await shownFor(e.id)).toEqual([0.9]);
  });

  it('leave the newest score, whatever arrives last', async () => {
    const { e, at: one } = await open();
    await signAt(one, 0.9, at('10:00:02'));
    expect(await signAt(one, 0.4, at('10:00:01'))).toMatchObject({ status: 'recorded' });
    expect(await shownFor(e.id)).toEqual([0.9]);
    await signAt(one, 0.5, at('10:00:03'));
    expect(await shownFor(e.id)).toEqual([0.5]);
  });

  it('take a score that was signed before a result without one', async () => {
    const { e, at: one } = await open();
    await signAt(one, null, at('10:00:02'));
    await signAt(one, 0.7, at('10:00:01'));
    expect(await shownFor(e.id)).toEqual([0.7]);
  });
});

describe('a signed result that is refused', () => {
  it('belongs to an item removed since launch', async () => {
    const e = await seedInModules(t.db, org, [{ ...LINK_CONTENT, title: 'One' }]);
    const [itemId] = e.items;
    const one = await launch(e, itemId);
    await t.db
      .update(schema.courseItems)
      .set({ moduleId: null, removedAt: new Date() })
      .where(eq(schema.courseItems.id, itemId));
    expect(await sign(one, 1)).toEqual(NOT_FOUND);
    expect(await shownFor(e.id)).toEqual([]);
  });

  it('belongs to a coach replaced on the same site', async () => {
    const { e, at: one } = await open(COACH_CONTENT);
    await t.db
      .update(schema.courses)
      .set({ launchTargetId: 'coach-profile-8' })
      .where(eq(schema.courses.id, e.courseId));
    expect(await sign(one, 1)).toEqual(NOT_FOUND);
    expect(await shownFor(e.id)).toEqual([]);
  });

  it('is of no launch of that attempt', async () => {
    const { at } = await open();
    const { at: other } = await open();
    expect(await sign({ ...at, launchId: UNKNOWN }, 1)).toEqual(NOT_FOUND);
    expect(await sign({ ...at, attemptId: UNKNOWN }, 1)).toEqual(NOT_FOUND);
    expect(await sign({ ...at, launchId: other.launchId }, 1)).toEqual(NOT_FOUND);
  });

  it('is of a launch that was handed to no trusted site, or opened something else', async () => {
    const e = await seedEnrolment(t.db, org, LINK_CONTENT);
    const plain = await launchCourse(t.db, { ...e, organisationId: org });
    const { attempt, launchId } = plain as Extract<typeof plain, { status: 'launched' }>;
    expect(await sign({ attemptId: attempt.id, launchId }, 1)).toEqual(NOT_FOUND);
    const earlier = await launch(e);
    const contentUrl = 'https://example.test/now-another';
    await t.db.update(schema.courses).set({ contentUrl }).where(eq(schema.courses.id, e.courseId));
    expect(await sign(earlier, 1)).toEqual(NOT_FOUND);
  });

  it('comes while the company is closed, and counts once it is open again', async () => {
    const { e, at: one } = await open();
    const setClosed = (closedAt: Date | null) =>
      t.db.update(schema.organisations).set({ closedAt }).where(eq(schema.organisations.id, org));
    await setClosed(new Date());
    await expect(sign(one, 1)).rejects.toThrow(CompanyClosedError);
    await setClosed(null);
    expect(await shownFor(e.id)).toEqual([]);
    expect(await sign(one, 1)).toMatchObject({ status: 'recorded' });
  });

  it('refuses a late score once access has ended', async () => {
    const { e, at } = await open();
    await t.db
      .update(schema.enrolments)
      .set({ endsAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.enrolments.id, e.id));
    expect(await sign(at, 1)).toEqual({ status: 'access_ended' });
    expect(await shownFor(e.id)).toEqual([]);
    expect((await stored.enrolment(t.db, e.id)).completedAt).toBeNull();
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
