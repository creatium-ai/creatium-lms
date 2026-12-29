import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ErrorBody,
  ItemLaunchResponse,
  MyCourse,
  MyCourseList,
  MyOutline,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedInModules, VIDEO_ITEM } from '@open-lms/db/testing';
import { openWorld, type World } from '../../__tests__/world.js';

const { enrolments } = schema;

let w: World;

beforeAll(async () => {
  w = await openWorld();
});

afterAll(async () => {
  await w.close();
});

async function learning() {
  const course = await seedInModules(w.db, w.org, [VIDEO_ITEM]);
  const learner = await w.actor();
  await w.db.insert(enrolments).values({
    organisationId: learner.organisationId,
    userId: learner.id,
    courseId: course.courseId,
  });
  const base = `/me/courses/${course.courseId}`;
  const end = (minutes: number) =>
    w.db
      .update(enrolments)
      .set({ endsAt: sql`now() + make_interval(mins => ${minutes}::int)` })
      .where(and(eq(enrolments.userId, learner.id), eq(enrolments.courseId, course.courseId)));
  const launch = () => learner.call('post', `${base}/items/${course.items[0]}/launch`);
  return { learner, base, end, launch };
}

describe('a course whose access ends', () => {
  it('opens and says until when a minute before', async () => {
    const { learner, base, end, launch } = await learning();
    await end(1);
    expect(ItemLaunchResponse.parse((await launch()).body).attempt).toBeDefined();
    const course = MyCourse.parse((await learner.call('get', base)).body);
    expect(course.endsAt).toBeDefined();
    expect(course.ended).toBeUndefined();
    expect(course.available).toBe(true);
  });

  it('refuses to open a minute after, and says it has ended', async () => {
    const { learner, base, end, launch } = await learning();
    await end(-1);
    const refused = await launch();
    expect([refused.status, ErrorBody.parse(refused.body).error.code]).toEqual([
      403,
      'access_ended',
    ]);
    const course = MyCourse.parse((await learner.call('get', base)).body);
    expect(course.ended).toBe(true);
    const outline = MyOutline.parse((await learner.call('get', `${base}/outline`)).body);
    expect([outline.ended, outline.endsAt]).toEqual([true, course.endsAt]);
    expect([course.available, outline.available]).toEqual([false, false]);
    const mine = MyCourseList.parse((await learner.call('get', '/me/courses')).body);
    expect(mine.items).toMatchObject([{ available: false, ended: true, countedAs: 'ended' }]);
  });

  it('says nothing of an end where there is none', async () => {
    const { learner, base } = await learning();
    const answer = (await learner.call('get', base)).body as object;
    expect(answer).not.toHaveProperty('endsAt');
    expect(answer).not.toHaveProperty('ended');
  });
});
