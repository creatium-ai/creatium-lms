import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import {
  launchedLearner,
  openToolWorld,
  startedLearner,
  type Started,
  type ToolWorld,
} from './launched-learner.js';

const HOST = 'tool.example.test';
/** The list of the server, which a test changes as a restart with another setting would. */
const hosts: string[] = [];
let w: ToolWorld;
beforeAll(async () => {
  w = await openToolWorld({ installMode: 'connected', addonHosts: hosts });
});
afterAll(() => w.close());
beforeEach(() => {
  hosts.splice(0, hosts.length, HOST);
});

const asAddon = async <T extends Started>(tool: T): Promise<T> => {
  const { toolId } = tool;
  await w.db.insert(schema.ltiAddons).values({
    ...{ toolId, organisationId: w.org, domain: `${toolId}.test`, hosts: [HOST], maker: 'A maker' },
    asked: { fields: [], roster: 'off', events: [] },
  });
  return tool;
};
const setPaused = async (toolId: string, paused: boolean) => {
  const res = await w.admin.call('put', `/admin/lti/addons/${toolId}/paused`, { paused });
  expect(res.status).toBe(204);
};
const launch = async ({ learner, courseId }: Started) =>
  (await learner.call('post', `/me/courses/${courseId}/launch`)).status;
const askToken = async ({ clientId }: Started) => w.tool.askToken(await w.tool.assertion(clientId));
const shown = async ({ toolId }: Started) => {
  const { items } = (await w.admin.call('get', '/admin/lti/tools')).body as {
    items: { id: string; addon?: { stopped?: string } }[];
  };
  return items.find(({ id }) => id === toolId)?.addon?.stopped;
};

describe.each([
  {
    how: 'an admin pauses it',
    why: 'paused',
    stop: (id: string) => setPaused(id, true),
    goOn: (id: string) => setPaused(id, false),
  },
  {
    how: 'its host leaves the list',
    why: 'not_listed',
    stop: () => Promise.resolve(void hosts.splice(0)),
    goOn: () => Promise.resolve(void hosts.push(HOST)),
  },
])('an add-on, once $how', ({ why, stop, goOn }) => {
  it('opens for nobody, gets no access, and its scores are refused, until it goes on', async () => {
    const addon = await asAddon(await launchedLearner(w));
    const token = ((await askToken(addon)).body as { access_token: string }).access_token;
    const score = async () => (await w.tool.postScore(token, addon.lineItem, {})).status;
    // The score is not one, but the tool may send it.
    expect(await score()).toBe(400);

    await stop(addon.toolId);
    expect(await shown(addon)).toBe(why);
    expect(await launch(addon)).toBe(503);
    expect((await askToken(addon)).status).toBe(401);
    expect(await score()).toBe(401);
    const test = await w.admin.call('post', `/admin/lti/tools/${addon.toolId}/test`);
    expect(test.status).toBe(409);

    await goOn(addon.toolId);
    expect(await shown(addon)).toBeUndefined();
    expect(await launch(addon)).toBe(200);
    expect((await askToken(addon)).status).toBe(200);
  });

  it('is not told who came, when it was being opened', async () => {
    const addon = await asAddon(await startedLearner(w));
    await stop(addon.toolId);
    const answer = await w.tool.authenticate(addon.login).sent;
    expect(answer.status).toBe(409);
    expect(answer.text).toContain('This tool is stopped for now');
    expect(answer.text).not.toContain('id_token');
  });
});

it('a lesson opens only at an address on the list', async () => {
  const ELSEWHERE = 'https://elsewhere.example.test/one';
  const opensAt = (courseId: string, contentUrl: string) =>
    w.db.update(schema.courses).set({ contentUrl }).where(eq(schema.courses.id, courseId));

  const addon = await asAddon(await launchedLearner(w));
  await opensAt(addon.courseId, ELSEWHERE);
  expect(await launch(addon)).toBe(503);

  hosts.push('elsewhere.example.test');
  const open = async () => {
    const { body } = await addon.learner.call('post', `/me/courses/${addon.courseId}/launch`);
    return (body as { lti: { launchId: string; startKey: string } }).lti;
  };
  const login = await w.tool.start(await open());
  const next = await open();
  hosts.splice(1);
  expect((await w.tool.authenticate(login).sent).status).toBe(409);
  await expect(w.tool.start(next)).rejects.toThrow('start answered 409');

  const byHand = await launchedLearner(w);
  await opensAt(byHand.courseId, ELSEWHERE);
  expect(await launch(byHand)).toBe(200);
});

it('a tool that was added by hand goes on without the list', async () => {
  const tool = await launchedLearner(w);
  hosts.splice(0);
  expect(await launch(tool)).toBe(200);
  expect((await askToken(tool)).status).toBe(200);
});
