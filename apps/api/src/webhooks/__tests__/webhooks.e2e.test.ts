import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor, type World } from '../../__tests__/world.js';
import { isSignedWith, openReceiver, type Receiver } from './receiver.js';
import { added, openWebhookWorld, pathOf } from './webhook-world.js';

// The whole way through: a signed-in admin, the real app and tables, and a server that checks.
let receiver: Receiver;
let world: World;
let admin: Actor;

beforeAll(async () => {
  receiver = await openReceiver();
  world = await openWebhookWorld({ rules: { allowThisMachine: true } });
  admin = await world.actor(['admin']);
});
afterAll(() => Promise.all([receiver.close(), world.close()]));

async function testOf(id: string) {
  const answer = await admin.call('post', pathOf(id, '/test'));
  expect(answer.body).toEqual({ delivered: true, status: 204, problem: null });
  return receiver.got.at(-1)!;
}

it('a receiver can check every test, also while the secret and the address change', async () => {
  const { id, secret: first } = await added(admin, { url: receiver.url });
  const one = await testOf(id);
  expect(isSignedWith(one, first)).toBe(true);
  expect(isSignedWith({ ...one, body: one.body.replace('test', 'tset') }, first)).toBe(false);
  expect(one.headers['content-type']).toBe('application/json');
  expect(JSON.parse(one.body)).toEqual({
    id: one.headers['webhook-id'],
    type: 'webhook.test',
    createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
    data: {},
  });

  const renewed = await admin.call('post', pathOf(id, '/secret'), { revision: 0 });
  const second = renewed.body.secret as string;
  const url = `${receiver.url}/moved`;
  const moved = await admin.call('patch', pathOf(id), { revision: 1, url });
  expect(moved.status).toBe(200);
  const two = await testOf(id);
  expect([first, second].map((secret) => isSignedWith(two, secret))).toEqual([true, true]);
  expect(two.headers['webhook-id']).not.toBe(one.headers['webhook-id']);

  const third = (await admin.call('post', pathOf(id, '/secret'), { revision: 2 })).body.secret;
  const three = await testOf(id);
  expect([first, second, third].map((secret) => isSignedWith(three, secret))).toEqual([
    ...[false, true, true],
  ]);
});
