import { randomUUID } from 'node:crypto';
import { Course } from '@open-lms/contracts';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author', 'admin']);
});
afterAll(() => w.close());

const send = (body: object) => author.call('post', '/courses', body);

it('makes one course of a try sent again, with the name sent last', async () => {
  const key = randomUUID();
  const first = Course.parse((await send({ title: 'Safety', key })).body);

  const again = await send({ title: 'Safety again', key: key.toUpperCase() });

  expect(again.status).toBe(201);
  expect(Course.parse(again.body)).toMatchObject({ id: first.id, title: 'Safety again' });
});

it('answers 409 for the key of a course that was deleted, and makes nothing', async () => {
  const key = randomUUID();
  const { id } = Course.parse((await send({ title: 'Short lived', key })).body);
  await author.call('delete', `/courses/${id}`);

  const again = await send({ title: 'Short lived', key });

  expect([again.status, again.body]).toMatchObject([409, { error: { code: 'conflict' } }]);
});

it('makes a course each time where no key is sent', async () => {
  const ids = [await send({ title: 'Twice' }), await send({ title: 'Twice' })].map(
    (res) => Course.parse(res.body).id,
  );

  expect(ids[0]).not.toBe(ids[1]);
});
