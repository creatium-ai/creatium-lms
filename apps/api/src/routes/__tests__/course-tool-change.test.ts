import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Course } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedLtiTool } from '@open-lms/db/testing';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let world: World;
let author: Actor;
let other: Actor;
let original: string;

beforeAll(async () => {
  world = await openWorld({ lti: ltiOptions() });
  author = await world.actor(['author']);
  other = await world.actor(['admin']);
  original = (await seedLtiTool(world.db, world.org)).id;
});
afterAll(async () => world.close());

const opens = (toolId: string, part: string) => ({
  kind: 'lti',
  toolId,
  url: 'https://tool.example.test/' + part,
});

async function start() {
  const content = opens(original, 'launch');
  const saved = await author.call('post', '/courses', { title: 'Practice', content });
  const { id } = Course.parse(saved.body);
  const read = () =>
    world.db.query.courses.findFirst({ where: (course, { eq }) => eq(course.id, id) });
  return { id, path: '/courses/' + id, was: { content }, read };
}

it.each(['tool', 'link'])(
  'protects another author’s newer %s from a stale course edit',
  async (field) => {
    const { id, path, was, read } = await start();
    const tool = field === 'tool' ? (await seedLtiTool(world.db, world.org)).id : original;
    const newer = opens(tool, field === 'tool' ? 'launch' : 'newer');
    // A client without the optional comparison can still save.
    expect((await other.call('patch', path, { content: newer })).status).toBe(200);
    const ltiParams = JSON.stringify({
      toolId: tool,
      url: newer.url,
      custom: { activity: 'review' },
    });
    await world.db.update(schema.courses).set({ ltiParams }).where(eq(schema.courses.id, id));
    const before = await read();
    expect(before).toMatchObject({ ltiToolId: tool, contentUrl: newer.url, ltiParams });
    const stale = await author.call('patch', path, { content: opens(original, 'old-edit'), was });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ error: { details: [{ path: 'content' }] } });
    expect(await read()).toEqual(before);
    expect((await author.call('get', path)).body).toMatchObject({ content: newer });
  },
);

it('accepts a link change and its replay after the first response is lost', async () => {
  const { path, was, read } = await start();
  const content = opens(original, 'next');
  const save = () => author.call('patch', path, { content, was });
  expect((await save()).status).toBe(200);
  expect((await save()).status).toBe(200);
  expect(await read()).toMatchObject({ ltiToolId: original, contentUrl: content.url });
});

it('keeps newly published content until the author reviews the live course', async () => {
  const { path, was, read } = await start();
  expect((await other.call('post', path + '/publish')).status).toBe(200);
  const before = await read();
  const content = opens(original, 'reviewed');
  const save = (wasPublished: boolean) =>
    author.call('patch', path, { content, was, wasPublished });
  const refused = await save(false);
  expect(refused.status).toBe(409);
  expect(refused.body).toMatchObject({ error: { details: [{ path: 'wasPublished' }] } });
  expect(await read()).toEqual(before);
  expect((await save(true)).status).toBe(200);
  expect(await read()).toMatchObject({ published: true, contentUrl: content.url });
});
