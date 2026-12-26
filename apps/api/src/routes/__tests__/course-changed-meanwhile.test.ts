import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Course, ErrorBody } from '@open-lms/contracts';
import { seedCourse, stored as rows } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const NOW = { title: 'Theirs', description: null, category: 'Sales' };
const change = async (body: object) => {
  const id = await seedCourse(w.db, w.org, NOW);
  return { id, res: await author.call('patch', `/courses/${id}`, body) };
};

describe('PATCH /courses/:courseId with what the course was', () => {
  it('refuses a field someone else changed, names it, and saves nothing', async () => {
    const body = { title: 'Mine', description: 'Mine', was: { title: 'Old', description: null } };
    const { id, res } = await change(body);

    expect(res.status).toBe(409);
    const { error } = ErrorBody.parse(res.body);
    expect(error.code).toBe('conflict');
    expect(error.details?.map(({ path }) => path)).toEqual(['title']);
    expect(await rows.course(w.db, id)).toMatchObject(NOW);
  });

  it('tells nothing of what is stored now', async () => {
    const { res } = await change({ title: 'Mine', was: { title: 'Old' } });
    expect(JSON.stringify(res.body)).not.toContain('Theirs');
  });

  it('takes an empty text as none, and a field nobody else changed', async () => {
    const { res } = await change({ description: 'Mine', was: { title: 'Old', description: '' } });
    expect(res.status).toBe(200);
    expect(Course.parse(res.body)).toMatchObject({ title: 'Theirs', description: 'Mine' });
  });

  it('refuses another address in place of one someone else gave', async () => {
    const link = (url: string) => ({ kind: 'link', url, completionRule: 'on_open' });
    const id = await seedCourse(w.db, w.org, {
      kind: 'link',
      contentUrl: 'https://theirs.example.org/',
      completionRule: 'on_open',
    });
    const save = (was: string) =>
      author.call('patch', `/courses/${id}`, {
        content: link('https://mine.example.org/'),
        was: { content: link(was) },
      });

    const refused = await save('https://old.example.org/');
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error.details?.map(({ path }) => path)).toEqual([
      'content',
    ]);
    expect((await save('https://theirs.example.org/')).status).toBe(200);
  });

  it('goes on as before without it', async () => {
    const { res } = await change({ title: 'Mine' });
    expect(res.status).toBe(200);
  });
});
