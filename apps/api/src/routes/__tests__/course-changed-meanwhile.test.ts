import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Course, ErrorBody } from '@open-lms/contracts';
import { seedCourse, seedCourseFile, stored as rows } from '@open-lms/db/testing';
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

  it('refuses a category in place of one someone else chose, and takes it once that was seen', async () => {
    const { id, res } = await change({ category: 'Safety', was: { category: '' } });
    expect(res.status).toBe(409);
    expect(ErrorBody.parse(res.body).error.details?.map(({ path }) => path)).toEqual(['category']);
    expect(await rows.course(w.db, id)).toMatchObject(NOW);

    const body = { category: 'Safety', was: { category: 'Sales' } };
    expect((await author.call('patch', `/courses/${id}`, body)).status).toBe(200);
  });

  it('refuses a photo in place of an uploaded picture the caller did not see', async () => {
    const id = await seedCourse(w.db, w.org, NOW);
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const uploaded = await author.call('put', `/courses/${id}/picture`, {
      contentType: 'image/png',
      data,
    });
    const { coverVersion } = Course.parse(uploaded.body);
    const choose = (seen: string | null | undefined) =>
      author.call('patch', `/courses/${id}`, {
        coverPhoto: 'desk-forest',
        was: { coverVersion: seen },
      });

    const refused = await choose(null);
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error.details?.map(({ path }) => path)).toEqual([
      'coverVersion',
    ]);
    expect(JSON.stringify(refused.body)).not.toContain(coverVersion);
    expect((await author.call('get', `/courses/${id}/picture`)).status).toBe(200);
    expect((await choose(coverVersion)).status).toBe(200);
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

  it('refuses a link in place of a file the caller did not see', async () => {
    const id = await seedCourse(w.db, w.org);
    const opened = await seedCourseFile(w.db, w.org, id);
    const theirs = await seedCourseFile(w.db, w.org, id);
    const save = (seen: object) =>
      author.call('patch', `/courses/${id}`, {
        content: { kind: 'link', url: 'https://mine.example.org/', completionRule: 'on_open' },
        was: { content: { kind: 'video', completionPercent: 90, ...seen } },
      });

    const refused = await save({ videoId: opened.id });
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error.details?.map(({ path }) => path)).toEqual([
      'content',
    ]);
    expect(JSON.stringify(refused.body)).not.toContain(theirs.id);
    expect(await rows.course(w.db, id)).toMatchObject({ videoId: theirs.id });
    expect((await save({ videoId: theirs.id.toUpperCase() })).status).toBe(200);
  });

  it.each([['with the file it saw'], ['without it']])(
    'keeps an uploaded video when only its share to watch changes, %s',
    async (how) => {
      const id = await seedCourse(w.db, w.org);
      const file = await seedCourseFile(w.db, w.org, id);
      const now = Course.parse((await author.call('get', `/courses/${id}`)).body).content;
      expect(now).toMatchObject({ kind: 'video', durationSeconds: expect.any(Number) as number });

      // As the course form sends it: the length of a file is not its to say.
      const seen = { kind: 'video', completionPercent: 90, durationSeconds: null };
      const res = await author.call('patch', `/courses/${id}`, {
        content: { kind: 'video', completionPercent: 75, durationSeconds: null },
        was: { content: how === 'without it' ? seen : { ...seen, videoId: file.id } },
      });
      expect(res.status).toBe(200);
      expect(Course.parse(res.body).content).toEqual({ ...now, completionPercent: 75 });
    },
  );

  it('takes any file from a caller that does not say which it saw', async () => {
    const id = await seedCourse(w.db, w.org);
    await seedCourseFile(w.db, w.org, id);
    const content = { kind: 'video', completionPercent: 95 };
    const was = { content: { kind: 'video', completionPercent: 90 } };
    const res = await author.call('patch', `/courses/${id}`, { content, was });
    expect(res.status).toBe(200);
  });

  it('goes on as before without it', async () => {
    const { res } = await change({ title: 'Mine' });
    expect(res.status).toBe(200);
  });
});
