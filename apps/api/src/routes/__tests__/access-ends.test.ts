import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseProgress,
  ErrorBody,
  ItemLaunchResponse,
  MyCourse,
  MyCourseList,
  MyOutline,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { ageAttempt, seedInModules, VIDEO_ITEM } from '@open-lms/db/testing';
import { openWorld, type World } from '../../__tests__/world.js';

const { auditEvents, enrolments } = schema;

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
  return { learner, courseId: course.courseId, base, end, launch };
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

  it('keeps the other admin’s due date when retrying an access extension alone', async () => {
    const { learner, courseId, base } = await learning();
    const editor = await w.actor(['admin']);
    const other = await w.actor(['admin']);
    const path = `/courses/${courseId}/enrolments/${learner.id}`;
    const dueAt = '2990-05-12T23:59:59.000Z';
    const july = '2990-07-01T23:59:59.000Z';
    const august = '2990-08-01T23:59:59.000Z';
    const extend = (endsAtWas: string | null) =>
      editor.call('patch', path, { endsAt: august, endsAtWas });
    const edits = () =>
      w.db
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.actorId, editor.id), eq(auditEvents.targetId, learner.id)));
    const check = async (endsAt: string) => {
      const rows = await w.db.select().from(enrolments).where(eq(enrolments.userId, learner.id));
      expect(rows).toMatchObject([{ courseId, dueAt: new Date(dueAt), endsAt: new Date(endsAt) }]);
      const report = await editor.call('get', `/progress/courses/${courseId}/learners`);
      const people = CourseProgress.parse(report.body).items.filter(
        (row) => row.userId === learner.id,
      );
      expect(people).toMatchObject([{ ownDueAt: dueAt, endsAt }]);
      const course = MyCourse.parse((await learner.call('get', base)).body);
      expect(course).toMatchObject({ dueAt, endsAt, available: true });
    };

    const changed = { due: { kind: 'fixed', at: dueAt }, endsAt: july, endsAtWas: null };
    expect((await other.call('patch', path, changed)).status).toBe(200);
    expect((await extend(null)).status).toBe(409);
    await check(july);
    expect(await edits()).toEqual([]);

    expect((await extend(july)).status).toBe(200);
    await check(august);
    expect(await edits()).toHaveLength(1);
    expect((await extend(july)).status).toBe(200);
    await check(august);
    expect(await edits()).toMatchObject([
      {
        action: 'enrolment.end_changed',
        details: { courseId, from: '2990-07-01', to: '2990-08-01' },
      },
    ]);
  });

  it('resumes saved video progress after an admin renews access with the current dates', async () => {
    const { learner, courseId, base, end, launch } = await learning();
    const admin = await w.actor(['admin']);
    const enrolment = `/courses/${courseId}/enrolments/${learner.id}`;
    const endsAt = '2990-05-10T23:59:59.000Z';
    const due = { kind: 'fixed', at: '2989-05-10T23:59:59.000Z' };
    const edit = { endsAt, due, dueWas: { kind: 'none' } };

    expect((await admin.call('patch', enrolment, { endsAt, endsAtWas: null })).status).toBe(200);
    const { attempt, launchId } = ItemLaunchResponse.parse((await launch()).body);
    const report = (watchedSeconds: number, positionSeconds: number) =>
      learner.call('post', `/me/attempts/${attempt.attemptId}/progress`, {
        launchId,
        watchedSeconds,
        positionSeconds,
      });
    await ageAttempt(w.db, attempt.attemptId, 30);
    expect((await report(30, 42)).status).toBe(200);

    await end(-1);
    const read = async () => MyCourse.parse((await learner.call('get', base)).body);
    const expired = await read();
    expect(expired).toMatchObject({ available: false, ended: true, dueAt: null });
    const denied = await report(60, 90);
    expect([denied.status, ErrorBody.parse(denied.body).error.code]).toEqual([403, 'access_ended']);

    const stale = await admin.call('patch', enrolment, { ...edit, endsAtWas: null });
    expect([stale.status, ErrorBody.parse(stale.body).error.code]).toEqual([409, 'conflict']);
    expect(await read()).toMatchObject({ endsAt: expired.endsAt, dueAt: null, available: false });

    expect(
      (await admin.call('patch', enrolment, { ...edit, endsAtWas: expired.endsAt })).status,
    ).toBe(200);
    expect(await read()).toMatchObject({ endsAt, dueAt: due.at, available: true });
    expect(ItemLaunchResponse.parse((await launch()).body)).toMatchObject({
      attempt: { attemptId: attempt.attemptId, progress: 0.05, completedAt: null },
      resumePositionSeconds: 42,
    });
  });
});
