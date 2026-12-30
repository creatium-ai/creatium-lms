import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AuditEventsPage,
  CourseProgress,
  Enrolment,
  ErrorBody,
  MyCourse,
  MyCourseList,
  MyOutline,
  MyProgress,
  PersonCourseList,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, stored } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const DAY = '2026-12-01';
const REASON = 'Attended the class on site';
const MARK = { day: DAY, reason: REASON };
const COMPLETED_AT = '2026-12-01T10:00:00.000Z';

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
  const name = { displayName: 'Robin Vale' };
  await w.db.update(schema.users).set(name).where(eq(schema.users.id, admin.id));
});

afterAll(async () => {
  await w.close();
});

const codeOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error.code;
const path = (courseId: string, userId: string) =>
  `/courses/${courseId}/enrolments/${userId}/completion`;

/** Somebody who can sign in, enrolled in a new course. */
async function learner(course = {}) {
  const who = await w.actor();
  const courseId = await seedCourse(w.db, w.org, course);
  await admin.call('put', `/courses/${courseId}/enrolments/${who.id}`);
  return { who, courseId, at: path(courseId, who.id) };
}
const rowOf = async (userId: string) => (await stored.enrolmentsOf(w.db, userId))[0];

describe('PUT /courses/:courseId/enrolments/:userId/completion', () => {
  it('marks the person as completed on that day', async () => {
    const { who, at } = await learner();
    const res = await admin.call('put', at, MARK);
    expect(res.status).toBe(200);
    expect(Enrolment.parse(res.body)).toMatchObject({ userId: who.id, completedAt: COMPLETED_AT });
    expect((await admin.call('put', at, { ...MARK, day: '2026-11-20' })).body).toMatchObject({
      completedAt: '2026-11-20T10:00:00.000Z',
    });
  });

  it.each([
    ['a day still to come', { ...MARK, day: '2099-01-01' }, 'body.day'],
    ['no reason', { day: DAY }, 'body.reason'],
    ['a reason of spaces', { ...MARK, reason: '  ' }, 'body.reason'],
    ['half an emoji in the reason', { ...MARK, reason: 'bad \ud800 end' }, 'body.reason'],
    ['no day', { reason: REASON }, 'body.day'],
  ])('refuses %s, and says where', async (_what, body, field) => {
    const { who, at } = await learner();
    const res = await admin.call('put', at, body);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toMatchObject([{ path: field }]);
    expect(await rowOf(who.id)).toMatchObject({ completedAt: null });
  });

  it('never writes over what the person completed themselves', async () => {
    const { who, courseId, at } = await learner({ completionRule: 'on_open' });
    await who.call('post', `/me/courses/${courseId}/launch`);
    const { completedAt } = await rowOf(who.id);
    expect(completedAt).toBeInstanceOf(Date);
    const put = await admin.call('put', at, MARK);
    const taken = await admin.call('delete', at);
    expect([put, taken].map((res) => [res.status, codeOf(res)])).toEqual([
      [409, 'conflict'],
      [409, 'conflict'],
    ]);
    expect(await rowOf(who.id)).toMatchObject({ completedAt, completedReason: null });
  });

  it('answers 404 for somebody who is not enrolled', async () => {
    const { courseId } = await learner();
    const at = path(courseId, (await w.actor()).id);
    expect((await admin.call('put', at, MARK)).status).toBe(404);
    expect((await admin.call('delete', at)).status).toBe(404);
  });

  it('is refused to managers, authors, auditors and the learner', async () => {
    const { who, at } = await learner();
    const others = await Promise.all(
      (['manager', 'author', 'auditor'] as const).map((role) => w.actor([role])),
    );
    for (const actor of [who, ...others]) {
      expect((await actor.call('put', at, MARK)).status).toBe(403);
      expect((await actor.call('delete', at)).status).toBe(403);
    }
    expect(await rowOf(who.id)).toMatchObject({ completedAt: null });
  });
});

