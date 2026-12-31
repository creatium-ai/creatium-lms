import {
  AttemptProgress,
  Enrolment,
  ErrorBody,
  ItemLaunchResponse,
  LaunchResponse,
  MyCourse,
  MyCourseList,
  MyOutline,
  RestoredCourse,
} from '@open-lms/contracts';
import { seedCourse, seedItem, seedModule, stored } from '@open-lms/db/testing';
import { expect, it } from 'vitest';
import { openRealWorld, POSTGRES_URL } from '../../__tests__/at-once.js';
import type { Actor } from '../../__tests__/world.js';

async function courseList(learner: Actor) {
  const answer = await learner.call('get', '/me/courses');
  expect(answer.status).toBe(200);
  return MyCourseList.parse(answer.body).items;
}

async function expectHidden(
  learner: Actor,
  courseId: string,
  launch: string,
  [status, code]: [number, string],
): Promise<void> {
  const path = '/me/courses/' + courseId;
  for (const answer of [
    await learner.call('get', path),
    await learner.call('get', path + '/outline'),
    await learner.call('post', launch),
  ]) {
    expect(answer.status).toBe(status);
    expect(ErrorBody.parse(answer.body).error.code).toBe(code);
  }
  expect((await courseList(learner)).map(({ course }) => course.id)).not.toContain(courseId);
}

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => expect(POSTGRES_URL).toBeTruthy());

it.skipIf(!POSTGRES_URL)(
  'unpublishes an enrolled course instead of deleting it, and retains lesson progress',
  async () => {
    const world = await openRealWorld('learner_draft_progress');
    try {
      const admin = await world.actor(['admin']);
      const learner = await world.actor();
      const courseId = await seedCourse(world.db, world.org, {
        kind: null,
        contentUrl: null,
        completionRule: null,
        hasModules: true,
      });
      const module = await seedModule(world.db, { organisationId: world.org, courseId });
      const first = await seedItem(world.db, module, 0, { title: 'First lesson' });
      const second = await seedItem(world.db, module, 1, { title: 'Second lesson' });
      const edit = '/courses/' + courseId;
      const read = '/me/courses/' + courseId;
      const enrol = await admin.call('put', edit + '/enrolments/' + learner.id);
      expect(enrol.status).toBe(200);
      const { id: enrolmentId } = Enrolment.parse(enrol.body);

      const opened = await learner.call('post', read + '/items/' + first + '/launch');
      expect(opened.status).toBe(200);
      const {
        attempt: { attemptId },
      } = ItemLaunchResponse.parse(opened.body);
      const complete = await learner.call('post', '/me/attempts/' + attemptId + '/complete');
      expect(complete.status).toBe(200);
      expect(AttemptProgress.parse(complete.body)).toMatchObject({ attemptId, progress: 1 });
      const earlier = await stored.attempt(world.db, attemptId);
      expect(earlier?.completedAt).toBeInstanceOf(Date);

      const refused = await admin.call('delete', edit);
      expect(refused.status).toBe(409);
      expect(ErrorBody.parse(refused.body).error).toMatchObject({
        code: 'conflict',
        message: 'People are enrolled in this course. Unpublish it instead.',
      });
      expect(await stored.course(world.db, courseId)).toMatchObject({
        published: true,
        deletedAt: null,
      });
      const half = { itemCounts: { total: 2, completed: 1 }, state: 'in_progress', enrolmentId };
      expect(await courseList(learner)).toEqual([expect.objectContaining(half)]);

      const launchSecond = read + '/items/' + second + '/launch';
      expect((await admin.call('post', edit + '/unpublish')).status).toBe(200);
      await expectHidden(learner, courseId, launchSecond, [409, 'course_not_published']);
      expect(await stored.attempt(world.db, attemptId)).toEqual(earlier);

      expect((await admin.call('post', edit + '/publish')).status).toBe(200);
      const outline = await learner.call('get', read + '/outline');
      expect(outline.status).toBe(200);
      expect(MyOutline.parse(outline.body)).toMatchObject({
        itemCounts: half.itemCounts,
        modules: [
          {
            items: [
              { id: first, state: 'completed' },
              { id: second, state: 'not_started' },
            ],
          },
        ],
      });
      expect(await courseList(learner)).toEqual([
        expect.objectContaining({ ...half, available: true }),
      ]);
      expect(await stored.attempt(world.db, attemptId)).toEqual(earlier);
      expect((await learner.call('post', launchSecond)).status).toBe(200);
    } finally {
      await world.close();
    }
  },
);

it.skipIf(!POSTGRES_URL)(
  'keeps an enrolment made after a restore hidden until the draft is published',
  async () => {
    const world = await openRealWorld('learner_draft_restore');
    try {
      const admin = await world.actor(['admin']);
      const learner = await world.actor();
      const courseId = await seedCourse(world.db, world.org);
      const edit = '/courses/' + courseId;
      const read = '/me/courses/' + courseId;
      const launch = read + '/launch';

      expect((await admin.call('delete', edit)).status).toBe(200);
      await expectHidden(learner, courseId, launch, [404, 'not_found']);
      expect(await stored.enrolmentsOf(world.db, learner.id)).toEqual([]);

      const restored = await admin.call('post', '/deleted-courses/' + courseId + '/restore');
      expect(restored.status).toBe(200);
      expect(RestoredCourse.parse(restored.body).course).toMatchObject({
        id: courseId,
        published: false,
      });
      const enrol = await admin.call('put', edit + '/enrolments/' + learner.id);
      expect(enrol.status).toBe(200);
      const { id: enrolmentId } = Enrolment.parse(enrol.body);
      await expectHidden(learner, courseId, launch, [409, 'course_not_published']);
      expect(await stored.attemptsOf(world.db, enrolmentId)).toEqual([]);

      expect((await admin.call('post', edit + '/publish')).status).toBe(200);
      const detail = await learner.call('get', read);
      expect(detail.status).toBe(200);
      const available = {
        enrolmentId,
        available: true,
        state: 'not_started',
        course: { id: courseId },
      };
      expect(MyCourse.parse(detail.body)).toMatchObject(available);
      expect(await courseList(learner)).toMatchObject([available]);
      const opened = await learner.call('post', launch);
      expect(opened.status).toBe(200);
      const { attempt } = LaunchResponse.parse(opened.body);
      expect(await stored.attemptsOf(world.db, enrolmentId)).toMatchObject([
        { id: attempt.attemptId },
      ]);
    } finally {
      await world.close();
    }
  },
);
