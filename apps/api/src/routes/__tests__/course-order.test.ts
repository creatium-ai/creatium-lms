import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditEventsPage, Course, ErrorBody, FoundLessons, MyOutline } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedInModules, type InModules } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const LOGGED = 'course lesson order changed';

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
});

afterAll(async () => {
  await w.close();
});

const linesAbout = (courseId: string) =>
  w.logLines().filter((line) => line.msg === LOGGED && line.courseId === courseId);

const changesOf = async (courseId: string) => {
  const page = await admin.call('get', `/audit-events?subjectType=course&subjectId=${courseId}`);
  return AuditEventsPage.parse(page.body)
    .items.filter((event) => event.action === 'course.updated')
    .map((event) => event.details);
};

const read = async (courseId: string) =>
  Course.parse((await admin.call('get', `/courses/${courseId}`)).body);

describe('whether the lessons of a course open in order', () => {
  it('is off for a course made without saying so, and nothing is logged', async () => {
    const res = await admin.call('post', '/courses', { title: 'Plain' });
    expect(Course.parse(res.body).inOrder).toBe(false);
    expect(linesAbout(res.body.id)).toEqual([]);
  });

  it('can be asked for when the course is made', async () => {
    const res = await admin.call('post', '/courses', { title: 'Steps', inOrder: true });
    expect(res.status).toBe(201);
    expect((await read(res.body.id)).inOrder).toBe(true);
    expect(linesAbout(res.body.id)).toMatchObject([{ inOrder: true }]);
  });

  it('is changed on its own, with the change named in the audit log and the log', async () => {
    const id = await seedCourse(w.db, w.org);

    const res = await admin.call('patch', `/courses/${id}`, { inOrder: true });

    expect(Course.parse(res.body).inOrder).toBe(true);
    expect((await read(id)).inOrder).toBe(true);
    expect(await changesOf(id)).toEqual([{ changed: ['inOrder'] }]);
    expect(linesAbout(id)).toMatchObject([{ inOrder: true }]);
  });

  it('stays as it is when a change does not mention it', async () => {
    const id = await seedCourse(w.db, w.org);
    await admin.call('patch', `/courses/${id}`, { inOrder: true });
    await admin.call('patch', `/courses/${id}`, { title: 'Renamed' });
    expect((await read(id)).inOrder).toBe(true);
    expect(linesAbout(id)).toHaveLength(1);
  });

  it('is for whoever may change the course', async () => {
    const id = await seedCourse(w.db, w.org);
    const reader = await w.actor(['manager']);
    expect((await reader.call('patch', `/courses/${id}`, { inOrder: true })).status).toBe(403);
    expect((await read(id)).inOrder).toBe(false);
  });
});

async function learning(inOrder: boolean): Promise<{ learner: Actor; course: InModules }> {
  const course = await seedInModules(w.db, w.org, [{ title: 'First' }, { title: 'Second' }]);
  const learner = await w.actor();
  await w.db.insert(schema.enrolments).values({
    organisationId: learner.organisationId,
    userId: learner.id,
    courseId: course.courseId,
  });
  if (inOrder) {
    await admin.call('patch', `/courses/${course.courseId}`, { inOrder });
  }
  return { learner, course };
}

const lessonsOf = async ({ learner, course }: Awaited<ReturnType<typeof learning>>) => {
  const res = await learner.call('get', `/me/courses/${course.courseId}/outline`);
  return MyOutline.parse(res.body).modules.flatMap((module) => module.items);
};

const launchSecond = ({ learner, course }: Awaited<ReturnType<typeof learning>>) =>
  learner.call('post', `/me/courses/${course.courseId}/items/${course.items[1]}/launch`);

describe('a learner of a course whose lessons open in order', () => {
  it('is told which lesson a later one opens after', async () => {
    const l = await learning(true);
    const [first, second] = await lessonsOf(l);
    expect(first.opensAfter).toBeUndefined();
    expect(second.opensAfter).toEqual({ id: l.course.items[0], title: 'First' });
  });

  it('cannot open it before its turn, also by asking for it directly', async () => {
    const l = await learning(true);
    const res = await launchSecond(l);
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error.code).toBe('opens_after');
  });

  // The search shows words of a locked lesson; what it points at must still answer as locked.
  it('can find a locked lesson by its words, and is refused it as at its address', async () => {
    const l = await learning(true);
    const res = await l.learner.call('get', '/me/lesson-search?q=second');
    const [found] = FoundLessons.parse(res.body).items;
    expect(found).toMatchObject({ courseId: l.course.courseId, itemId: l.course.items[1] });
    const launch = `/me/courses/${found.courseId}/items/${found.itemId}/launch`;
    const refused = await l.learner.call('post', launch);
    expect(ErrorBody.parse(refused.body).error.code).toBe('opens_after');
  });

  it('notices nothing where the switch is off', async () => {
    const l = await learning(false);
    const lessons = await lessonsOf(l);
    expect(lessons.map((lesson) => 'opensAfter' in lesson)).toEqual([false, false]);
    expect((await launchSecond(l)).status).toBe(200);
  });
});
