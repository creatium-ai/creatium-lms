import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseProgress,
  EnrolledByHand,
  ENROLMENT_REVIEW_CHANGED,
  Enrolment,
  ErrorBody,
  LaunchResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ageAttempt,
  seedCourse,
  seedEnrolment,
  seedPerson,
  stored,
  VIDEO_CONTENT,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});

afterAll(async () => {
  await w.close();
});

const codeOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error.code;
const path = (courseId: string, userId: string) => `/courses/${courseId}/enrolments/${userId}`;

describe('PUT /courses/:courseId/enrolments/:userId', () => {
  it('enrols the person, and doing it again answers the same enrolment', async () => {
    const courseId = await seedCourse(w.db, w.org);
    const userId = await seedPerson(w.db, w.org);

    const first = await admin.call('put', path(courseId, userId));
    const second = await admin.call('put', path(courseId, userId));

    expect(first.status).toBe(200);
    expect(Enrolment.parse(first.body)).toMatchObject({
      courseId,
      userId,
      completedAt: null,
      removedAt: null,
    });
    expect(second.body).toEqual({ ...first.body, changed: false });
    expect(await stored.enrolmentsOf(w.db, userId)).toHaveLength(1);
  });

  it('says whether the request changed anything', async () => {
    const courseId = await seedCourse(w.db, w.org);
    const userId = await seedPerson(w.db, w.org);
    const due = { due: { kind: 'fixed', at: '2099-01-01T00:00:00.000Z' } };

    const first = await admin.call('put', path(courseId, userId));
    const newDue = await admin.call('put', path(courseId, userId), due);
    const sameDue = await admin.call('put', path(courseId, userId), due);

    expect([first, newDue, sameDue].map(({ body }) => EnrolledByHand.parse(body).changed)).toEqual([
      true,
      true,
      false,
    ]);
    // A client that does not know of it reads the answer as before.
    expect(Enrolment.parse(sameDue.body)).not.toHaveProperty('changed');
  });

  it('enrols a person and a course whose ids are not a numbered uuid version', async () => {
    const courseId = await seedCourse(w.db, w.org, { id: '00000000-0000-0000-0000-0000000000c1' });
    const userId = await seedPerson(w.db, w.org, { id: '00000000-0000-0000-0000-0000000000a1' });

    const res = await admin.call('put', path(courseId, userId));

    expect(res.status).toBe(200);
    expect(Enrolment.parse(res.body)).toMatchObject({ courseId, userId });
  });

  it('enrols into a course that is not published yet', async () => {
    const courseId = await seedCourse(w.db, w.org, { published: false });
    const userId = await seedPerson(w.db, w.org);
    expect((await admin.call('put', path(courseId, userId))).status).toBe(200);
  });

  it('refuses a deactivated person, and writes nothing', async () => {
    const courseId = await seedCourse(w.db, w.org);
    const userId = await seedPerson(w.db, w.org, {
      status: 'deactivated',
      deactivatedAt: new Date(),
    });
    const res = await admin.call('put', path(courseId, userId));
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe('conflict');
    expect(await stored.enrolmentsOf(w.db, userId)).toEqual([]);
  });

  it('answers 404 for a course of another organisation, and writes nothing', async () => {
    const courseId = await seedCourse(w.db, w.otherOrg);
    const userId = await seedPerson(w.db, w.org);
    const res = await admin.call('put', path(courseId, userId));
    expect(res.status).toBe(404);
    expect(await stored.enrolmentsOf(w.db, userId)).toEqual([]);
  });

  it('answers 404 for a person of another organisation, and writes nothing', async () => {
    const courseId = await seedCourse(w.db, w.org);
    const userId = await seedPerson(w.db, w.otherOrg);
    const res = await admin.call('put', path(courseId, userId));
    expect(res.status).toBe(404);
    expect(await stored.enrolmentsOf(w.db, userId)).toEqual([]);
  });
});

