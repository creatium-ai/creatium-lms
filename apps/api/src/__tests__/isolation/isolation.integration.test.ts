import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RouteInfo } from '../../http/route.js';
import { asks, leftOut, mailRequests } from './requests.js';
import { expectNothingFound } from './expect.js';
import {
  isRead,
  writesRows,
  openTwoOrganisations,
  type Reply,
  type TwoOrganisations,
} from './two-organisations.js';

// The caller is an admin of one organisation, and asks for everything the API has while naming
// another organisation's things.

// Saves a policy for whatever id it is given, in the caller's organisation, and reads nothing else.
const FREE_ID = 'PUT /admin/items/:itemId/context-policy';

const reads = asks.filter(isRead);
const writes = asks.filter(writesRows);

let two: TwoOrganisations;
/** What each read answered while the caller's organisation was the only one. */
const alone = new Map<string, Reply>();

beforeAll(async () => {
  two = await openTwoOrganisations(async (ask) => {
    for (const one of reads) {
      alone.set(one.label, await ask(one));
    }
  });
});
afterAll(async () => {
  await two.close();
});

it('asks for every route of the API, or says why not', () => {
  const routes = (two.server.locals.routes as RouteInfo[]).map(
    ({ method, path }) => `${method.toUpperCase()} ${path}`,
  );
  const listed = [
    ...new Set([...asks, ...mailRequests].map(({ route }) => route)),
    ...Object.keys(leftOut),
  ];
  expect(listed.toSorted()).toEqual(routes.toSorted());
});

it('starts with no id that is in the rows of both organisations', () => {
  expect(two.sharedAtFirst).toEqual([]);
  // A row of theirs is found, so a row that names one of their things is too.
  expect(two.pointingAtThem(two.theirRows)).toEqual(two.theirRows);
});

it.each(mailRequests)('refuses $route on a shared install', async (one) => {
  const { reply, theirs } = await two.ask(one);
  expect(reply.status).toBe(403);
  // The isolation harness strips request ids from the text before comparing answers.
  expect(reply.text).toContain('"code":"forbidden"');
  if (writesRows(one)) {
    expect(theirs).toEqual(two.theirRows);
  }
});

describe('an admin who names their own things', () => {
  it('assigns the title to the local person', async () => {
    const one = asks.find(({ route }) => route === 'PUT /people/:id/job-title')!;
    const { reply, mine } = await two.ask(one);
    expect(reply.status).toBe(200);
    expect(mine.some((row) => row.includes('person.job_title_changed'))).toBe(true);
  });

  it('changes the seeded target from level 3 to level 4', async () => {
    const one = asks.find(({ route }) => route === 'PUT /job-roles/:id/targets')!;
    const { reply, mine } = await two.ask(one);
    expect(reply.status).toBe(200);
    expect(mine.find((row) => row.startsWith('role_skill_targets '))).toContain('"target_level":4');
  });

  it.each(reads)('reads the same as when they were alone: $label', async (one) => {
    const { reply } = await two.ask(one);
    expect(reply).toEqual(alone.get(one.label));
    expect(reply.status).toBe(one.route === 'GET /me/devices' ? 204 : 200);
  });

  it.each(writes)('changes nothing elsewhere: $label', async (one) => {
    const { reply, theirs } = await two.ask(one);
    expect(theirs).toEqual(two.theirRows);
    expect(reply.status).toBeLessThan(500);
  });
});

describe('an admin who names a thing of another organisation', () => {
  it.each(asks.filter(({ route }) => route !== FREE_ID))(
    'is told what an id that does not exist is told: $label',
    async (one) => {
      await expectNothingFound(two, one);
    },
  );

  it('saves a policy for a free id, and changes nothing of theirs', async () => {
    const [{ their, missing }] = await two.swapEach(asks.find(({ route }) => route === FREE_ID)!);
    expect(their.reply).toEqual(missing.reply);
    expect(their.theirs).toEqual(two.theirRows);
  });
});
