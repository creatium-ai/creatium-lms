import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AuditEventsPage,
  Course,
  ErrorBody,
  MyOutline,
  OUTLINE_LAYOUTS,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedInModules } from '@open-lms/db/testing';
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

const change = (courseId: string, body: object) =>
  admin.call('patch', `/courses/${courseId}`, body);
const read = async (courseId: string) =>
  Course.parse((await admin.call('get', `/courses/${courseId}`)).body);

/** A course of two modules, and somebody who takes it. */
async function taken(): Promise<{ courseId: string; learner: Actor }> {
  const { courseId } = await seedInModules(w.db, w.org, [{ title: 'First' }, { title: 'Second' }]);
  const learner = await w.actor();
  await w.db.insert(schema.enrolments).values({
    organisationId: learner.organisationId,
    userId: learner.id,
    courseId,
  });
  return { courseId, learner };
}

const outlineOf = async (who: Actor, path: string) => (await who.call('get', path)).body as object;

it('knows the layouts of the contracts in the database too', () => {
  expect(schema.OUTLINE_LAYOUTS).toEqual(OUTLINE_LAYOUTS);
});

describe('how learners see the lessons of a course', () => {
  it('is a list of modules until somebody chooses, and nothing says so', async () => {
    const { courseId, learner } = await taken();
    expect(await read(courseId)).not.toHaveProperty('outlineLayout');
    const outline = await outlineOf(learner, `/me/courses/${courseId}/outline`);
    expect(outline).not.toHaveProperty('outlineLayout');
  });

  it('is told to the learner and in the preview once it is chosen', async () => {
    const { courseId, learner } = await taken();
    expect((await change(courseId, { outlineLayout: 'one_module' })).status).toBe(200);
    for (const [who, path] of [
      [learner, `/me/courses/${courseId}/outline`],
      [admin, `/courses/${courseId}/preview/outline`],
    ] as const) {
      expect(MyOutline.parse(await outlineOf(who, path)).outlineLayout).toBe('one_module');
    }
    const mine = await learner.call('get', `/me/courses/${courseId}`);
    expect(mine.body.course).not.toHaveProperty('outlineLayout');
  });

  it('is saved with its name in the audit log, and stays when a change does not mention it', async () => {
    const id = await seedCourse(w.db, w.org);
    const res = await change(id, { outlineLayout: 'lessons' });
    expect(Course.parse(res.body).outlineLayout).toBe('lessons');
    await change(id, { title: 'Renamed' });
    expect((await read(id)).outlineLayout).toBe('lessons');
    const log = await admin.call('get', `/audit-events?subjectType=course&subjectId=${id}`);
    const changes = AuditEventsPage.parse(log.body).items.filter(
      ({ action }) => action === 'course.updated',
    );
    expect(changes.map(({ details }) => details)).toContainEqual({ changed: ['outlineLayout'] });
  });

  it('is not saved over what somebody else chose meanwhile', async () => {
    const id = await seedCourse(w.db, w.org);
    await change(id, { outlineLayout: 'lessons' });
    const late = { outlineLayout: 'one_module', was: { outlineLayout: 'modules' } };
    const res = await change(id, late);
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error.code).toBe('conflict');
    expect((await read(id)).outlineLayout).toBe('lessons');
  });

  it('is for whoever may change the course', async () => {
    const id = await seedCourse(w.db, w.org);
    const reader = await w.actor(['manager']);
    const res = await reader.call('patch', `/courses/${id}`, { outlineLayout: 'lessons' });
    expect(res.status).toBe(403);
    expect(await read(id)).not.toHaveProperty('outlineLayout');
  });
});