describe('DELETE /courses/:courseId/enrolments/:userId/completion', () => {
  it('refuses to undo a mark changed after it was reviewed', async () => {
    const { who, courseId, at } = await learner();
    const other = await w.actor(['admin']);
    expect((await admin.call('put', at, MARK)).status).toBe(200);

    const newer = { ...MARK, reason: 'Supervisor confirmed completion' };
    expect((await other.call('put', at, { ...newer, was: MARK })).status).toBe(200);
    const undo = await admin.call('delete', at, { was: MARK });
    expect(undo.status).toBe(409);
    expect(codeOf(undo)).toBe('conflict');
    expect(await rowOf(who.id)).toMatchObject({ completedReason: newer.reason });

    const progress = await who.call('get', `/me/progress?courseId=${courseId}`);
    expect(progress.status).toBe(200);
    expect(MyProgress.parse(progress.body)).toMatchObject({
      completedByHand: true,
      state: 'completed',
      completedAt: COMPLETED_AT,
    });
  });

  it('leaves the person as far as they are themselves', async () => {
    const { who, courseId, at } = await learner({ completionRule: 'on_open' });
    await admin.call('put', at, MARK);
    expect((await admin.call('delete', at)).body).toMatchObject({ completedAt: null });

    await admin.call('put', at, MARK);
    await who.call('post', `/me/courses/${courseId}/launch`);
    const back = Enrolment.parse((await admin.call('delete', at)).body);
    const [attempt] = await stored.attemptsOf(w.db, back.id);
    expect(back.completedAt).toBe(attempt.completedAt?.toISOString());
  });
});

describe('what others see of a mark', () => {
  it('tells the reports who marked it and why', async () => {
    const { who, courseId, at } = await learner();
    await admin.call('put', at, MARK);
    const manager = await w.actor(['manager']);
    const mark = { completionMark: { byName: 'Robin Vale', reason: REASON, day: DAY } };
    const inCourse = await manager.call('get', `/progress/courses/${courseId}/learners`);
    expect(CourseProgress.parse(inCourse.body).items).toMatchObject([mark]);
    const ofPerson = await manager.call('get', `/progress/people/${who.id}/courses`);
    expect(PersonCourseList.parse(ofPerson.body).items).toMatchObject([mark]);
  });

  it('tells the learner that it was by hand, and never by whom or why', async () => {
    const { who, courseId, at } = await learner();
    await admin.call('put', at, MARK);
    const own = await who.call('get', `/me/courses/${courseId}`);
    const list = await who.call('get', '/me/courses');
    const outline = await who.call('get', `/me/courses/${courseId}/outline`);
    const progress = await who.call('get', `/me/progress?courseId=${courseId}`);
    const summary = await who.call('get', '/me/progress/summary');
    const byHand = {
      completedByHand: true,
      completedDay: DAY,
      state: 'completed',
      completedAt: COMPLETED_AT,
    };
    expect(MyCourse.parse(own.body)).toMatchObject(byHand);
    expect(MyCourseList.parse(list.body).items).toMatchObject([byHand]);
    expect(MyOutline.parse(outline.body)).toMatchObject(byHand);
    expect(MyProgress.parse(progress.body)).toMatchObject(byHand);
    const all = JSON.stringify([own, list, outline, progress, summary].map(({ body }) => body));
    expect(all).not.toContain(REASON);
    expect(all).not.toContain('Robin Vale');
    expect(all).not.toContain(admin.id);
  });

  it('keeps who, whom, when and why in the audit log, and only ids in the log of the API', async () => {
    const { who, courseId, at } = await learner();
    await admin.call('put', at, MARK);
    await admin.call('put', at, MARK);
    await admin.call('delete', at);
    const res = await admin.call('get', `/audit-events?subjectType=person&subjectId=${who.id}`);
    const events = AuditEventsPage.parse(res.body).items;
    expect(events.slice(0, 2)).toMatchObject([
      { action: 'enrolment.mark_removed', details: { courseId } },
      { action: 'enrolment.marked_complete', details: { courseId, ...MARK } },
    ]);
    expect(events).toHaveLength(3);
    const lines = w.logLines().filter((line) => line.personId === who.id);
    expect(lines).toMatchObject([
      { msg: 'course marked as completed by hand', courseId },
      { msg: 'completion by hand undone', courseId },
    ]);
    expect(JSON.stringify(w.logLines())).not.toContain(REASON);
  });
});
