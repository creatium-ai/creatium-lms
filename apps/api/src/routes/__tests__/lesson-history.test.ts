import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { LessonHistory, type EnrolmentParams } from '@open-lms/contracts';
import { launchItem, wholeOrganisation, type UnitScope } from '@open-lms/db';
import { openTestDb, seedInModules, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type Api } from '../../http/route.js';
import { registerLessonHistory } from '../lesson-history.js';

let t: OpenTestDb;
let scope: UnitScope;

beforeAll(async () => {
  t = await openTestDb();
  scope = wholeOrganisation(await seedOrganisation(t.db));
});
afterAll(async () => {
  await t.close();
});

function read(params: EnrolmentParams, as = scope) {
  const route = vi.fn();
  registerLessonHistory({ route, routes: [], tools: [] } satisfies Api, () => t.db);
  const spec = route.mock.calls[0][0] as {
    handler: (input: { scope: UnitScope; params: EnrolmentParams }) => Promise<unknown>;
  };
  return spec.handler({ scope: as, params });
}

describe('lesson history for one learner', () => {
  it('returns just the recorded dates and lesson names in the response', async () => {
    const who = await seedInModules(t.db, scope.organisationId, [
      { title: 'Start', completionRule: 'on_open' },
      { title: 'Next' },
    ]);
    const [id, next] = who.items;
    const opened = await launchItem(t.db, { ...who, itemId: id });
    if (opened.status !== 'launched') {
      throw new Error(opened.status);
    }
    const { startedAt, lastActivityAt, completedAt } = opened.attempt;
    const answer = await read(who);
    expect(LessonHistory.parse(answer).items).toEqual([
      {
        id,
        title: 'Start',
        attempt: {
          startedAt: startedAt.toISOString(),
          lastActivityAt: lastActivityAt.toISOString(),
          completedAt: completedAt?.toISOString(),
        },
        mark: null,
      },
      { id: next, title: 'Next', attempt: null, mark: null },
    ]);
  });

  it('gives the same refusal for an unseen learner and a missing one', async () => {
    const who = await seedInModules(t.db, scope.organisationId, [{}]);
    await expect(read(who, { ...scope, units: [] })).rejects.toMatchObject({ code: 'not_found' });
    await expect(read({ ...who, userId: crypto.randomUUID() })).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
