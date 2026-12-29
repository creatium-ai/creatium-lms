import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AttemptProgress, ErrorBody, LaunchResponse, MyCourseList } from '@open-lms/contracts';
import { removeEnrolment, schema, setPublished, updateCourse } from '@open-lms/db';
import {
  ageAttempt,
  deactivate,
  seedCourse,
  seedEnrolment,
  stored,
  VIDEO_CONTENT,
  unnamed,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;

beforeAll(async () => {
  w = await openWorld();
});

afterAll(async () => {
  await w.close();
});

const codeOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error.code;

interface Enrolled {
  learner: Actor;
  courseId: string;
  enrolmentId: string;
}

async function enrolled(course = {}, organisationId = w.org): Promise<Enrolled> {
  const learner = await w.actor([], organisationId);
  const courseId = await seedCourse(w.db, organisationId, course);
  const [{ id }] = await w.db
    .insert(schema.enrolments)
    .values({ organisationId, userId: learner.id, courseId })
    .returning();
  return { learner, courseId, enrolmentId: id };
}

const launch = (e: Enrolled, as: Actor = e.learner) =>
  as.call('post', `/me/courses/${e.courseId}/launch`);

async function sitting(course = {}, organisationId = w.org) {
  const e = await enrolled(course, organisationId);
  const res = await launch(e);
  const launched = LaunchResponse.parse(res.body);
  return { ...e, attemptId: launched.attempt.attemptId, launchId: launched.launchId };
}

type Sitting = Awaited<ReturnType<typeof sitting>>;

describe('GET /me/courses', () => {
  it('lists my courses with my progress, and nobody else’s', async () => {
    const mine = await sitting({ title: 'Mine', completionRule: 'on_open' });
    await seedEnrolment(w.db, w.org);

    const res = await mine.learner.call('get', '/me/courses');

    expect(res.status).toBe(200);
    const page = MyCourseList.parse(res.body);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      enrolmentId: mine.enrolmentId,
      available: true,
      course: { id: mine.courseId, title: 'Mine', kind: 'link' },
      attempt: { attemptId: mine.attemptId, progress: 1 },
    });
    expect(page.items[0].completedAt).not.toBeNull();
  });

  it('pages with the cursor it hands out, the late course first', async () => {
    const learner = await w.actor();
    const courseIds: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const courseId = await seedCourse(w.db, w.org);
      courseIds.push(courseId);
      await w.db.insert(schema.enrolments).values({
        organisationId: w.org,
        userId: learner.id,
        courseId,
        createdAt: new Date(2026, 0, 1 + i),
        dueAt: i === 0 ? new Date(2026, 0, 20) : null,
      });
    }
    const [late, older, newer] = courseIds;
    const first = await learner.call('get', '/me/courses?limit=2');
    const second = await learner.call('get', `/me/courses?limit=2&cursor=${first.body.nextCursor}`);
    const { asOf, ...oldKey } = JSON.parse(
      Buffer.from(first.body.nextCursor, 'base64url').toString(),
    );
    expect(asOf).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
    const oldCursor = Buffer.from(JSON.stringify(oldKey)).toString('base64url');
    const fromOld = await learner.call('get', `/me/courses?limit=2&cursor=${oldCursor}`);
    expect(fromOld.status).toBe(200);
    expect(fromOld.body.items).toEqual(second.body.items);
    const listed = [
      ...MyCourseList.parse(first.body).items,
      ...MyCourseList.parse(second.body).items,
    ];
    expect(first.body.items).toHaveLength(2);
    expect(listed.map((item) => item.course.id)).toEqual([late, newer, older]);
    expect(second.body.nextCursor).toBeNull();
  });

  it('cannot be made to list someone else with a cursor', async () => {
    const other = await sitting();
    const learner = await w.actor();
    const forged = Buffer.from(
      JSON.stringify({ at: '2999-01-01T00:00:00.000000Z', id: other.enrolmentId }),
    ).toString('base64url');
    const res = await learner.call('get', `/me/courses?cursor=${forged}`);
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });

  it.each([
    ['an enrolment date that does not exist', { at: '2026-02-30T00:00:00.000000Z' }],
    ['an enrolment time that is not one', { at: 'yesterday' }],
    ['a sort clock date that does not exist', { asOf: '2026-02-30T00:00:00.000000Z' }],
    ['a sort clock time that is not one', { asOf: 'yesterday' }],
  ])('answers 400 for a cursor holding %s', async (_, invalid) => {
    const learner = await w.actor();
    const cursor = Buffer.from(
      JSON.stringify({
        at: '2026-01-01T00:00:00.000000Z',
        id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01',
        ...invalid,
      }),
    ).toString('base64url');
    const res = await learner.call('get', `/me/courses?cursor=${cursor}`);
    expect(res.status).toBe(400);
  });
});

