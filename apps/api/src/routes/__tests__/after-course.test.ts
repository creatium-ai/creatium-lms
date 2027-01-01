import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  EnrolmentRuleDryRun,
  EnrolmentRuleSaved,
  AuditEventsPage,
  CourseProgress,
  MyCourse,
  EnrolmentRulesPage,
  ErrorBody,
  RestoredCourse,
  type LaunchResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, stored } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let admin: Actor;
let basics: string;
let next: string;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});

afterAll(async () => {
  await w.close();
});

beforeEach(async () => {
  const onConfirm = { completionRule: 'on_confirm' } as const;
  basics = await seedCourse(w.db, w.org, { title: 'Sales basics', ...onConfirm });
  next = await seedCourse(w.db, w.org, { title: 'Objections', ...onConfirm });
});

const after = (afterCourseId: string) => ({ target: { kind: 'course', afterCourseId } });
const rulesOf = (courseId: string) => `/courses/${courseId}/enrolment-rules`;
const save = (courseId = next, first = basics) =>
  admin.call('post', rulesOf(courseId), after(first));
const dryRun = (courseId = next, first = basics) =>
  admin.call('post', `${rulesOf(courseId)}/dry-run`, after(first));
const enrol = (userId: string, courseId = basics) =>
  admin.call('put', `/courses/${courseId}/enrolments/${userId}`);

async function finish(learner: Actor, courseId = basics) {
  const { body } = await learner.call('post', `/me/courses/${courseId}/launch`);
  const { attempt } = body as LaunchResponse;
  return learner.call('post', `/me/attempts/${attempt.attemptId}/complete`);
}

async function mine(learner: Actor): Promise<string[]> {
  const { body } = await learner.call('get', '/me/courses');
  return (body as { items: { course: { id: string } }[] }).items.map(({ course }) => course.id);
}

