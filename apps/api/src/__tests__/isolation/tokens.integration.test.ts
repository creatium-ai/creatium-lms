import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { hashOf } from '../../lti/http.js';
import { newScimToken } from '../../scim/auth.js';
import { expectNothingFound } from './expect.js';
import {
  isRead,
  openTwoOrganisations,
  type Ask,
  type TwoOrganisations,
} from './two-organisations.js';

// The two doors a machine comes in by, each with a token of one organisation: the company
// directory (SCIM) and the grade service of an LTI tool.

const LTI_TOKEN = 'a-made-up-tool-token';
const directory = newScimToken();
const scimHeaders = { authorization: `Bearer ${directory.token}`, host: 'lms.example.test' };
const ltiHeaders = { authorization: `Bearer ${LTI_TOKEN}` };
const USER = 'urn:ietf:params:scim:schemas:core:2.0:User';
const GROUP = 'urn:ietf:params:scim:schemas:core:2.0:Group';
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';

const scim = (route: string, make: Ask['with']): Ask => ({
  route,
  headers: scimHeaders,
  with: (ids) => {
    const { path, body } = make(ids);
    return { path: `/scim/v2${path}`, body, type: 'application/scim+json' };
  },
});
const grades = (route: string, make: Ask['with']): Ask => ({
  route,
  headers: ltiHeaders,
  with: (ids) => {
    const { path, ...rest } = make(ids);
    return { path: `/lti${path}`, ...rest };
  },
});
const patch = (...Operations: object[]) => ({ schemas: [PATCH], Operations });

const asks: Ask[] = [
  scim('GET /Users', () => ({ path: '/Users' })),
  scim('GET /Users/:id', (a) => ({ path: `/Users/${a.person}` })),
  scim('PUT /Users/:id', (a) => ({
    path: `/Users/${a.person}`,
    body: { schemas: [USER], userName: 'new@example.test', active: true },
  })),
  scim('PATCH /Users/:id', (a) => ({
    path: `/Users/${a.person}`,
    body: patch({ op: 'replace', path: 'active', value: false }),
  })),
  scim('DELETE /Users/:id', (a) => ({ path: `/Users/${a.person}` })),
  scim('GET /Groups', () => ({ path: '/Groups' })),
  scim('GET /Groups/:id', (a) => ({ path: `/Groups/${a.scimGroup}` })),
  scim('POST /Groups', (a) => ({
    path: '/Groups',
    body: { schemas: [GROUP], displayName: 'New', members: [{ value: a.person }] },
  })),
  scim('PUT /Groups/:id', (a) => ({
    path: `/Groups/${a.scimGroup}`,
    body: { schemas: [GROUP], displayName: 'New', members: [{ value: a.person }] },
  })),
  scim('PATCH /Groups/:id', (a) => ({
    path: `/Groups/${a.scimGroup}`,
    body: patch({ op: 'add', path: 'members', value: [{ value: a.lead }] }),
  })),
  scim('DELETE /Groups/:id', (a) => ({ path: `/Groups/${a.scimGroup}` })),
  grades('GET /contexts/:contextId/line-items', (a) => ({
    path: `/contexts/${a.ltiCourse}/line-items`,
  })),
  grades('GET /line-items/:lineItemId', (a) => ({ path: `/line-items/${a.lineItem}` })),
  grades('POST /line-items/:lineItemId/scores', (a) => ({
    path: `/line-items/${a.lineItem}/scores`,
    type: lti.MEDIA_TYPES.score,
    body: {
      userId: 'nobody',
      timestamp: '2026-01-01T00:00:00Z',
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      scoreGiven: 1,
      scoreMaximum: 1,
    },
  })),
];

let two: TwoOrganisations;
const alone = new Map<string, object>();

beforeAll(async () => {
  two = await openTwoOrganisations(async (ask, db, organisationId) => {
    const [tool] = await db.select().from(schema.ltiTools);
    await db.insert(schema.ltiAccessTokens).values({
      organisationId,
      toolId: tool.id,
      tokenHash: hashOf(LTI_TOKEN),
      scopes: Object.values(lti.AGS_SCOPES),
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    await db
      .insert(schema.scimTokens)
      .values({ id: directory.id, organisationId, label: 'Test', tokenHash: directory.tokenHash });
    for (const one of asks.filter(isRead)) {
      alone.set(one.route, await ask(one));
    }
  });
});
afterAll(async () => {
  await two.close();
});

describe('a token of one organisation', () => {
  it.each(asks.filter(isRead))('reads the same as when it was alone: $route', async (one) => {
    const { reply } = await two.ask(one);
    expect(reply).toEqual(alone.get(one.route));
    expect(reply.status).toBe(200);
  });

  it.each(asks)('finds nothing of another organisation: $route', async (one) => {
    await expectNothingFound(two, one);
  });
});