describe('POST /me/courses/:courseId/launch', () => {
  it('starts my attempt and says what to open', async () => {
    const e = await enrolled(VIDEO_CONTENT);
    const res = await launch(e);

    expect(res.status).toBe(200);
    expect(LaunchResponse.parse(res.body)).toMatchObject({
      attempt: { progress: 0, timeSpentSeconds: 0, completedAt: null },
      course: { id: e.courseId },
      content: { kind: 'video', url: 'https://example.test/video.mp4', durationSeconds: 600 },
      resumePositionSeconds: 0,
      reportEverySeconds: 30,
      supportsReportSequence: true,
    });
  });

  it('again answers the same attempt', async () => {
    const e = await enrolled();
    const first = await launch(e);
    const second = await launch(e);
    expect(second.body.attempt.attemptId).toBe(first.body.attempt.attemptId);
    expect(await stored.attemptsOf(w.db, e.enrolmentId)).toHaveLength(1);
  });

  it('completes a link whose rule is to complete when opened', async () => {
    const e = await enrolled({ completionRule: 'on_open' });
    const res = await launch(e);
    expect(res.body.attempt).toMatchObject({ progress: 1 });
    expect(res.body.attempt.completedAt).not.toBeNull();
  });

  it.each([
    [
      'is not enrolled',
      403,
      'not_enrolled',
      async (e: Enrolled) => ({ ...e, as: await w.actor() }),
    ],
    [
      'had the enrolment removed',
      403,
      'not_enrolled',
      async (e: Enrolled) => {
        await removeEnrolment(w.db, {
          organisationId: w.org,
          courseId: e.courseId,
          userId: e.learner.id,
        });
        return { ...e, as: e.learner };
      },
    ],
  ])('refuses a person who %s, and writes no attempt', async (_, status, code, arrange) => {
    const e = await enrolled();
    const { as } = await arrange(e);
    const res = await launch(e, as);
    expect(res.status).toBe(status);
    expect(codeOf(res)).toBe(code);
    expect(await stored.attemptsOf(w.db, e.enrolmentId)).toEqual([]);
  });

  it('refuses a course that is not published, and writes no attempt', async () => {
    const e = await enrolled({ published: false });
    const res = await launch(e);
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe('course_not_published');
    expect(await stored.attemptsOf(w.db, e.enrolmentId)).toEqual([]);
  });

  it('refuses a deactivated person, and writes no attempt', async () => {
    const e = await enrolled();
    await deactivate(w.db, e.learner.id);
    const res = await launch(e);
    expect(res.status).toBe(403);
    expect(codeOf(res)).toBe('deactivated');
    expect(await stored.attemptsOf(w.db, e.enrolmentId)).toEqual([]);
  });

  it('answers 404 for a course of another organisation', async () => {
    const theirs = await enrolled({}, w.otherOrg);
    const res = await launch(theirs, await w.actor());
    expect(res.status).toBe(404);
    expect(await stored.attemptsOf(w.db, theirs.enrolmentId)).toEqual([]);
  });
});

