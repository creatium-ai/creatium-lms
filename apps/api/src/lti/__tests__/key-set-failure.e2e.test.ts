import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ltiOptions, testTool, type TestTool } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { AddressNotAllowed } from '../tool-address.js';
import { type Fetch } from '../tool-fetch.js';

const HOST = 'keys.private.example.test';
const ADDRESS = '10.0.0.7';
const fetchKeys = vi.fn<Fetch>();
let world: World;
let tool: TestTool;
let admin: Actor;

beforeAll(async () => {
  tool = await testTool(() => world.server);
  world = await openWorld({ lti: ltiOptions({ fetch: fetchKeys }) });
  admin = await world.actor(['it_admin']);
});

afterAll(async () => {
  await world.close();
});

const failure = (message: string, code?: string) => Object.assign(new Error(message), { code });

describe('a key set that cannot be read', () => {
  it.each([
    ['ENOTFOUND', () => failure(`getaddrinfo ENOTFOUND ${HOST}`, 'ENOTFOUND')],
    ['ECONNREFUSED', () => failure(`connect ECONNREFUSED ${ADDRESS}:443`, 'ECONNREFUSED')],
    [
      'CERT_HAS_EXPIRED',
      () => new TypeError(HOST, { cause: failure(`${ADDRESS} expired`, 'CERT_HAS_EXPIRED') }),
    ],
    ['AddressNotAllowed', () => new AddressNotAllowed()],
  ])('is in the log as %s, without its address', async (reason, error) => {
    fetchKeys.mockRejectedValue(error());
    const registered = await admin.call('post', '/admin/lti/tools', tool.registration());
    const { id: toolId, platform } = registered.body as {
      id: string;
      platform: { clientId: string };
    };
    const before = world.logLines().length;

    const { status } = await tool.askToken(await tool.assertion(platform.clientId));

    expect(status).toBe(503);
    const lines = world.logLines().slice(before);
    const said = lines.filter(({ msg }) => msg === 'lti tool keys unavailable');
    expect(said).toEqual([expect.objectContaining({ toolId, reason })]);
    expect(said[0]).not.toHaveProperty('error');
    expect(JSON.stringify(lines)).not.toMatch(new RegExp(`${HOST}|${ADDRESS}`));
  });
});