describe('DELETE /courses/:courseId/enrolments/:userId', () => {
  it('removes the enrolment and keeps the completion that was earned', async () => {
    const enrolment = await seedEnrolment(w.db, w.org, { completionRule: 'on_open' });
    const completedAt = new Date('2026-05-06T07:08:09.000Z');
    await w.db
      .insert(schema.attempts)
      .values({ organisationId: w.org, enrolmentId: enrolment.id, progress: 1, completedAt });

    const res = await admin.call('delete', path(enrolment.courseId, enrolment.userId));

    expect(res.status).toBe(200);
    expect(Enrolment.parse(res.body).removedAt).not.toBeNull();
    const [attempt] = await stored.attemptsOf(w.db, enrolment.id);
    expect(attempt.completedAt).toEqual(completedAt);
  });

  it('then enrolling again brings the same enrolment back', async () => {
    const enrolment = await seedEnrolment(w.db, w.org);
    await admin.call('delete', path(enrolment.courseId, enrolment.userId));
    const res = await admin.call('put', path(enrolment.courseId, enrolment.userId));
    expect(res.body).toMatchObject({ id: enrolment.id, removedAt: null });
  });

  it('pauses access when removed and resumes the same video progress when enrolled again', async () => {
    const learner = await w.actor();
    const courseId = await seedCourse(w.db, w.org, VIDEO_CONTENT);
    const enrolmentPath = path(courseId, learner.id);
    const launchPath = `/me/courses/${courseId}/launch`;
    const enrolled = await admin.call('put', enrolmentPath);
    const { id } = Enrolment.parse(enrolled.body);
    const first = await learner.call('post', launchPath);
    const { attempt, launchId } = LaunchResponse.parse(first.body);
    const progressPath = `/me/attempts/${attempt.attemptId}/progress`;
    const report = (watchedSeconds: number, positionSeconds: number) =>
      learner.call('post', progressPath, { launchId, watchedSeconds, positionSeconds });
    await ageAttempt(w.db, attempt.attemptId, 30);
    expect((await report(30, 42)).status).toBe(200);

    expect((await admin.call('delete', enrolmentPath)).status).toBe(200);
    await ageAttempt(w.db, attempt.attemptId, 60);
    const before = await stored.attemptsOf(w.db, id);
    const denied = await report(60, 90);
    expect([denied.status, codeOf(denied)]).toEqual([403, 'not_enrolled']);
    expect(await stored.attemptsOf(w.db, id)).toEqual(before);

    const restored = await admin.call('put', enrolmentPath);
    expect(Enrolment.parse(restored.body)).toMatchObject({ id, removedAt: null });
    const resumed = await learner.call('post', launchPath);
    expect(LaunchResponse.parse(resumed.body)).toMatchObject({
      attempt: { attemptId: attempt.attemptId, progress: 0.05, completedAt: null },
      resumePositionSeconds: 42,
    });
    expect((await stored.attemptsOf(w.db, id)).map((row) => row.id)).toEqual([attempt.attemptId]);
  });

  it('answers 404 when the person was never enrolled', async () => {
    const courseId = await seedCourse(w.db, w.org);
    const userId = await seedPerson(w.db, w.org);
    expect((await admin.call('delete', path(courseId, userId))).status).toBe(404);
  });

  it('answers 404 for an enrolment of another organisation, and leaves it', async () => {
    const theirs = await seedEnrolment(w.db, w.otherOrg);
    const res = await admin.call('delete', path(theirs.courseId, theirs.userId));
    expect(res.status).toBe(404);
    expect((await stored.enrolment(w.db, theirs.id)).removedAt).toBeNull();
  });
});

it('requires a new roster review after a learner is removed and re-enrolled', async () => {
  const colleague = await w.actor(['admin']);
  const learner = await w.actor();
  const courseId = await seedCourse(w.db, w.org, { published: true });
  const enrolment = path(courseId, learner.id);
  const roster = '/progress/courses/' + courseId.toUpperCase() + '/learners';

  expect((await admin.call('put', enrolment)).status).toBe(200);
  const first = await admin.call('get', roster);
  expect(first.status).toBe(200);
  const [original] = CourseProgress.parse(first.body).items;
  expect(original).toMatchObject({ userId: learner.id, removalReview: expect.any(String) });

  expect((await colleague.call('delete', path(courseId.toUpperCase(), learner.id))).status).toBe(
    200,
  );
  const due = { kind: 'fixed', at: '2099-02-01T00:00:00.000Z' };
  expect((await colleague.call('put', enrolment, { due })).status).toBe(200);
  const malformed = await admin.call('delete', enrolment + '?review=wrong');
  expect(malformed.status).toBe(400);
  const held = await admin.call('delete', enrolment + '?review=' + original.removalReview);
  expect(held.status).toBe(409);
  expect(ErrorBody.parse(held.body).error).toMatchObject({
    code: 'conflict',
    details: [{ path: ENROLMENT_REVIEW_CHANGED }],
  });
  const row = await stored.enrolment(w.db, original.enrolmentId);
  expect(row).toMatchObject({ removedAt: null, dueAt: new Date(due.at) });
  expect((await learner.call('get', '/me/courses/' + courseId)).status).toBe(200);

  const newRoster = await admin.call('get', roster);
  const [renewed] = CourseProgress.parse(newRoster.body).items;
  expect(renewed.removalReview).not.toBe(original.removalReview);
  expect(renewed).toMatchObject({
    enrolmentId: original.enrolmentId,
    enrolledAt: original.enrolledAt,
    ownDueAt: due.at,
  });
  const reviewed = enrolment + '?review=' + renewed.removalReview;
  expect((await admin.call('delete', reviewed)).status).toBe(200);
  expect((await admin.call('delete', reviewed)).status).toBe(200);
});