describe('POST /me/attempts/:attemptId/progress', () => {
  const report = (s: Sitting, as: Actor, watchedSeconds: number, positionSeconds = 0) =>
    as.call('post', `/me/attempts/${s.attemptId}/progress`, {
      launchId: s.launchId,
      watchedSeconds,
      positionSeconds,
    });

  it('records play time, bounded by the time that passed, and where the video was left', async () => {
    const s = await sitting(VIDEO_CONTENT);
    await ageAttempt(w.db, s.attemptId, 30);

    const res = await report(s, s.learner, 30, 42);

    expect(res.status).toBe(200);
    expect(AttemptProgress.parse(res.body)).toMatchObject({ timeSpentSeconds: 30, progress: 0.05 });
    const again = await launch(s);
    expect(again.body.resumePositionSeconds).toBe(42);
  });

  it('resumes at the latest seek when a pause arrives late with the same play time', async () => {
    const s = await sitting(VIDEO_CONTENT);
    await ageAttempt(w.db, s.attemptId, 60);
    for (const [reportSequence, positionSeconds] of [
      [2, 20],
      [1, 300],
    ]) {
      const res = await s.learner.call('post', `/me/attempts/${s.attemptId}/progress`, {
        launchId: s.launchId,
        watchedSeconds: 60,
        positionSeconds,
        reportSequence,
      });
      expect(res.status).toBe(200);
    }
    const again = LaunchResponse.parse((await launch(s)).body);
    expect(again.resumePositionSeconds).toBe(20);
    expect(again.attempt.timeSpentSeconds).toBe(60);
  });

  it('does not credit a video claimed all at once', async () => {
    const s = await sitting(VIDEO_CONTENT);
    const res = await report(s, s.learner, 600, 600);
    expect(res.body.timeSpentSeconds).toBeLessThan(5);
    expect(res.body.completedAt).toBeNull();
  });

  describe('with the parts of the video that were seen', () => {
    const SHORT = { ...VIDEO_CONTENT, durationSeconds: 60, completionPercent: 50 };
    const saw = async (s: Sitting, watchedSeconds: number, seen: number[][]) => {
      await ageAttempt(w.db, s.attemptId, 60);
      const { launchId } = s;
      const body = { launchId, watchedSeconds, positionSeconds: 0, seen };
      return s.learner.call('post', `/me/attempts/${s.attemptId}/progress`, body);
    };

    it('does not count the same part again, and completes with new ones', async () => {
      const s = await sitting(SHORT);
      const again = await saw(s, 45, [[0, 15]]);
      expect(again.body).toMatchObject({
        timeSpentSeconds: 45,
        progress: 0.25,
        completedAt: null,
      });
      const more = await saw(s, 60, [
        [0, 15],
        [40, 55],
      ]);
      expect(more.body).toMatchObject({ progress: 0.5, completedAt: expect.any(String) });
    });

    it('goes on from the parts of an earlier launch', async () => {
      const s = await sitting(SHORT);
      await saw(s, 14, [[0, 14]]);
      const { launchId } = LaunchResponse.parse((await launch(s)).body);
      const res = await saw({ ...s, launchId }, 28, [[14.3, 28]]);
      expect(res.body.progress).toBeCloseTo(28 / 60);
    });

    it('drops what lies outside the video, and refuses no report for having too many', async () => {
      const s = await sitting({ ...VIDEO_CONTENT, durationSeconds: 6000 });
      const many = Array.from({ length: 150 }, (_, at) => [at * 10, at * 10 + 2]);
      const res = await saw(s, 60, [[-50, -1], [7000, 8000], ...many]);
      expect(res.status).toBe(200);
      expect(res.body.progress).toBeCloseTo(0.01);
      const [{ state }] = await stored.attemptsOf(w.db, s.enrolmentId);
      expect((state as { seen: unknown[] }).seen).toHaveLength(100);
    });
  });

  it('completes the course at its watched share, on the enrolment too', async () => {
    const s = await sitting({ ...VIDEO_CONTENT, durationSeconds: 60, completionPercent: 50 });
    await ageAttempt(w.db, s.attemptId, 30);

    const res = await report(s, s.learner, 30);

    expect(res.body.completedAt).not.toBeNull();
    const enrolment = await stored.enrolment(w.db, s.enrolmentId);
    expect(enrolment.completedAt?.toISOString()).toBe(res.body.completedAt);
  });

  it('changes nothing once the attempt is finished', async () => {
    const s = await sitting({ ...VIDEO_CONTENT, durationSeconds: 60, completionPercent: 50 });
    await ageAttempt(w.db, s.attemptId, 30);
    const done = await report(s, s.learner, 30, 30);
    await ageAttempt(w.db, s.attemptId, 30);

    const res = await report(s, s.learner, 60, 5);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ timeSpentSeconds: 30, completedAt: done.body.completedAt });
    expect((await launch(s)).body.resumePositionSeconds).toBe(30);
  });

  it('answers 404 for someone else’s attempt, and records nothing', async () => {
    const s = await sitting(VIDEO_CONTENT);
    await ageAttempt(w.db, s.attemptId, 30);
    const res = await report(s, await w.actor(), 30);
    expect(res.status).toBe(404);
    expect((await stored.attempt(w.db, s.attemptId)).timeSpentSeconds).toBe(0);
  });

  it('answers 404 for an attempt of another organisation, and records nothing', async () => {
    const theirs = await sitting(VIDEO_CONTENT, w.otherOrg);
    await ageAttempt(w.db, theirs.attemptId, 30);
    const res = await report(theirs, await w.actor(), 30);
    expect(res.status).toBe(404);
    expect((await stored.attempt(w.db, theirs.attemptId)).timeSpentSeconds).toBe(0);
  });

  it('is refused once the course is unpublished', async () => {
    const s = await sitting(VIDEO_CONTENT);
    await ageAttempt(w.db, s.attemptId, 30);
    await setPublished(w.db, unnamed(w.org), s.courseId, false);
    const res = await report(s, s.learner, 30);
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe('course_not_published');
    expect((await stored.attempt(w.db, s.attemptId)).timeSpentSeconds).toBe(0);
  });

  it('is refused for a deactivated person, and stores nothing', async () => {
    const s = await sitting(VIDEO_CONTENT);
    await ageAttempt(w.db, s.attemptId, 30);
    await deactivate(w.db, s.learner.id);
    const res = await report(s, s.learner, 30);
    expect(res.status).toBe(403);
    expect(codeOf(res)).toBe('deactivated');
    expect((await stored.attempt(w.db, s.attemptId)).timeSpentSeconds).toBe(0);
  });

  it('is refused for a link', async () => {
    const s = await sitting();
    const res = await report(s, s.learner, 30);
    expect(res.status).toBe(409);
    expect(codeOf(res)).toBe('conflict');
  });

  it('answers 409 to the player of an earlier launch, and the place stays where it was', async () => {
    const old = await sitting({ ...VIDEO_CONTENT, durationSeconds: 6000 });
    await ageAttempt(w.db, old.attemptId, 90);
    await report(old, old.learner, 500, 500);
    const relaunched = LaunchResponse.parse((await launch(old)).body);

    const late = await report(old, old.learner, 20, 20);

    expect(late.status).toBe(409);
    expect(codeOf(late)).toBe('launch_superseded');
    expect(relaunched.launchId).not.toBe(old.launchId);
    expect((await launch(old)).body.resumePositionSeconds).toBe(500);
  });

  it('gives back a place no later than the end, after the author shortens the video', async () => {
    const s = await sitting({ ...VIDEO_CONTENT, durationSeconds: 600 });
    await ageAttempt(w.db, s.attemptId, 60);
    await report(s, s.learner, 60, 500);
    await updateCourse(w.db, unnamed(w.org), s.courseId, {
      content: { ...VIDEO_CONTENT, completionRule: 'watched_share', durationSeconds: 120 },
    });

    const res = await launch(s);

    expect(LaunchResponse.parse(res.body).resumePositionSeconds).toBe(120);
  });

  it.each([
    ['no launch id', { launchId: undefined, watchedSeconds: 1, positionSeconds: 0 }],
    ['a launch id that is not one', { launchId: 'x', watchedSeconds: 1, positionSeconds: 0 }],
    ['negative play time', { watchedSeconds: -1, positionSeconds: 0 }],
    ['a made-up length', { watchedSeconds: 1, positionSeconds: 0, durationSeconds: 1 }],
    ['a progress share of its own', { watchedSeconds: 1, positionSeconds: 0, progress: 1 }],
    ['a completion time of its own', { watchedSeconds: 1, positionSeconds: 0, completedAt: 'now' }],
  ])('answers 400 for %s', async (_, body) => {
    const s = await sitting(VIDEO_CONTENT);
    const sent = { launchId: s.launchId, ...body };
    const res = await s.learner.call('post', `/me/attempts/${s.attemptId}/progress`, sent);
    expect(res.status).toBe(400);
  });
});