describe('a course that comes after another', () => {
  it('is there for the learner as soon as they have finished the first, once', async () => {
    const saved = await save();
    expect(saved.status).toBe(201);
    expect(EnrolmentRuleSaved.parse(saved.body)).toMatchObject({
      created: true,
      target: { kind: 'course', afterCourseId: basics, name: 'Sales basics' },
    });
    const learner = await w.actor();
    await enrol(learner.id);
    expect(await mine(learner)).toEqual([basics]);

    expect((await finish(learner)).status).toBe(200);

    expect((await mine(learner)).sort()).toEqual([basics, next].sort());
    await finish(learner);
    expect(await mine(learner)).toHaveLength(2);
    const lines = w.logLines().filter(({ msg }) => msg === 'next courses given');
    expect(lines).toMatchObject([
      { organisationId: w.org, userId: learner.id, courseId: basics, given: 1 },
    ]);
    expect(JSON.stringify(lines)).not.toMatch(/Sales|Objections/);
  });

  it('counts those who finished before, and gives it to them when it is saved', async () => {
    const [done, has, waiting] = [await w.actor(), await w.actor(), await w.actor()];
    for (const { id } of [done, has, waiting]) {
      await enrol(id);
    }
    await finish(done);
    await finish(has);
    await enrol(has.id, next);

    const counted = await dryRun();
    expect(EnrolmentRuleDryRun.parse(counted.body)).toEqual({
      people: 2,
      alreadyEnrolled: 1,
      wouldEnrol: 1,
    });
    await save();

    expect(await mine(done)).toContain(next);
    expect(await mine(waiting)).not.toContain(next);
    const { body } = await admin.call('get', rulesOf(next));
    expect(EnrolmentRulesPage.parse(body).items).toHaveLength(1);
  });

  it('cannot lead back to the first, and the answer names the courses in order', async () => {
    await save();

    for (const res of [await save(basics, next), await dryRun(basics, next)]) {
      expect(res.status).toBe(409);
      expect(ErrorBody.parse(res.body).error).toMatchObject({
        code: 'course_circle',
        message: 'This would go in a circle: Sales basics, Objections, Sales basics',
        details: [
          { path: basics, message: 'Sales basics' },
          { path: next, message: 'Objections' },
          { path: basics, message: 'Sales basics' },
        ],
      });
    }
  });

  it.each([
    [4, 'Course 1, Course 2, Course 3, Course 4, Course 1'],
    [5, 'Course 1, Course 2, Course 3, and 3 more steps'],
    [8, 'Course 1, Course 2, Course 3, and 6 more steps'],
  ])(
    'describes a circle of %i courses while returning every entry in order',
    async (count, summary) => {
      const courses = await Promise.all(
        Array.from({ length: count }, (_, index) => {
          const title = `Course ${index + 1}`;
          return seedCourse(w.db, w.org, { title }).then((id) => ({ id, title }));
        }),
      );
      await w.db.insert(schema.enrolmentRules).values(
        courses.slice(1).map(({ id }, index) => ({
          organisationId: w.org,
          courseId: id,
          afterCourseId: courses[index].id,
          kind: 'course' as const,
        })),
      );
      const first = courses[0];
      const last = courses[courses.length - 1];
      for (const run of [save, dryRun]) {
        const res = await run(first.id, last.id);
        expect(res.status).toBe(409);
        expect(ErrorBody.parse(res.body).error).toMatchObject({
          code: 'course_circle',
          message: `This would go in a circle: ${summary}`,
          details: [...courses, first].map(({ id, title }) => ({ path: id, message: title })),
        });
      }
    },
  );

  it('needs a first course of this LMS', async () => {
    const theirs = await seedCourse(w.db, w.otherOrg);
    for (const res of [await save(next, theirs), await dryRun(next, theirs)]) {
      expect(res.status).toBe(404);
      expect(ErrorBody.parse(res.body).error.message).toBe(
        'There is no such course to finish first',
      );
    }
  });

  it('is not given any more after the first one was deleted, also when that is back', async () => {
    await save();
    expect((await admin.call('delete', `/courses/${basics}`)).status).toBe(200);
    expect((await admin.call('get', rulesOf(next))).body).toMatchObject({ items: [] });

    const back = await admin.call('post', `/deleted-courses/${basics}/restore`);
    expect(RestoredCourse.parse(back.body).lost).toEqual({ enrolmentRules: 1, learningPaths: 0 });
    expect((await admin.call('get', rulesOf(next))).body).toMatchObject({ items: [] });
    const log = await admin.call('get', `/audit-events?subjectType=course&subjectId=${next}`);
    expect(AuditEventsPage.parse(log.body).items.map(({ action }) => action)).toEqual([
      'enrolment_rule.deleted',
      'enrolment_rule.created',
    ]);
  });

  it('is given when the first one is marked as completed by hand, and goes with the mark', async () => {
    await save();
    const learner = await w.actor();
    await enrol(learner.id);
    const mark = `/courses/${basics}/enrolments/${learner.id}/completion`;

    const marked = await admin.call('put', mark, { day: '2026-03-02', reason: 'Was in the class' });
    expect(marked.status).toBe(200);
    expect(await mine(learner)).toContain(next);
    const msg = 'course marked as completed by hand';
    const line = w.logLines().find((one) => one.msg === msg && one.courseId === basics);
    expect(line).toMatchObject({ personId: learner.id, nextCoursesGiven: 1 });

    expect((await admin.call('delete', mark, {})).status).toBe(200);
    expect(await mine(learner)).toEqual([basics]);
  });

  it('keeps independent access to the next course when a mark is undone after re-enrolment', async () => {
    const direct = await w.actor();
    const dependent = await w.actor();
    const downstream = async (person: Actor) =>
      (await stored.enrolmentsOf(w.db, person.id)).find((row) => row.courseId === next)!;
    const was = { day: '2026-03-02', reason: 'Was in the class' };
    expect((await save()).status).toBe(201);
    await enrol(direct.id, next);

    for (const person of [direct, dependent]) {
      const at = `/courses/${basics}/enrolments/${person.id}`;
      const mark = `${at}/completion`;
      await enrol(person.id);
      expect((await admin.call('put', mark, was)).status).toBe(200);
      expect((await finish(person, next)).status).toBe(200);
      const before = await downstream(person);
      expect(before.completedAt).toBeInstanceOf(Date);
      expect((await admin.call('delete', at)).status).toBe(200);
      expect((await admin.call('delete', mark, { was })).status).toBe(404);
      expect(await mine(person)).toEqual([next]);

      await enrol(person.id);
      expect((await admin.call('delete', mark, { was })).status).toBe(200);
      expect((await admin.call('delete', at)).status).toBe(200);
      const after = await downstream(person);
      expect(after.id).toBe(before.id);
      expect(after.completedAt).toEqual(before.completedAt);
      expect(after.removedAt === null).toBe(person === direct);
      const audit = await admin.call(
        'get',
        `/audit-events?subjectType=person&subjectId=${person.id}`,
      );
      const undo = AuditEventsPage.parse(audit.body).items.filter(
        (e) => e.action === 'enrolment.mark_removed',
      );
      expect(undo).toMatchObject([{ details: { courseId: basics } }]);
    }

    expect(await mine(dependent)).toEqual([]);
    expect(await mine(direct)).toEqual([next]);
    const own = await direct.call('get', `/me/courses/${next}`);
    const course = MyCourse.parse(own.body);
    expect(course.state).toBe('completed');
    const report = await admin.call('get', `/progress/courses/${next}/learners`);
    const active = CourseProgress.parse(report.body).items.filter((row) => row.removedAt === null);
    expect(active).toMatchObject([
      { userId: direct.id, byHand: true, completedAt: course.completedAt },
    ]);
  });

  it('is not for a learning path', async () => {
    const path = await admin.call('post', '/learning-paths', { title: 'New starters' });
    const { id } = path.body as { id: string };
    const res = await admin.call('post', `/learning-paths/${id}/assignments`, {
      ...after(basics),
      due: { kind: 'none' },
    });
    expect(res.status).toBe(400);
  });

  it('is not seen by a learner before it is published', async () => {
    const draft = await seedCourse(w.db, w.org, { published: false });
    await save(draft);
    const learner = await w.actor();
    await enrol(learner.id);
    await finish(learner);
    expect(await mine(learner)).not.toContain(draft);

    expect((await admin.call('post', `/courses/${draft}/publish`)).status).toBe(200);
    expect(await mine(learner)).toContain(draft);
  });

  it('keeps the completion when the next course cannot be given', async () => {
    await save();
    const learner = await w.actor();
    await enrol(learner.id);
    await w.db.execute(`create function broken() returns trigger language plpgsql as
      $$ begin raise exception 'broken'; end $$`);
    await w.db.execute(`create trigger broken before insert on enrolments
      for each row when (not new.by_hand) execute function broken()`);
    try {
      const res = await finish(learner);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ completedAt: expect.any(String) as string });
    } finally {
      await w.db.execute('drop trigger broken on enrolments');
    }
    const line = w
      .logLines()
      .find(({ msg }) => msg === 'next courses not given, the next look tries again');
    expect(line).toMatchObject({ organisationId: w.org, userId: learner.id, courseId: basics });
    expect(await w.db.$count(schema.enrolments)).toBeGreaterThan(0);
  });
});
