import { AuditEventsPage, Course, CourseModules } from '@open-lms/contracts';
import { seedCourse, seedItem, seedModule } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type World } from '../../__tests__/world.js';

let w: World;

beforeAll(async () => {
  w = await openWorld();
});
afterAll(async () => {
  await w.close();
});

const divided = async () => {
  const courseId = await seedCourse(w.db, w.org, {
    title: 'Fire safety',
    kind: null,
    contentUrl: null,
    completionRule: null,
    hasModules: true,
  });
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  await seedItem(w.db, module, 0, { title: 'Find the exits' });
  return courseId;
};

describe('copying a course', () => {
  it('answers a draft that an author can change and publish on its own', async () => {
    const author = await w.actor(['author']);
    const id = await divided();
    const res = await author.call('post', `/courses/${id}/copy`);
    expect(res.status).toBe(201);
    const copy = Course.parse(res.body);
    expect(copy).toMatchObject({
      title: 'Copy of Fire safety',
      published: false,
      moduleCounts: { modules: 1, items: 1 },
    });

    const lessons = await author.call('get', `/courses/${copy.id}/modules`);
    expect(CourseModules.parse(lessons.body)).toMatchObject({
      revision: 0,
      modules: [{ items: [{ title: 'Find the exits', started: false }] }],
    });
    expect((await author.call('post', `/courses/${copy.id}/publish`)).status).toBe(200);
  });

  it('names the course it was made from in the change log', async () => {
    const admin = await w.actor(['admin']);
    const id = await divided();
    const copy = Course.parse((await admin.call('post', `/courses/${id}/copy`)).body);
    const query = `subjectType=course&subjectId=${copy.id}`;
    const { items } = AuditEventsPage.parse(
      (await admin.call('get', `/audit-events?${query}`)).body,
    );
    expect(items).toMatchObject([
      {
        action: 'course.created',
        actor: { id: admin.id },
        details: { copiedFrom: id },
        within: { type: 'course', id, name: 'Fire safety' },
      },
    ]);
  });

  it('answers 404 for a deleted course, and copies it once it is restored', async () => {
    const author = await w.actor(['author']);
    const id = await divided();
    expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
    expect((await author.call('post', `/courses/${id}/copy`)).status).toBe(404);
    expect((await author.call('post', `/deleted-courses/${id}/restore`)).status).toBe(200);
    expect((await author.call('post', `/courses/${id}/copy`)).status).toBe(201);
  });

  it('answers 404 for a course of another organisation, and makes nothing', async () => {
    const outsider = await w.actor(['admin'], w.otherOrg);
    const id = await divided();
    expect((await outsider.call('post', `/courses/${id}/copy`)).status).toBe(404);
    const { body } = await outsider.call('get', '/courses');
    expect(body.items).toEqual([]);
  });
});