describe('POST /me/attempts/:attemptId/complete', () => {
  const complete = (attemptId: string, as: Actor) =>
    as.call('post', `/me/attempts/${attemptId}/complete`);

  it('completes a link that needs my confirmation, on the enrolment too', async () => {
    const s = await sitting();
    const res = await complete(s.attemptId, s.learner);

    expect(res.status).toBe(200);
    expect(AttemptProgress.parse(res.body)).toMatchObject({ progress: 1 });
    const enrolment = await stored.enrolment(w.db, s.enrolmentId);
    expect(enrolment.completedAt?.toISOString()).toBe(res.body.completedAt);
  });

  it('twice keeps the first completion time, and launching again keeps it too', async () => {
    const s = await sitting();
    const first = await complete(s.attemptId, s.learner);
    const second = await complete(s.attemptId, s.learner);
    const relaunch = await launch(s);
    expect(second.body.completedAt).toBe(first.body.completedAt);
    expect(relaunch.body.attempt.completedAt).toBe(first.body.completedAt);
  });

  it('is refused for a deactivated person, who stays not completed', async () => {
    const s = await sitting();
    await deactivate(w.db, s.learner.id);
    const res = await complete(s.attemptId, s.learner);
    expect(res.status).toBe(403);
    expect(codeOf(res)).toBe('deactivated');
    expect((await stored.attempt(w.db, s.attemptId)).completedAt).toBeNull();
  });

  it('is refused for a video, which stays not completed', async () => {
    const s = await sitting(VIDEO_CONTENT);
    const res = await complete(s.attemptId, s.learner);
    expect(res.status).toBe(409);
    expect((await stored.attempt(w.db, s.attemptId)).completedAt).toBeNull();
  });

  it('answers 404 for someone else’s attempt, which stays not completed', async () => {
    const s = await sitting();
    const res = await complete(s.attemptId, await w.actor());
    expect(res.status).toBe(404);
    expect((await stored.attempt(w.db, s.attemptId)).completedAt).toBeNull();
  });

  it('answers 404 for an attempt of another organisation, which stays not completed', async () => {
    const theirs = await sitting({}, w.otherOrg);
    const res = await complete(theirs.attemptId, await w.actor());
    expect(res.status).toBe(404);
    expect((await stored.attempt(w.db, theirs.attemptId)).completedAt).toBeNull();
  });
});

describe('what the app logs', () => {
  it('names routes and people by id, never an email, a token, a course address or SQL', async () => {
    const s = await sitting({ ...VIDEO_CONTENT, contentUrl: 'https://media.example.test/v.mp4' });
    const body = { launchId: s.launchId, positionSeconds: 5, watchedSeconds: 5 };
    const progress = `/me/attempts/${s.attemptId}/progress`;
    await s.learner.call('post', progress, body);
    await (await w.actor()).call('post', progress, body);
    await s.learner.call('post', '/me/attempts/not-an-id/progress', { positionSeconds: 'x' });

    const lines = w.logLines();
    const text = JSON.stringify(lines).toLowerCase();

    expect(lines.length).toBeGreaterThan(3);
    expect(lines).toContainEqual(
      expect.objectContaining({ route: '/me/attempts/:attemptId/progress', userId: s.learner.id }),
    );
    for (const forbidden of ['@', 'bearer', 'eyj', 'media.example.test', 'select ', 'update ']) {
      expect(text).not.toContain(forbidden);
    }
  });
});
