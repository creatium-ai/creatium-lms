import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Course, CourseModules, ErrorBody } from '@open-lms/contracts';
import { seedCourse } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const LINK = { kind: 'link', url: 'https://example.test/page', completionRule: 'on_confirm' };

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});

afterAll(async () => {
  await w.close();
});

const errorOf = (res: { status: number; body: unknown }) => {
  const { code, details } = ErrorBody.parse(res.body).error;
  return { status: res.status, code, paths: details?.map(({ path }) => path) };
};
const lesson = (title: string) => ({ title, content: LINK });
const save = (id: string, revision: number, title: string, more: object = {}) =>
  author.call('put', `/courses/${id}/modules`, {
    revision,
    modules: [{ title: 'One', items: [lesson(title)] }],
    ...more,
  });
const publish = (id: string, body?: object) => author.call('post', `/courses/${id}/publish`, body);
const titlesOf = async (id: string) =>
  CourseModules.parse((await author.call('get', `/courses/${id}/modules`)).body).modules.flatMap(
    ({ items }) => items.map(({ title }) => title),
  );

/** A draft with one lesson, at revision 1. */
async function draft(): Promise<string> {
  const { id } = Course.parse((await author.call('post', '/courses', { title: 'Safety' })).body);
  expect((await save(id, 0, 'First')).status).toBe(200);
  return id;
}

describe('a save from a page that showed a draft', () => {
  it('is refused by name once the course is published, and goes in when sent on purpose', async () => {
    const id = await draft();
    await publish(id);

    const refused = await save(id, 1, 'Unseen', { wasPublished: false });
    expect(errorOf(refused)).toEqual({ status: 409, code: 'conflict', paths: ['wasPublished'] });
    expect(await titlesOf(id)).toEqual(['First']);

    expect((await save(id, 1, 'Meant', { wasPublished: true })).status).toBe(200);
    expect(await titlesOf(id)).toEqual(['Meant']);
  });

  it('goes in as before for a caller that says nothing', async () => {
    const id = await draft();
    await publish(id);

    expect((await save(id, 1, 'As before')).status).toBe(200);
  });

  it('is refused as input when it says neither yes nor no', async () => {
    const id = await draft();
    const res = await save(id, 1, 'Maybe', { wasPublished: 'maybe' });
    expect(errorOf(res)).toMatchObject({ status: 400, paths: ['body.wasPublished'] });
  });
});

describe('publishing what was seen', () => {
  it('is refused when the lessons changed since, and goes through after another look', async () => {
    const id = await draft();
    await save(id, 1, 'Someone else’s');

    expect(errorOf(await publish(id, { revision: 1 }))).toMatchObject({
      status: 409,
      code: 'modules_changed',
    });
    const now = await author.call('get', `/courses/${id}`);
    expect(Course.parse(now.body).published).toBe(false);

    const res = await publish(id, { revision: 2 });
    expect([res.status, Course.parse(res.body).published]).toEqual([200, true]);
  });

  it('holds for a course that is one part', async () => {
    const id = await seedCourse(w.db, w.org, { published: false });
    await author.call('patch', `/courses/${id}`, { content: { ...LINK, url: `${LINK.url}/2` } });

    expect(errorOf(await publish(id, { revision: 0 }))).toMatchObject({ code: 'modules_changed' });
    expect((await publish(id, { revision: 1 })).status).toBe(200);
  });

  it.each([
    ['no body', undefined],
    ['an empty one', {}],
  ])('goes through as before with %s', async (_, body) => {
    const id = await draft();
    await save(id, 1, 'Someone else’s');

    expect((await publish(id, body)).status).toBe(200);
  });

  it('writes no line for what was refused', async () => {
    const id = await draft();
    await publish(id, { revision: 0 });

    const said = w.logLines().filter((line) => line.courseId === id);
    expect(said.map(({ msg }) => msg)).toEqual(['course modules changed']);
  });
});
