import { afterAll, beforeAll, expect, it } from 'vitest';
import { Course, ErrorBody } from '@open-lms/contracts';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

// Somebody has a draft open while somebody else publishes the course.

const LINK = { kind: 'link', url: 'https://example.test/page', completionRule: 'on_confirm' };

let w: World;
let author: Actor;
let other: Actor;

beforeAll(async () => {
  w = await openWorld();
  [author, other] = [await w.actor(['author']), await w.actor(['author'])];
});
afterAll(() => w.close());

const change = (id: string, body: object) => author.call('patch', `/courses/${id}`, body);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const PICTURE = { contentType: 'image/png', data: PNG.toString('base64') };
const send = (id: string, query = '') =>
  author.call('put', `/courses/${id}/picture${query}`, PICTURE);
const coverOf = async (id: string) =>
  Course.parse((await other.call('get', `/courses/${id}`)).body).coverVersion;
const titleOf = async (id: string) =>
  Course.parse((await other.call('get', `/courses/${id}`)).body).title;

async function publishedByNow(): Promise<string> {
  const body = { title: 'Safety', content: LINK };
  const { id } = Course.parse((await author.call('post', '/courses', body)).body);
  expect((await other.call('post', `/courses/${id}/publish`)).status).toBe(200);
  return id;
}

it('refuses the details by name, and takes them when they are sent on purpose', async () => {
  const id = await publishedByNow();

  const refused = await change(id, { title: 'Unseen', wasPublished: false });
  const { code, details } = ErrorBody.parse(refused.body).error;
  expect([refused.status, code]).toEqual([409, 'conflict']);
  expect(details?.map(({ path }) => path)).toEqual(['wasPublished']);
  expect(await titleOf(id)).toBe('Safety');

  expect((await change(id, { title: 'Meant', wasPublished: true })).status).toBe(200);
  expect(await titleOf(id)).toBe('Meant');
});

it('takes them as before from a caller that says nothing, and when nothing is new', async () => {
  const id = await publishedByNow();

  expect((await change(id, { title: 'Safety', wasPublished: false })).status).toBe(200);
  expect((await change(id, { title: 'As before' })).status).toBe(200);
  expect(await titleOf(id)).toBe('As before');
});

it('refuses a picture by name, and takes it when it is sent on purpose', async () => {
  const id = await publishedByNow();

  const refused = await send(id, '?wasPublished=false');
  const { code, details } = ErrorBody.parse(refused.body).error;
  expect([refused.status, code]).toEqual([409, 'conflict']);
  expect(details?.map(({ path }) => path)).toEqual(['wasPublished']);
  expect(await coverOf(id)).toBeNull();

  expect((await send(id, '?wasPublished=true')).status).toBe(200);
  expect(await coverOf(id)).toBeTruthy();
});

it('takes a picture as before from a caller that says nothing', async () => {
  const id = await publishedByNow();
  expect((await send(id, '?wasPublished=maybe')).status).toBe(400);
  expect((await send(id)).status).toBe(200);
  expect(await coverOf(id)).toBeTruthy();
});

it('is no change on its own, and says yes or no', async () => {
  const id = await publishedByNow();
  expect((await change(id, { wasPublished: false })).status).toBe(400);
  expect((await change(id, { title: 'Maybe', wasPublished: 'maybe' })).status).toBe(400);
});
