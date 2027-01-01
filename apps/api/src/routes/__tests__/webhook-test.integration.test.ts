import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedOrganisation } from '@open-lms/db/testing';
import { type Actor, type World } from '../../__tests__/world.js';
import { openReceiver, type Receiver } from '../../webhooks/__tests__/receiver.js';
import { added, allAt, openWebhookWorld, pathOf } from '../../webhooks/__tests__/webhook-world.js';

let receiver: Receiver;
/** As in development: may call this machine. */
let world: World;
let strict: World;
let admin: Actor;

beforeAll(async () => {
  receiver = await openReceiver();
  world = await openWebhookWorld({ rules: { allowThisMachine: true } });
  strict = await openWebhookWorld({ resolve: allAt('127.0.0.1') });
});
beforeEach(async () => {
  admin = await world.actor(['admin'], await seedOrganisation(world.db));
});
afterAll(() => Promise.all([receiver.close(), world.close(), strict.close()]));

const test = (by: Actor, id: string) => by.call('post', pathOf(id, '/test'));
const problem = (why: string) => ({ delivered: false, status: null, problem: why });

describe('sending a test', () => {
  it.each([
    [204, true],
    [500, false],
    [302, false],
  ])('answers what the receiver said: %i', async (status, delivered) => {
    receiver.answerWith(status, { location: receiver.url });
    const { id } = await added(admin, { url: receiver.url });
    const before = receiver.got.length;
    expect((await test(admin, id)).body).toEqual({ delivered, status, problem: null });
    // A redirect is not followed.
    expect(receiver.got).toHaveLength(before + 1);
  });

  it('works for an address that is turned off, so it can be tried first', async () => {
    receiver.answerWith(200);
    const { id } = await added(admin, { url: receiver.url });
    await admin.call('patch', pathOf(id), { revision: 0, isOn: false });
    expect((await test(admin, id)).body.delivered).toBe(true);
  });

  it('says no more than that the address is not allowed, and logs ids only', async () => {
    const inside = await strict.actor(['admin']);
    const { id } = await added(inside);
    const response = await test(inside, id);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(problem('not_allowed'));
    const line = strict.logLines().find(({ msg }) => msg === 'webhook test sent');
    expect(line).toMatchObject({ webhookId: id, problem: 'not_allowed' });
    expect(JSON.stringify(strict.logLines())).not.toMatch(/hooks\.example\.test|127\.0\.0\.1:/);
  });

  it('says so when nobody answers', async () => {
    const gone = await openReceiver();
    await gone.close();
    const { id } = await added(admin, { url: gone.url });
    expect((await test(admin, id)).body).toEqual(problem('unreachable'));
  });

  it('takes ten in a minute, for each company alone', async () => {
    receiver.answerWith(200);
    const { id } = await added(admin, { url: receiver.url });
    for (let count = 0; count < 10; count += 1) {
      expect((await test(admin, id)).status).toBe(200);
    }
    const eleventh = await test(admin, id);
    expect(eleventh.status).toBe(429);
    expect(eleventh.headers['retry-after']).toBeDefined();
    const other = await world.actor(['admin'], await seedOrganisation(world.db));
    const theirs = await added(other, { url: receiver.url });
    expect((await test(other, theirs.id)).status).toBe(200);
  });
});
