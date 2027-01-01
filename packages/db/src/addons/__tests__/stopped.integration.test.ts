import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { ltiAddons } from '../../schema.js';
import { addonsOf, addonStop } from '../index.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

async function addonWith(hosts: string[], pausedAt: Date | null = null) {
  const organisationId = await seedOrganisation(t.db);
  const { id: toolId } = await seedLtiTool(t.db, organisationId);
  await t.db.insert(ltiAddons).values({
    ...{ toolId, organisationId, domain: hosts[0], hosts, maker: 'A maker', pausedAt },
    asked: { fields: [], roster: 'off', events: [] },
  });
  return { toolId, organisationId };
}

it.each([
  [['quiz.example.test'], ['quiz.example.test'], undefined],
  [['eu.quiz.example.test'], ['quiz.example.test'], undefined],
  [['quiz.example.test'], ['lab.example.test', 'example.test'], undefined],
  [['quiz.example.test'], [], 'not_listed'],
  [['otherquiz.example.test'], ['quiz.example.test'], 'not_listed'],
  [['example.test'], ['quiz.example.test'], 'not_listed'],
  // One of its hosts is enough.
  [['quiz.example.test', 'hooks.example.org'], ['quiz.example.test'], 'not_listed'],
])('with the hosts %j and the list %j it is stopped: %s', async (hosts, listed, why) => {
  const { toolId, organisationId } = await addonWith(hosts);
  expect(await addonStop(t.db, toolId, listed)).toBe(why);
  const [shown] = await addonsOf(t.db, organisationId, listed);
  expect(shown.stopped).toBe(why ?? null);
});

it('is stopped while it is paused, and says first what no admin can change', async () => {
  const { toolId } = await addonWith(['quiz.example.test'], new Date());
  expect(await addonStop(t.db, toolId, ['quiz.example.test'])).toBe('paused');
  expect(await addonStop(t.db, toolId, [])).toBe('not_listed');
});

it.each([
  ['https://quiz.example.test/one', undefined],
  ['https://EU.quiz.example.test:8443/one?a=b', undefined],
  ['https://elsewhere.example.test/quiz.example.test', 'not_listed'],
  ['https://quiz.example.test@elsewhere.example.test/', 'not_listed'],
  ['no address', 'not_listed'],
])('opens only at an address on the list: %s', async (opensAt, why) => {
  const { toolId } = await addonWith(['quiz.example.test']);
  expect(await addonStop(t.db, toolId, ['quiz.example.test'], opensAt)).toBe(why);
});

it('never stops a tool that was added by hand', async () => {
  const { id } = await seedLtiTool(t.db, await seedOrganisation(t.db));
  expect(await addonStop(t.db, id, [])).toBeUndefined();
  expect(await addonStop(t.db, id, [], 'https://elsewhere.example.test/')).toBeUndefined();
});
